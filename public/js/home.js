/**
 * home.js — Home / Games / Saved tabs. Skeleton loading, trending, notify card.
 */
(function () {
  "use strict";

  var P = Pley;
  var ui = P.ui;
  var t = ui.t;
  var carouselTimer = null;

  function isGame(a) { return String(a.type || "app").toLowerCase() === "game"; }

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

  function categoryChips(active) {
    return categoriesFor(P.apps).map(function (c) {
      var on = c === active ? " is-on" : "";
      return '<button class="chip' + on + '" data-action="home-category" data-value="' + ui.esc(c) + '">' + ui.esc(c) + '</button>';
    }).join("");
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

  function trendingSection() {
    var items = P.live.trending(6).map(function (x) { return P.find(x.id); }).filter(Boolean);
    if (!items.length) return "";
    return section(t("trending")) + '<div class="strip">' + items.map(stripItem).join("") + '</div>';
  }

  function render() {
    var main = document.getElementById("main");
    if (!P.state.loaded) { main.innerHTML = skeleton(); return; }

    var state = P.state, apps = P.apps, tab = state.tab;
    var base = apps.filter(function (a) { return state.category === "All" || a.category === state.category; });
    if (tab === "games") base = base.filter(isGame);
    if (tab === "saved") base = base.filter(function (a) { return P.store.isFavorite(a.id); });
    var list = ui.sortApps(base, state.sort);
    var html = "";

    if (tab === "home") {
      var newest = ui.sortApps(apps, "latest").slice(0, P.config.site.newAppsCount);
      if (newest.length) {
        html += section(t("newApps")) +
          '<div class="feature" id="feature">' + newest.map(featuredCard).join("") + '</div>' + dots(newest.length);
      }
      html += notifyCard();
      ui.adsFor("home-top").forEach(function (ad) { html += ui.adBanner(ad); });
      var noticeRows=Object.keys(P.notices||{}).map(function(k){return P.notices[k];}).filter(function(n){return n && n.enabled!==false;});
      if(noticeRows.length){var n=noticeRows[0];html += '<div class="pa-notice"><b>'+ui.esc(n.title||"PleyApp notice")+'</b><small>'+ui.esc(n.description||"")+'</small></div>';}
      html += trendingSection();

      var saved = apps.filter(function (a) { return P.store.isFavorite(a.id); });
      if (saved.length) html += section(t("saved"), saved.length) + '<div class="strip">' + saved.map(stripItem).join("") + '</div>';
      var recent = P.store.recent().map(P.find).filter(Boolean);
      if (recent.length) html += section(t("recent")) + '<div class="strip">' + recent.map(stripItem).join("") + '</div>';
    }

    var title = tab === "games" ? t("tabGames") : tab === "saved" ? t("tabSaved") : t("allApps");
    var empty = tab === "games" ? t("emptyGames") : tab === "saved" ? t("emptySaved")
      : (apps.length ? t("emptyNoCategory") : t("emptyNoApps"));

    html += section(title, list.length) +
      '<div class="chips">' + categoryChips(state.category) + '</div>' +
      '<div class="toolbar"><span></span>' +
        '<select class="sort-select" id="sort-select" aria-label="Sort">' + sortOptions(state.sort) + '</select>' +
      '</div>' +
      (list.length ? ui.appListHtml(list) : ui.emptyState(empty));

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
    clearInterval(carouselTimer);
    var feature = document.getElementById("feature");
    if (!feature || feature.children.length < 2) return;

    var index = Math.round(feature.scrollLeft / (feature.firstElementChild.offsetWidth + 14)) || 0;
    function setDot(i) {
      document.querySelectorAll("#dots i").forEach(function (dot, n) { dot.classList.toggle("is-on", n === i); });
    }
    feature.addEventListener("scroll", function () {
      var step = feature.firstElementChild.offsetWidth + 14;
      index = Math.round(feature.scrollLeft / step);
      setDot(index);
    }, { passive: true });

    carouselTimer = setInterval(function () {
      if (document.body.classList.contains("is-locked")) return;
      index = (index + 1) % feature.children.length;
      var card = feature.children[index];
      feature.scrollTo({ left: card.offsetLeft - feature.offsetLeft - 16, behavior: "smooth" });
      setDot(index);
    }, P.config.site.carouselMs);
  }

  P.home = { render: render, categories: categoriesFor };
})();
