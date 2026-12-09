/**
 * home.js — Apps / Games tabs with Play Store-style top view switcher (All apps / Top charts),
 * Featured Carousel, Collections, Trending, and PWA prompt without duplicate lists.
 */
(function () {
  "use strict";

  var P = Pley;
  var ui = P.ui;
  var t = ui.t;
  var carouselTimer = null;

  function isGame(a) { return String(a.type || "app").toLowerCase() === "game"; }

  function stopCarousel() {
    clearInterval(carouselTimer);
    carouselTimer = null;
  }

  function featuredCard(app) {
    var s = ui.liveStat(app.id);
    var sub = [app.developer, s.downloads ? ui.compact(s.downloads) + " " + t("downloads") : ""]
      .filter(Boolean).map(ui.esc).join(" · ");
    return '<button type="button" class="feature-card" data-action="open-app" data-id="' + ui.esc(app.id) + '">' +
        '<div class="feature-card__text">' +
          (app.category ? '<small>' + ui.esc(app.category) + '</small>' : '') +
          '<b>' + ui.esc(app.name) + '</b>' +
          (sub ? '<small>' + sub + '</small>' : '') +
          '<span class="feature-card__link">View details <span aria-hidden="true">›</span></span>' +
        '</div>' +
        '<div class="feature-card__icon">' + P.art.appIcon(app, 76) + '</div>' +
      '</button>';
  }

  function categoriesFor(list) {
    var categories = (P.config.categories || ["All"]).filter(function (c) { return c !== "All"; });
    (list || P.apps).forEach(function (app) {
      if (app.category && categories.indexOf(app.category) < 0) categories.push(app.category);
    });
    categories.sort(function (a, b) { return a.localeCompare(b); });
    return ["All"].concat(categories);
  }

  function collectionsFor(list) {
    var seen = {};
    (list || P.apps).forEach(function (app) {
      if (app.collection) seen[app.collection] = true;
    });
    return Object.keys(seen);
  }

  function stripItem(app) {
    return '<div class="strip-item" data-action="open-app" data-id="' + ui.esc(app.id) + '">' +
        P.art.appIcon(app, 104) +
        '<b>' + ui.esc(app.name) + '</b>' +
        '<small>' + ui.esc(ui.ratingText(app.id)) + '</small>' +
      '</div>';
  }

  function skeleton() {
    var row = '<div class="skel-row"><div class="skel skel--icon"></div>' +
      '<div class="skel-lines"><div class="skel skel--line"></div><div class="skel skel--line short"></div></div></div>';
    return '<div class="section"><h2 class="skel skel--title"></h2></div>' +
      '<div class="skel skel--feature"></div>' + row + row + row + row;
  }

  function section(title, count) {
    return '<div class="section"><h2>' + ui.esc(title) + '</h2>' +
      (count != null ? '<span class="section__count">' + count + '</span>' : '') + '</div>';
  }

  function dots(n) {
    if (n < 2) return "";
    return '<div class="dots" id="dots">' +
      Array.apply(null, new Array(n)).map(function (_, i) { return '<i class="' + (i === 0 ? "is-on" : "") + '"></i>'; }).join("") +
    '</div>';
  }

  function notifyCard() {
    if (P.live.notifyState() !== "default" || P.live.notifyDismissed()) return "";
    return '<div class="notify"><div><b>' + ui.esc(t("notifyTitle")) + '</b><small>' + ui.esc(t("notifyText")) + '</small></div>' +
      '<div class="notify__btns">' +
        '<button class="btn-sm is-alt" data-action="notify-dismiss">' + ui.esc(t("notifyLater")) + '</button>' +
        '<button class="btn-sm" data-action="notify-enable">' + ui.esc(t("notifyOn")) + '</button>' +
      '</div></div>';
  }

  function trendingSection(tabApps) {
    var idMap = {};
    tabApps.forEach(function (a) { idMap[a.id] = a; });
    var items = P.live.trending(6).map(function (x) { return idMap[x.id]; }).filter(Boolean);
    if (!items.length) return "";
    return section(t("trending")) + '<div class="strip">' + items.map(stripItem).join("") + '</div>';
  }

  function viewFilterBar(tab, activeView) {
    var allLabel = tab === "games" ? t("tabGames") : t("allApps");
    return '<div class="home-views" role="tablist" aria-label="Catalog view">' +
      '<button type="button" role="tab" aria-selected="' + (activeView !== "charts") + '" class="home-view-btn' + (activeView !== "charts" ? " is-on" : "") + '" data-action="home-view" data-value="all">' + ui.esc(allLabel) + '</button>' +
      '<button type="button" role="tab" aria-selected="' + (activeView === "charts") + '" class="home-view-btn' + (activeView === "charts" ? " is-on" : "") + '" data-action="home-view" data-value="charts">Top charts</button>' +
    '</div>';
  }

  function topChartsPage(sourceApps, tab) {
    var state = P.state;
    var filtered = sourceApps.filter(function (a) {
      if (state.category !== "All" && a.category !== state.category) return false;
      return true;
    });
    var chartMode = state.chart || "free";
    var ranked;
    if (chartMode === "rating") ranked = ui.sortApps(filtered, "rating");
    else if (chartMode === "downloads") ranked = ui.sortApps(filtered, "downloads");
    else ranked = ui.sortApps(filtered.filter(function (a) { return !a.price || /free/i.test(a.price); }), "downloads");

    var chartTabs = [
      ["free", "Top free"],
      ["downloads", "Most downloaded"],
      ["rating", "Top rated"]
    ];
    var cats = categoriesFor(sourceApps);
    var html = section(tab === "games" ? "Top chart games" : "Top charts", ranked.length) +
      '<div class="chips">' + chartTabs.map(function (c) {
        return '<button type="button" class="chip' + (chartMode === c[0] ? " is-on" : "") + '" data-action="home-chart" data-value="' + c[0] + '">' + ui.esc(c[1]) + '</button>';
      }).join("") + '</div>';

    if (cats.length > 2) {
      html += '<div class="chips">' + cats.map(function (c) {
        var on = c === state.category ? " is-on" : "";
        return '<button type="button" class="chip' + on + '" data-action="home-category" data-value="' + ui.esc(c) + '">' + ui.esc(c) + '</button>';
      }).join("") + '</div>';
    }

    if (ranked.length) {
      html += '<div class="app-list">' + ranked.map(function (app, idx) {
        return ui.appRow(app, idx + 1);
      }).join("") + '</div>';
    } else {
      html += ui.emptyState(tab === "games" ? t("emptyGames") : t("emptyNoCategory"));
    }
    return html;
  }

  function collectionsSection(sourceApps) {
    var cols = collectionsFor(sourceApps);
    if (!cols.length) return "";
    var activeCol = P.state.collection || "";
    return '<div class="chips collections-bar">' +
      cols.map(function (c) {
        var on = activeCol === c ? " is-on" : "";
        return '<button type="button" class="chip' + on + '" data-action="home-collection" data-value="' + ui.esc(c) + '">' + ui.esc(c) + '</button>';
      }).join("") +
    '</div>';
  }

  function render() {
    var main = document.getElementById("main");
    if (!main) return;
    if (!P.state.loaded) { stopCarousel(); main.innerHTML = skeleton(); return; }

    var state = P.state, apps = P.apps, tab = state.tab;
    var tabApps = tab === "games" ? apps.filter(isGame) : apps.filter(function (a) { return !isGame(a); });
    var activeView = state.homeView === "charts" ? "charts" : "all";
    var html = "";

    if (tabApps.length) {
      html += viewFilterBar(tab, activeView);
    }

    if (activeView === "charts" && tabApps.length) {
      stopCarousel();
      html += topChartsPage(tabApps, tab);
      main.innerHTML = html;
      return;
    }

    var base = tabApps.filter(function (a) {
      if (state.category !== "All" && a.category !== state.category) return false;
      if (state.collection && a.collection !== state.collection) return false;
      return true;
    });
    var list = ui.sortApps(base, state.sort);

    if (tab === "apps") {
      if (P.pwa && P.pwa.bannerHtml) html += P.pwa.bannerHtml();
      var newest = ui.sortApps(tabApps, "latest").slice(0, P.config.site.newAppsCount);
      if (newest.length) {
        html += section(t("newApps")) +
          '<div class="feature" id="feature">' + newest.map(featuredCard).join("") + '</div>' + dots(newest.length);
      }
      html += notifyCard();
      ui.adsFor("home-top").forEach(function (ad) { html += ui.adBanner(ad); });
      var noticeRows = Object.keys(P.notices || {}).map(function (k) { return P.notices[k]; }).filter(function (n) { return n && n.enabled !== false; });
      if (noticeRows.length) {
        var n = noticeRows[0];
        html += '<div class="pa-notice"><b>' + ui.esc(n.title || "PleyApp notice") + '</b><small>' + ui.esc(n.description || "") + '</small></div>';
      }
      html += trendingSection(tabApps);

      var saved = tabApps.filter(function (a) { return P.store.isFavorite(a.id); });
      if (saved.length) html += section(t("saved"), saved.length) + '<div class="strip">' + saved.map(stripItem).join("") + '</div>';
    }

    var title = tab === "games" ? t("tabGames") : t("allApps");
    var empty = tab === "games" ? t("emptyGames") : (tabApps.length ? t("emptyNoCategory") : t("emptyNoApps"));

    var gameCats = categoriesFor(tabApps);
    html += section(title, list.length);
    if (tabApps.length || state.category !== "All") {
      html += '<div class="chips">' + gameCats.map(function (c) {
        var on = c === state.category ? " is-on" : "";
        return '<button type="button" class="chip' + on + '" data-action="home-category" data-value="' + ui.esc(c) + '">' + ui.esc(c) + '</button>';
      }).join("") + '</div>' +
      collectionsSection(tabApps) +
      '<div class="toolbar"><span></span>' +
        '<select class="sort-select" id="sort-select" aria-label="Sort">' + sortOptions(state.sort) + '</select>' +
      '</div>';
    }
    if (list.length) {
      html += ui.appListHtml(list);
    } else if (tab === "games") {
      html += '<div class="empty">' + P.art.emptyArt() + '<p>' + ui.esc(empty) + '</p>' +
        '<button type="button" class="btn-pill empty__reset" data-action="tab" data-value="apps">Explore Apps</button></div>';
    } else {
      html += ui.emptyState(empty);
    }

    var oldFeature = document.getElementById("feature");
    var keep = oldFeature ? oldFeature.scrollLeft : 0;
    main.innerHTML = html;
    var newFeature = document.getElementById("feature");
    if (newFeature && keep) newFeature.scrollLeft = keep;
    startCarousel();
  }

  function sortOptions(current) {
    return [
      ["latest", t("sortLatest")],
      ["downloads", t("sortDownloads")],
      ["rating", t("sortRating")],
      ["name", t("sortName")]
    ].map(function (o) {
      return '<option value="' + o[0] + '"' + (current === o[0] ? " selected" : "") + '>' + ui.esc(o[1]) + '</option>';
    }).join("");
  }

  function startCarousel() {
    stopCarousel();
    var feature = document.getElementById("feature");
    if (!feature || feature.children.length < 2) return;

    var step = Math.max(1, feature.firstElementChild.offsetWidth + 14);
    var index = Math.min(feature.children.length - 1, Math.max(0, Math.round(feature.scrollLeft / step) || 0));
    function setDot(i) {
      document.querySelectorAll("#dots i").forEach(function (dot, n) { dot.classList.toggle("is-on", n === i); });
    }
    setDot(index);
    feature.addEventListener("scroll", function () {
      var curStep = Math.max(1, feature.firstElementChild.offsetWidth + 14);
      index = Math.min(feature.children.length - 1, Math.max(0, Math.round(feature.scrollLeft / curStep)));
      setDot(index);
    }, { passive: true });

    carouselTimer = setInterval(function () {
      if (document.hidden || document.body.classList.contains("is-locked") || document.body.classList.contains("account-open") || document.body.classList.contains("admin-open")) return;
      index = (index + 1) % feature.children.length;
      var card = feature.children[index];
      var baseLeft = feature.firstElementChild ? feature.firstElementChild.offsetLeft : 0;
      feature.scrollTo({ left: card.offsetLeft - baseLeft, behavior: "smooth" });
      setDot(index);
    }, P.config.site.carouselMs);
  }

  P.home = { render: render, stopCarousel: stopCarousel, categories: categoriesFor };
})();
