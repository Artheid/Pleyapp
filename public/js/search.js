/**
 * search.js — Play Store native Search tab inside #main.
 * Features persistent sticky search input (no focus loss), debounced live search,
 * multi-field relevance scoring, sort & category filters, recent search management,
 * quick suggestions, and Browse Categories discovery grid.
 */
(function () {
  "use strict";

  var P = Pley;
  var ui = P.ui;
  var esc = ui.esc;
  var t = ui.t;
  var RKEY = "pley.recentSearch";
  var inputTimer = null;

  function recents() {
    try {
      var value = JSON.parse(localStorage.getItem(RKEY) || "[]");
      return Array.isArray(value)
        ? value.filter(function (x) { return typeof x === "string" && x.trim().length > 0; })
        : [];
    } catch (e) { return []; }
  }

  function saveRecents(list) {
    try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }

  function remember() {
    var q = (P.state.searchQuery || "").trim();
    if (q.length < 2) return;
    var list = recents().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q);
    saveRecents(list);
  }

  function clearRecents() {
    saveRecents([]);
    renderResults();
  }

  function removeRecent(q) {
    var list = recents().filter(function (x) { return x !== q; });
    saveRecents(list);
    renderResults();
  }

  function useRecent(q) {
    P.state.searchQuery = String(q || "").trim();
    var inp = document.getElementById("search-input");
    if (inp) inp.value = P.state.searchQuery;
    remember();
    renderResults();
  }

  function clearQuery() {
    clearTimeout(inputTimer);
    P.state.searchQuery = "";
    var inp = document.getElementById("search-input");
    if (inp) { inp.value = ""; inp.focus(); }
    renderResults();
  }

  function resetAll() {
    clearTimeout(inputTimer);
    P.state.searchQuery = "";
    P.state.searchCategory = "All";
    P.state.searchSort = "relevance";
    var inp = document.getElementById("search-input");
    if (inp) inp.value = "";
    render();
  }

  function onInput(value) {
    P.state.searchQuery = String(value || "").trim();
    var clearBtn = document.getElementById("search-clear");
    if (clearBtn) clearBtn.hidden = !P.state.searchQuery;
    clearTimeout(inputTimer);
    inputTimer = setTimeout(function () {
      renderResults();
    }, 110);
  }

  function isOpen() {
    return P.state.tab === "search";
  }

  function open() {
    render();
    setTimeout(function () {
      var inp = document.getElementById("search-input");
      if (inp && document.activeElement !== inp) inp.focus();
    }, 90);
  }

  function close() {
    if (!P.state.openId) ui.lockScroll(false);
  }

  function scoreMatch(app, rawQuery) {
    var q = rawQuery.trim().toLowerCase();
    if (!q) return 1;

    var name = String(app.name || "").toLowerCase();
    var dev = String(app.developer || "").toLowerCase();
    var cat = String(app.category || "").toLowerCase();
    var shortDesc = String(app.shortDescription || "").toLowerCase();
    var desc = String(app.description || "").toLowerCase();
    var tags = (app.tags || []).map(function (tag) { return String(tag).toLowerCase(); });
    var tagsJoined = tags.join(" ");
    var combined = [name, dev, cat, shortDesc, desc, tagsJoined].join(" ");

    var score = 0;
    if (name === q) score += 140;
    else if (name.indexOf(q) === 0) score += 100;
    else if ((" " + name).indexOf(" " + q) !== -1) score += 80;
    else if (name.indexOf(q) !== -1) score += 60;

    if (tags.some(function (tg) { return tg === q; })) score += 55;
    else if (tagsJoined.indexOf(q) !== -1) score += 38;

    if (cat === q) score += 45;
    else if (cat.indexOf(q) !== -1) score += 28;

    if (dev.indexOf(q) !== -1) score += 24;
    if (shortDesc.indexOf(q) !== -1) score += 18;
    if (desc.indexOf(q) !== -1) score += 10;

    if (score > 0) return score;

    // Multi-word fallback: all query tokens present anywhere across fields
    var tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      var allFound = tokens.every(function (tok) { return combined.indexOf(tok) !== -1; });
      if (allFound) return 22;
    }

    return 0;
  }

  function sortSearchResults(scoredItems, sortMode) {
    if (sortMode && sortMode !== "relevance") {
      return ui.sortApps(
        scoredItems.map(function (x) { return x.app; }),
        sortMode
      );
    }
    return scoredItems
      .slice()
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return ui.liveStat(b.app.id).downloads - ui.liveStat(a.app.id).downloads;
      })
      .map(function (x) { return x.app; });
  }

  function recentHtml() {
    var list = recents();
    if (!list.length) return "";
    return '<div class="recent">' +
      '<div class="recent__head"><b>' + esc(t("recentSearches")) + '</b>' +
        '<button type="button" data-action="search-recent-clear">' + esc(t("clear")) + '</button></div>' +
      '<div class="recent__list">' + list.map(function (q) {
        return '<span class="recent-pill">' +
          '<button type="button" class="recent-pill__label" data-action="search-recent" data-value="' + esc(q) + '">' +
            P.art.uiIcon("search", { small: true }) + '<span>' + esc(q) + '</span></button>' +
          '<button type="button" class="recent-pill__rm" data-action="search-recent-remove" data-value="' + esc(q) + '" aria-label="Remove ' + esc(q) + '">' +
            P.art.uiIcon("close", { small: true }) + '</button>' +
        '</span>';
      }).join("") + '</div></div>';
  }

  function suggestionsHtml() {
    var picks = ["BESD", "PluseTV", "Weather", "PhotoLock", "QR", "Emergency", "Offline"];
    return '<div class="search-suggest">' +
      '<div class="recent__head"><b>Popular searches</b></div>' +
      '<div class="chips">' + picks.map(function (term) {
        return '<button type="button" class="chip" data-action="search-recent" data-value="' + esc(term) + '">' + esc(term) + '</button>';
      }).join("") + '</div></div>';
  }

  var CAT_ACCENTS = [
    ["#01875f", "#00b4d8"],
    ["#0b57d0", "#4285f4"],
    ["#e65100", "#ff8f00"],
    ["#7b1fa2", "#ab47bc"],
    ["#00796b", "#26a69a"]
  ];

  function categoryGridHtml() {
    var cats = (P.home && P.home.categories ? P.home.categories(P.apps) : P.config.categories)
      .filter(function (c) { return c !== "All"; });
    if (!cats.length) return "";
    return '<div class="section"><h2>Browse categories</h2></div>' +
      '<div class="cat-grid">' + cats.map(function (c, i) {
        var count = P.apps.filter(function (a) { return a.category === c; }).length;
        var colors = CAT_ACCENTS[i % CAT_ACCENTS.length];
        return '<button type="button" class="cat-card" data-action="search-category" data-value="' + esc(c) + '" ' +
          'style="--cat-a:' + colors[0] + ';--cat-b:' + colors[1] + '">' +
          '<span class="cat-card__dot">' + esc(c.charAt(0).toUpperCase()) + '</span>' +
          '<span class="cat-card__meta"><b>' + esc(c) + '</b><small>' + count + ' ' + (count === 1 ? "app" : "apps") + '</small></span>' +
        '</button>';
      }).join("") + '</div>';
  }

  function searchSortOptions(current) {
    return [
      ["relevance", t("sortRelevance")],
      ["rating", t("sortRating")],
      ["downloads", t("sortDownloads")],
      ["latest", t("sortLatest")],
      ["name", t("sortName")]
    ].map(function (o) {
      return '<option value="' + o[0] + '"' + (current === o[0] ? " selected" : "") + '>' + esc(o[1]) + '</option>';
    }).join("");
  }

  function ensureShell() {
    var main = document.getElementById("main");
    if (!main) return false;
    if (document.getElementById("search-shell")) return true;

    main.innerHTML =
      '<section class="search-tab" id="search-shell" aria-label="Search apps and games">' +
        '<div class="search-tab__sticky">' +
          '<div class="search__box">' +
            P.art.uiIcon("search", { small: true }) +
            '<input id="search-input" type="search" value="' + esc(P.state.searchQuery || "") + '" ' +
              'placeholder="' + esc(t("searchPlaceholder")) + '" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">' +
            '<button type="button" class="search__clear" id="search-clear" data-action="clear-search" aria-label="' + esc(t("clear")) + '"' +
              (P.state.searchQuery ? "" : " hidden") + '>' + P.art.uiIcon("close", { small: true }) + '</button>' +
          '</div>' +
          '<div class="chips" id="search-chips"></div>' +
        '</div>' +
        '<div id="search-results"></div>' +
      '</section>';
    return true;
  }

  function renderChips() {
    var host = document.getElementById("search-chips");
    if (!host) return;
    var categories = P.home && P.home.categories ? P.home.categories(P.apps) : P.config.categories;
    host.innerHTML = categories.map(function (c) {
      var on = c === P.state.searchCategory ? " is-on" : "";
      return '<button type="button" class="chip' + on + '" data-action="search-category" data-value="' + esc(c) + '">' + esc(c) + '</button>';
    }).join("");
  }

  function renderResults() {
    if (!ensureShell()) return;
    renderChips();

    var state = P.state;
    var query = (state.searchQuery || "").trim();
    var category = state.searchCategory || "All";

    var clearBtn = document.getElementById("search-clear");
    if (clearBtn) clearBtn.hidden = !query;

    var host = document.getElementById("search-results");
    if (!host) return;

    var hasActiveFilter = query.length > 0 || category !== "All";
    if (!hasActiveFilter) {
      var popular = ui.sortApps(P.apps, "downloads");
      host.innerHTML =
        recentHtml() +
        suggestionsHtml() +
        categoryGridHtml() +
        '<div class="section"><h2>Popular on PleyApp</h2><span class="section__count">' + popular.length + '</span></div>' +
        ui.appListHtml(popular);
      return;
    }

    var scored = [];
    P.apps.forEach(function (app) {
      if (category !== "All" && app.category !== category) return;
      var sc = query ? scoreMatch(app, query) : 1;
      if (sc > 0) scored.push({ app: app, score: sc });
    });

    var results = sortSearchResults(scored, state.searchSort || "relevance");
    var toolbar = '<div class="toolbar">' +
      '<span class="section__count">' + results.length + ' ' + (results.length === 1 ? "result" : "results") +
        (category !== "All" ? ' in ' + esc(category) : '') + '</span>' +
      '<select class="sort-select" id="search-sort" aria-label="Sort search results">' +
        searchSortOptions(state.searchSort || "relevance") +
      '</select>' +
    '</div>';

    if (results.length) {
      host.innerHTML = toolbar + ui.appListHtml(results);
    } else {
      var msg = query ? t("searchNoMatch", { q: query }) : t("emptyNoCategory");
      host.innerHTML = toolbar +
        '<div class="empty">' + P.art.emptyArt() + '<p>' + esc(msg) + '</p>' +
        '<button type="button" class="btn-pill empty__reset" data-action="reset-search-filters">Reset filters</button></div>';
    }
  }

  function render() {
    ensureShell();
    renderResults();
  }

  P.search = {
    open: open,
    close: close,
    render: render,
    renderResults: renderResults,
    isOpen: isOpen,
    onInput: onInput,
    remember: remember,
    clearRecents: clearRecents,
    removeRecent: removeRecent,
    useRecent: useRecent,
    clearQuery: clearQuery,
    resetAll: resetAll
  };
})();
