/**
 * search.js — Play Store style Search tab inside #main.
 * - Initial screen: Search history, Popular searches, Browse categories (no full app list dump).
 * - Typing: Related & suggested clickable search queries (autocomplete rows, no live card dump).
 * - Submit / tap: Records history and displays matching results + related queries strip.
 */
(function () {
  "use strict";

  var P = Pley;
  var ui = P.ui;
  var esc = ui.esc;
  var t = ui.t;
  var RKEY = "pley.recentSearch";
  var inputTimer = null;

  var HISTORY_ICON = '<svg class="icon-svg icon-svg--sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"/><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 4v4.5H8"/></svg>';
  var FILL_ICON = '<svg class="icon-svg icon-svg--sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 17L7 7"/><path d="M7 16V7h9"/></svg>';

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

  function remember(explicitQuery) {
    var q = (explicitQuery != null ? String(explicitQuery) : (P.state.searchQuery || "")).trim();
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

  function submit(explicitQuery) {
    clearTimeout(inputTimer);
    if (explicitQuery != null) {
      P.state.searchQuery = String(explicitQuery).trim();
    } else {
      var boxInput = document.getElementById("search-input");
      if (boxInput) P.state.searchQuery = String(boxInput.value || "").trim();
    }
    var inp = document.getElementById("search-input");
    if (inp) {
      inp.value = P.state.searchQuery;
      inp.blur();
    }
    if (!P.state.searchQuery && P.state.searchCategory === "All") {
      P.state.searchSubmitted = false;
      renderResults();
      return;
    }
    P.state.searchSubmitted = true;
    if (P.state.searchQuery) remember(P.state.searchQuery);
    renderResults();
  }

  function useRecent(q) {
    submit(q);
  }

  function fillSuggestion(q) {
    clearTimeout(inputTimer);
    P.state.searchQuery = String(q || "").trim();
    P.state.searchSubmitted = false;
    P.state.searchCategory = "All";
    var inp = document.getElementById("search-input");
    if (inp) {
      inp.value = P.state.searchQuery;
      inp.focus();
    }
    renderResults();
  }

  function backToHome() {
    clearTimeout(inputTimer);
    P.state.searchQuery = "";
    P.state.searchCategory = "All";
    P.state.searchSubmitted = false;
    var inp = document.getElementById("search-input");
    if (inp) inp.value = "";
    render();
  }

  function clearQuery() {
    clearTimeout(inputTimer);
    P.state.searchQuery = "";
    P.state.searchSubmitted = false;
    var inp = document.getElementById("search-input");
    if (inp) { inp.value = ""; inp.focus(); }
    renderResults();
  }

  function resetAll() {
    clearTimeout(inputTimer);
    P.state.searchQuery = "";
    P.state.searchCategory = "All";
    P.state.searchSort = "relevance";
    P.state.searchSubmitted = false;
    var inp = document.getElementById("search-input");
    if (inp) inp.value = "";
    render();
  }

  function onInput(value) {
    P.state.searchQuery = String(value || "").trim();
    P.state.searchSubmitted = false;
    if (P.state.searchQuery) P.state.searchCategory = "All";
    var clearBtn = document.getElementById("search-clear");
    if (clearBtn) clearBtn.hidden = !P.state.searchQuery;
    clearTimeout(inputTimer);
    inputTimer = setTimeout(function () {
      renderResults();
    }, 90);
  }

  function isOpen() {
    return P.state.tab === "search";
  }

  function open() {
    render();
    setTimeout(function () {
      var inp = document.getElementById("search-input");
      if (inp && document.activeElement !== inp && !P.state.searchSubmitted) inp.focus();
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

  function buildSuggestions(rawQuery) {
    var q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return [];
    var seen = {};
    var out = [];

    function push(term, meta, kind, boost) {
      var clean = String(term || "").trim();
      var key = clean.toLowerCase();
      if (!clean || seen[key]) return;
      var sc = 0;
      if (key === q) sc = 120;
      else if (key.indexOf(q) === 0) sc = 90;
      else if ((" " + key).indexOf(" " + q) !== -1) sc = 70;
      else if (key.indexOf(q) !== -1) sc = 45;
      else {
        var words = q.split(/\s+/).filter(Boolean);
        if (words.length > 1 && words.every(function (w) { return key.indexOf(w) !== -1; })) sc = 35;
      }
      if (!sc) return;
      seen[key] = true;
      out.push({ term: clean, meta: meta || "", kind: kind || "search", score: sc + (boost || 0) });
    }

    recents().forEach(function (term) {
      push(term, "Recent search", "history", 25);
    });

    (P.apps || []).forEach(function (app) {
      push(app.name, app.category || "App", "search", 18);
      if (app.category) push(app.category, "Category", "search", 10);
      if (app.developer) push(app.developer, "Developer", "search", 5);
      (app.tags || []).forEach(function (tg) {
        push(tg, "Related topic", "search", 8);
      });
      if (String(app.name || "").toLowerCase().indexOf(q) !== -1 && app.category) {
        push(app.category + " apps", "Related category", "search", 2);
      }
    });

    out.sort(function (a, b) { return b.score - a.score; });
    var picked = out.slice(0, 7);
    if (!seen[q]) {
      picked.push({ term: String(rawQuery).trim(), meta: "Search catalog", kind: "search", score: 1 });
    }
    return picked;
  }

  function suggestionsListHtml(rawQuery) {
    var items = buildSuggestions(rawQuery);
    return '<div class="search-sug-list" role="listbox" aria-label="Search suggestions">' +
      items.map(function (item) {
        var icon = item.kind === "history" ? HISTORY_ICON : P.art.uiIcon("search", { small: true });
        return '<div class="search-sug-row">' +
          '<button type="button" class="search-sug-row__pick" data-action="search-pick" data-value="' + esc(item.term) + '">' +
            '<span class="search-sug-row__icon">' + icon + '</span>' +
            '<span class="search-sug-row__text"><b>' + esc(item.term) + '</b>' +
              (item.meta ? '<small>' + esc(item.meta) + '</small>' : '') +
            '</span>' +
          '</button>' +
          '<button type="button" class="search-sug-row__fill" data-action="search-fill" data-value="' + esc(item.term) + '" aria-label="Insert query ' + esc(item.term) + '">' +
            FILL_ICON +
          '</button>' +
        '</div>';
      }).join("") +
    '</div>';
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
            HISTORY_ICON + '<span>' + esc(q) + '</span></button>' +
          '<button type="button" class="recent-pill__rm" data-action="search-recent-remove" data-value="' + esc(q) + '" aria-label="Remove ' + esc(q) + '">' +
            P.art.uiIcon("close", { small: true }) + '</button>' +
        '</span>';
      }).join("") + '</div></div>';
  }

  function popularTerms() {
    var seen = {};
    var picks = [];
    function add(term) {
      var clean = String(term || "").trim();
      var key = clean.toLowerCase();
      if (!clean || clean === "all" || seen[key]) return;
      seen[key] = true;
      picks.push(clean);
    }
    var ranked = (P.apps || []).slice().sort(function (a, b) {
      var sa = ui.liveStat(a.id), sb = ui.liveStat(b.id);
      return (sb.downloads * 3 + sb.views) - (sa.downloads * 3 + sa.views);
    });
    ranked.forEach(function (app) { if (picks.length < 4) add(app.name); });
    ranked.forEach(function (app) { if (picks.length < 6) add(app.category); });
    ranked.forEach(function (app) {
      (app.tags || []).forEach(function (tg) { if (picks.length < 8) add(tg); });
    });
    return picks;
  }

  function suggestionsHtml() {
    var picks = popularTerms();
    if (!picks.length) return "";
    return '<div class="search-suggest">' +
      '<div class="recent__head"><b>Popular searches</b></div>' +
      '<div class="chips">' + picks.map(function (term) {
        return '<button type="button" class="chip" data-action="search-recent" data-value="' + esc(term) + '">' + esc(term) + '</button>';
      }).join("") + '</div></div>';
  }

  function relatedAfterResultsHtml(query, results) {
    var qLower = String(query || "").trim().toLowerCase();
    var seen = {};
    var terms = [];
    function add(term) {
      var clean = String(term || "").trim();
      var key = clean.toLowerCase();
      if (!clean || key === qLower || key === "all" || seen[key]) return;
      seen[key] = true;
      terms.push(clean);
    }
    (results || []).forEach(function (app) {
      if (terms.length < 6) add(app.category);
      (app.tags || []).forEach(function (tg) { if (terms.length < 6) add(tg); });
    });
    popularTerms().forEach(function (term) { if (terms.length < 6) add(term); });
    if (!terms.length) return "";
    return '<div class="search-suggest">' +
      '<div class="recent__head"><b>Related searches</b></div>' +
      '<div class="chips">' + terms.map(function (term) {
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
          '<form id="search-form" class="search__box" role="search">' +
            '<input id="search-input" type="search" value="' + esc(P.state.searchQuery || "") + '" ' +
              'placeholder="' + esc(t("searchPlaceholder")) + '" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">' +
            '<button type="button" class="search__clear" id="search-clear" data-action="clear-search" aria-label="' + esc(t("clear")) + '"' +
              (P.state.searchQuery ? "" : " hidden") + '>' + P.art.uiIcon("close", { small: true }) + '</button>' +
            '<button type="submit" class="search__go" aria-label="' + esc(t("tabSearch")) + '">' + P.art.uiIcon("search", { small: true }) + '</button>' +
          '</form>' +
          '<div class="chips" id="search-chips"></div>' +
        '</div>' +
        '<div id="search-results"></div>' +
      '</section>';
    return true;
  }

  function renderChips() {
    var host = document.getElementById("search-chips");
    if (!host) return;
    var showChips = !!(P.state.searchSubmitted || P.state.searchCategory !== "All");
    host.hidden = !showChips;
    if (!showChips) { host.innerHTML = ""; return; }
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
    var submitted = !!state.searchSubmitted || category !== "All";

    var clearBtn = document.getElementById("search-clear");
    if (clearBtn) clearBtn.hidden = !query;

    var host = document.getElementById("search-results");
    if (!host) return;

    // 1. Initial Search home screen (no live app list dump)
    if (!query && !submitted) {
      host.innerHTML = recentHtml() + suggestionsHtml() + categoryGridHtml();
      return;
    }

    // 2. Typing suggestions mode (Google Play autocomplete / related searches, no live app cards)
    if (query && !state.searchSubmitted && category === "All") {
      host.innerHTML = suggestionsListHtml(query);
      return;
    }

    // 3. Explicit search results view
    var scored = [];
    P.apps.forEach(function (app) {
      if (category !== "All" && app.category !== category) return;
      var sc = query ? scoreMatch(app, query) : 1;
      if (sc > 0) scored.push({ app: app, score: sc });
    });

    var results = sortSearchResults(scored, state.searchSort || "relevance");
    var toolbar =
      '<div class="search-results__bar">' +
        '<button type="button" class="search-results__back" data-action="search-back">' +
          P.art.uiIcon("back", { small: true }) + '<span>Search home</span></button>' +
        '<select class="sort-select" id="search-sort" aria-label="Sort search results">' +
          searchSortOptions(state.searchSort || "relevance") +
        '</select>' +
      '</div>' +
      '<div class="toolbar">' +
        '<span class="section__count">' + results.length + ' ' + (results.length === 1 ? "result" : "results") +
          (query ? ' for "' + esc(query) + '"' : '') +
          (category !== "All" ? ' in ' + esc(category) : '') + '</span>' +
      '</div>';

    if (results.length) {
      host.innerHTML = toolbar + ui.appListHtml(results) + relatedAfterResultsHtml(query, results);
    } else {
      var msg = query ? t("searchNoMatch", { q: query }) : t("emptyNoCategory");
      host.innerHTML = toolbar +
        '<div class="empty">' + P.art.emptyArt() + '<p>' + esc(msg) + '</p>' +
        '<button type="button" class="btn-pill empty__reset" data-action="reset-search-filters">Reset search</button></div>';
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
    submit: submit,
    fillSuggestion: fillSuggestion,
    backToHome: backToHome,
    remember: remember,
    clearRecents: clearRecents,
    removeRecent: removeRecent,
    useRecent: useRecent,
    clearQuery: clearQuery,
    resetAll: resetAll
  };
})();
