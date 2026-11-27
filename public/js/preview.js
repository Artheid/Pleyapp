/**
 * preview.js — app detail page (Play Store style).
 * Phone: single column. Tablet/PC: 2 columns (main + sidebar). Sticky install bar, screenshot viewer.
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, t = ui.t, esc = ui.esc;
  var observer = null, viewerOpen = false, viewerAppId = null;

  var ARROW = '<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  var CLOSE = '<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var PREV = '<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

  function section(title, body, id) {
    return '<section class="pv-sec"' + (id ? ' id="' + id + '"' : '') + '><h2>' + esc(title) + '</h2>' + body + '</section>';
  }
  function infoRow(label, value) {
    return '<div class="pv-info__row"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
  }

  // ---------- Open / close ----------
  function open(id, options) {
    options = options || {};
    var app = P.find(id);
    if (!app) return;
    P.state.openId = id;
    P.store.markRecent(id);
    P.live.trackView(id);
    if (!options.fromUrl) {
      var target = new URL(P.urlFor(app));
      if (location.pathname !== target.pathname) history.pushState({ pleyDetail: true }, "", target.pathname);
    }
    render();
    setOG(app);
    var el = document.getElementById("preview");
    el.classList.add("is-open");
    el.scrollTop = 0;
    ui.lockScroll(true);
    P.reviews.use("preview", id);
    P.reviews.repaint();
  }

  function close(options) {
    options = options || {};
    teardownBar();
    P.reviews.release("preview");
    document.getElementById("preview").classList.remove("is-open");
    P.state.openId = null;
    if (!options.fromUrl && /^\/(apps|games)\//.test(location.pathname)) {
      history.replaceState({ pleyHome: true }, "", "/");
    }
    setOG(null);
    ui.lockScroll(false);
    P.home.render();
  }

  // ---------- Sections ----------
  function topBar(app) {
    var canShare = !!(app.downloadUrl || app.playUrl);
    return '<div class="pv-top">' +
        '<button class="icon-btn" data-action="close-preview" aria-label="' + t("back") + '">' + P.art.uiIcon("back") + '</button>' +
        '<span class="pv-top__title">' + esc(app.name) + '</span>' +
        (canShare
          ? '<button class="icon-btn" data-action="share" data-id="' + esc(app.id) + '" aria-label="' + t("share") + '">' +
              P.art.uiIcon("share") + '</button>'
          : '') +
      '</div>';
  }

  function header(app) {
    return '<div class="pv-head">' +
        P.art.appIcon(app, 96) +
        '<div class="pv-head__text">' +
          '<h1>' + esc(app.name) + '</h1>' +
          (app.developer ? '<div class="pv-dev">' + esc(app.developer) + '</div>' : '') +
          (app.category ? '<div class="pv-cat">' + esc(app.category) + '</div>' : '') +
          (app.containsAds ? '<span class="pv-ads-badge">Contains ads</span>' : '') +
          ui.updatedBadge(app) +
        '</div>' +
      '</div>';
  }

  function statsInner(app) {
    var s = ui.liveStat(app.id);
    var items = [
      [(s.rating == null ? "0.0" : (s.rating * 2).toFixed(1)) + "/10.0 ★", s.ratingCount ? ui.compact(s.ratingCount) + " " + t("reviews") : t("rating")],
      [ui.compact(s.downloads), t("downloads")],
      [ui.compact(s.saves), t("saved")],
      [ui.compact(s.views), t("views")]
    ];
    if (app.size) items.push([app.size, t("size")]);
    if (app.ageRating) items.push([app.ageRating, t("age")]);
    return items.map(function (x) {
      return '<div><b>' + esc(x[0]) + '</b><small>' + esc(x[1]) + '</small></div>';
    }).join("");
  }

  function actions(app) {
    var fav = P.store.isFavorite(app.id);
    return '<div class="pv-actions">' +
        ui.primaryLink(app, "btn-block") +
        '<button class="pv-save' + (fav ? " is-on" : "") + '" data-action="toggle-favorite" data-id="' + esc(app.id) + '" ' +
          'aria-label="' + t("save") + '">' + P.art.uiIcon("heart", { filled: fav }) + '</button>' +
      '</div>';
  }

  function screenshots(app) {
    if (!app.screenshots || !app.screenshots.length) return "";
    var imgs = app.screenshots.map(function (src, i) {
      var url = ui.assetUrl(src);
      if (!url) return "";
      return '<img src="' + esc(url) + '" alt="Screenshot ' + (i + 1) + '" loading="lazy" data-action="open-shot" data-id="' +
        esc(app.id) + '" data-value="' + i + '">';
    }).join("");
    if (!imgs) return "";
    return section(t("screenshots"), '<div class="pv-shots">' + imgs + '</div>');
  }

  function about(app) {
    var body = "";
    if (app.description) body += '<p class="pv-about">' + esc(app.description) + '</p>';
    else if (app.shortDescription) body += '<p class="pv-about">' + esc(app.shortDescription) + '</p>';
    if (app.tags && app.tags.length) {
      body += '<div class="pv-tags">' + app.tags.map(function (tag) {
        return '<span class="pv-tag">' + esc(tag) + '</span>';
      }).join("") + '</div>';
    }
    return body ? section(t("about"), body) : "";
  }

  function reviewsSection(app) {
    return '<section class="pv-sec" id="reviews">' +
      '<div class="pv-sec__head"><h2>' + esc(t("reviewsTitle")) + '</h2>' +
        '<button class="icon-btn" data-action="rv-open" data-id="' + esc(app.id) + '" aria-label="' + esc(t("seeAllReviews")) + '">' + ARROW + '</button></div>' +
      '<div id="rv-summary"></div>' +
      '<div class="rv-list" id="rv-list"><p class="rv-empty">' + esc(t("reviewsLoading")) + '</p></div>' +
      '<button class="btn-block is-alt-outline" data-action="rv-open" data-id="' + esc(app.id) + '">' + esc(t("seeAllReviews")) + '</button>' +
    '</section>';
  }

  function whatsNew(app) {
    if (!app.whatsNew) return "";
    var meta = [];
    if (app.version) meta.push(t("version") + " " + app.version);
    if (app.updated) meta.push(t("updated") + " " + ui.relTime(app.updated));
    return section(t("whatsNew"),
      '<p class="pv-news">' + esc(app.whatsNew) + '</p>' +
      (meta.length ? '<div class="pv-meta">' + meta.map(esc).join(" · ") + '</div>' : ''));
  }

  function appInfo(app) {
    var rows = [];
    if (app.developer) rows.push([t("developer"), app.developer]);
    if (app.category) rows.push([t("category"), app.category]);
    if (app.version) rows.push([t("version"), app.version]);
    if (app.updated) rows.push([t("updated"), app.updated]);
    if (app.size) rows.push([t("size"), app.size]);
    if (app.android) rows.push([t("android"), app.android]);
    if (app.price) rows.push([t("price"), app.price]);
    if (app.ageRating) rows.push([t("ageRating"), app.ageRating]);
    if (app.containsAds) rows.push(["Ads", "Contains ads"]);
    if (app.developerEmail) rows.push(["Developer contact", app.developerEmail]);
    if (!rows.length) return "";
    return section(t("appInfo"),
      '<div class="pv-info">' + rows.map(function (r) { return infoRow(r[0], r[1]); }).join("") + '</div>');
  }

  function similar(app) {
    var others = P.apps.filter(function (x) {
      return x.id !== app.id && x.category && x.category === app.category && (x.downloadUrl || x.playUrl);
    });
    if (!others.length) return "";
    var items = others.map(function (x) {
      return '<div class="pv-sim" data-action="open-app" data-id="' + esc(x.id) + '">' +
        P.art.appIcon(x, 72) +
        '<b>' + esc(x.name) + '</b>' +
        '<small>' + esc(x.category || "") + ' · ' + esc(ui.ratingText(x.id)) + '</small></div>';
    }).join("");
    return section(t("similar"), '<div class="pv-similar">' + items + '</div>');
  }

  // ---------- Render ----------
  function render() {
    var app = P.find(P.state.openId);
    if (!app) return;
    var bottomAd = ui.adFor("preview");

    document.getElementById("preview").innerHTML =
      '<div class="pv">' +
        topBar(app) +
        '<div class="pv-cols">' +
          '<div class="pv-main">' +
            header(app) +
            '<div class="pv-stats" id="pv-stats">' + statsInner(app) + '</div>' +
            actions(app) +
            screenshots(app) +
            about(app) +
            reviewsSection(app) +
            whatsNew(app) +
            appInfo(app) +
          '</div>' +
          '<aside class="pv-side">' +
            similar(app) +
            (bottomAd ? '<div class="pv-ad">' + ui.adBanner(bottomAd) + '</div>' : '') +
          '</aside>' +
        '</div>' +
      '</div>';

    setupBar(app);
  }

  // Live: shudhu stats + reviews paint. Form/scroll nosto hoy na.
  function refreshLive() {
    var app = P.find(P.state.openId);
    if (!app) return;
    var s = document.getElementById("pv-stats");
    if (s) s.innerHTML = statsInner(app);
    var sv = document.querySelector("#preview .pv-save");
    if (sv) {
      var fav = P.store.isFavorite(app.id);
      sv.classList.toggle("is-on", fav);
      sv.innerHTML = P.art.uiIcon("heart", { filled: fav });
    }
    P.reviews.repaint();
  }

  // ---------- Sticky install bar ----------
  function teardownBar() {
    if (observer) { observer.disconnect(); observer = null; }
    var bar = document.getElementById("pv-bar");
    if (bar) { bar.classList.remove("is-show"); bar.innerHTML = ""; }
  }

  function setupBar(app) {
    teardownBar();
    var bar = document.getElementById("pv-bar");
    var link = ui.primaryLink(app, "btn-pill");
    if (!bar || !link || !("IntersectionObserver" in window)) return;
    bar.innerHTML = '<div class="pv-bar__in">' + P.art.appIcon(app, 40) +
      '<div class="pv-bar__text"><b>' + esc(app.name) + '</b>' +
      (app.developer ? '<small>' + esc(app.developer) + '</small>' : '') + '</div>' + link + '</div>';
    var target = document.querySelector("#preview .pv-actions");
    if (!target) return;
    observer = new IntersectionObserver(function (entries) {
      var e = entries[0];
      bar.classList.toggle("is-show", !e.isIntersecting && e.boundingClientRect.top < 0);
    }, { root: document.getElementById("preview"), threshold: 0 });
    observer.observe(target);
  }

  // ---------- Screenshot viewer ----------
  function viewerEl() { return document.getElementById("viewer"); }

  function hideViewer() {
    viewerOpen = false;
    viewerEl().classList.remove("is-open");
  }

  function openViewer(appId, index) {
    var app = P.find(appId);
    if (!app || !app.screenshots || !app.screenshots.length) return;
    viewerAppId = appId;
    var el = viewerEl();
    el.innerHTML =
      '<div class="viewer__bar"><span id="viewer-count"></span>' +
        '<button class="icon-btn" data-action="viewer-close" aria-label="Close">' + CLOSE + '</button></div>' +
      '<div class="viewer__track" id="viewer-track">' +
        app.screenshots.map(function (src) {
          var url = ui.assetUrl(src);
          return url ? '<div class="viewer__slide"><img src="' + esc(url) + '" alt=""></div>' : "";
        }).join("") +
      '</div>' +
      '<button class="viewer__nav viewer__nav--prev" data-action="viewer-prev" aria-label="Previous">' + PREV + '</button>' +
      '<button class="viewer__nav viewer__nav--next" data-action="viewer-next" aria-label="Next">' + ARROW + '</button>';
    el.classList.add("is-open");

    var track = document.getElementById("viewer-track");
    var total = app.screenshots.length;
    function count() {
      var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      document.getElementById("viewer-count").textContent = (i + 1) + " / " + total;
    }
    track.addEventListener("scroll", count, { passive: true });
    requestAnimationFrame(function () {
      track.scrollLeft = index * track.clientWidth;
      count();
    });
    if (!viewerOpen) { viewerOpen = true; ui.openOverlay(hideViewer); }
  }

  function closeViewer() { if (viewerOpen) ui.closeOverlay(); }
  function stepViewer(dir) {
    var track = document.getElementById("viewer-track");
    if (track) track.scrollBy({ left: dir * track.clientWidth, behavior: "smooth" });
  }
  function isViewerOpen() { return viewerOpen; }

  // ---------- SEO / share meta (client side) ----------
  function ensureMeta(attr, key) {
    var el = document.querySelector("meta[" + attr + '="' + key + '"]');
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    return el;
  }
  function setOG(app) {
    var site = P.config.site;
    var title = app ? app.name + " - " + site.name : site.name;
    var desc = app ? (app.shortDescription || app.description || "Discover " + app.name + " on PleyApp.") : "Discover apps and games on PleyApp.";
    var image = app && app.iconUrl ? ui.assetUrl(app.iconUrl) : ui.assetUrl(site.logo);
    var url = app ? P.urlFor(app) : location.origin + "/";

    document.title = title;
    ensureMeta("name", "description").setAttribute("content", desc.slice(0, 155));
    ensureMeta("property", "og:title").setAttribute("content", title);
    ensureMeta("property", "og:description").setAttribute("content", desc.slice(0, 155));
    ensureMeta("property", "og:image").setAttribute("content", image);
    ensureMeta("property", "og:url").setAttribute("content", url);
    ensureMeta("name", "twitter:card").setAttribute("content", "summary");
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = url;
  }

  P.preview = {
    open: open, close: close, render: render, refreshLive: refreshLive,
    openViewer: openViewer, closeViewer: closeViewer, stepViewer: stepViewer, isViewerOpen: isViewerOpen
  };
})();
