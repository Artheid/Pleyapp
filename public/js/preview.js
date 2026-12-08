/**
 * preview.js — app detail page (Play Store style).
 * Phone: single column. Tablet/PC: 2 columns (main + sidebar). Sticky install bar, screenshot viewer.
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, t = ui.t, esc = ui.esc;
  var viewerOpen = false;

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
    P.reviews.release("preview");
    document.getElementById("preview").classList.remove("is-open");
    P.state.openId = null;
    if (!options.fromUrl && /^\/(apps|games)\//.test(location.pathname)) {
      history.replaceState({ pleyHome: true }, "", "/");
    }
    setOG(null);
    ui.lockScroll(false);
    if (P.refresh) P.refresh();
    else P.home.render();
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
    var verifiedBadge = app.verified !== false
      ? '<span class="pv-verified">' + P.art.uiIcon("shield", { small: true }) + ' Verified APK</span>'
      : '';
    return '<div class="pv-head">' +
        P.art.appIcon(app, 96) +
        '<div class="pv-head__text">' +
          '<h1>' + esc(app.name) + '</h1>' +
          (app.developer ? '<div class="pv-dev">' + esc(app.developer) + '</div>' : '') +
          '<div class="pv-badges-row">' +
            (app.category ? '<span class="pv-cat">' + esc(app.category) + '</span>' : '') +
            verifiedBadge +
            (app.containsAds ? '<span class="pv-ads-badge">Contains ads</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function statsInner(app) {
    var s = ui.liveStat(app.id);
    var ratingLabel = s.ratingCount
      ? ui.compact(s.ratingCount) + " " + (s.ratingCount === 1 ? t("ratingSingle") : t("ratings"))
      : t("rating");
    var items = [
      [ui.ratingText(app.id), ratingLabel],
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
      return '<img src="' + esc(url) + '" alt="Screenshot ' + (i + 1) + '" loading="lazy" onerror="this.style.display=\'none\'" data-action="open-shot" data-id="' +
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
    var meta = [];
    if (app.version) meta.push(t("version") + " " + app.version);
    if (app.updated) meta.push(t("updated") + " " + ui.relTime(app.updated));
    var history = Array.isArray(app.releases) && app.releases.length ? app.releases : [];
    var historyHtml = "";
    if (history.length) {
      historyHtml = '<details class="pv-releases"><summary>Release history (' + history.length + ')</summary><div class="pv-releases__list">' +
        history.map(function (rel) {
          var relUrl = rel.downloadUrl ? ui.safeUrl(rel.downloadUrl, false) : "";
          return '<div class="pv-rel-item">' +
            '<div class="pv-rel-item__top"><b>' + esc(rel.version || app.version || "Release") + '</b>' +
              '<small>' + esc([rel.date, rel.size].filter(Boolean).join(" · ")) + '</small></div>' +
            (rel.notes ? '<p>' + esc(rel.notes) + '</p>' : '') +
            (relUrl ? '<a class="btn-sm is-alt pv-rel-dl" href="' + esc(relUrl) + '" download rel="noopener noreferrer" data-track="download" data-id="' + esc(app.id) + '">Download ' + esc(rel.version || "") + '</a>' : '') +
          '</div>';
        }).join("") + '</div></details>';
    }
    if (!app.whatsNew && !historyHtml) return "";
    return section(t("whatsNew"),
      (app.whatsNew ? '<p class="pv-news">' + esc(app.whatsNew) + '</p>' : '') +
      (meta.length ? '<div class="pv-meta">' + meta.map(esc).join(" · ") + '</div>' : '') +
      historyHtml);
  }

  function securitySection(app) {
    var perms = Array.isArray(app.permissions) ? app.permissions.filter(Boolean) : [];
    var sha = app.sha256 ? String(app.sha256).trim() : "";
    var verifyLabel = app.verified !== false ? "Verified official build by " + (app.developer || "Artheid Studio") : "Community package";
    return section("Security & Permissions",
      '<div class="pv-sec-card">' +
        '<div class="pv-sec-badge">' + P.art.uiIcon("shield", { small: true }) + '<span>' + esc(verifyLabel) + '</span></div>' +
        (sha
          ? '<div class="pv-hash-row"><div><small>SHA-256 Checksum</small><code>' + esc(sha) + '</code></div>' +
              '<button type="button" class="btn-sm is-alt" data-action="copy-hash" data-value="' + esc(sha) + '">Copy</button></div>'
          : '<p class="pv-meta">Official GitHub Release package over HTTPS.</p>') +
        (perms.length
          ? '<div class="pv-perms"><small>App permissions:</small><div class="pv-tags">' +
              perms.map(function (p) { return '<span class="pv-tag">' + esc(p) + '</span>'; }).join("") +
            '</div></div>'
          : '') +
      '</div>');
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
            securitySection(app) +
            appInfo(app) +
          '</div>' +
          '<aside class="pv-side">' +
            similar(app) +
            (bottomAd ? '<div class="pv-ad">' + ui.adBanner(bottomAd) + '</div>' : '') +
          '</aside>' +
        '</div>' +
      '</div>';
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

  // ---------- Screenshot viewer ----------
  function viewerEl() { return document.getElementById("viewer"); }

  function hideViewer() {
    viewerOpen = false;
    viewerEl().classList.remove("is-open");
  }

  function openViewer(appId, index) {
    var app = P.find(appId);
    if (!app || !app.screenshots || !app.screenshots.length) return;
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
      '<button class="viewer__nav viewer__nav--prev" id="viewer-prev" data-action="viewer-prev" aria-label="Previous">' + PREV + '</button>' +
      '<button class="viewer__nav viewer__nav--next" id="viewer-next" data-action="viewer-next" aria-label="Next">' + ARROW + '</button>';
    el.classList.add("is-open");

    var track = document.getElementById("viewer-track");
    var total = app.screenshots.length;
    var targetIndex = Math.max(0, Math.min(total - 1, Number(index) || 0));
    function count() {
      var i = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
      var countEl = document.getElementById("viewer-count");
      if (countEl) countEl.textContent = (i + 1) + " / " + total;
      var prevBtn = document.getElementById("viewer-prev");
      var nextBtn = document.getElementById("viewer-next");
      if (prevBtn) { prevBtn.disabled = i <= 0; prevBtn.style.opacity = i <= 0 ? "0.35" : ""; }
      if (nextBtn) { nextBtn.disabled = i >= total - 1; nextBtn.style.opacity = i >= total - 1 ? "0.35" : ""; }
    }
    function jumpToInitial() {
      if (track.clientWidth > 0) {
        track.style.scrollSnapType = "none";
        track.scrollLeft = targetIndex * track.clientWidth;
        track.style.scrollSnapType = "";
      }
      count();
    }
    track.addEventListener("scroll", count, { passive: true });
    requestAnimationFrame(function () {
      jumpToInitial();
      setTimeout(jumpToInitial, 40);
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
    var title = app ? app.name + " - " + site.name : site.name + " – Official Android Apps, Tools & Entertainment Store";
    var desc = app ? (app.shortDescription || app.description || "Discover " + app.name + " on PleyApp.") : "Discover and download verified Android apps, emergency tools, utilities, and live entertainment directly from Artheid Studio on PleyApp.";
    var image = app && app.iconUrl ? ui.assetUrl(app.iconUrl) : ui.assetUrl(site.logo);
    var url = app ? P.urlFor(app) : location.origin + "/";

    document.title = title;
    ensureMeta("name", "description").setAttribute("content", desc.slice(0, 155));
    ensureMeta("property", "og:title").setAttribute("content", title);
    ensureMeta("property", "og:description").setAttribute("content", desc.slice(0, 155));
    ensureMeta("property", "og:image").setAttribute("content", image);
    ensureMeta("property", "og:url").setAttribute("content", url);
    ensureMeta("name", "twitter:card").setAttribute("content", app ? "summary" : "summary_large_image");
    ensureMeta("name", "twitter:title").setAttribute("content", title);
    ensureMeta("name", "twitter:description").setAttribute("content", desc.slice(0, 155));
    ensureMeta("name", "twitter:image").setAttribute("content", image);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = url;
  }

  P.preview = {
    open: open, close: close, render: render, refreshLive: refreshLive,
    openViewer: openViewer, closeViewer: closeViewer, stepViewer: stepViewer, isViewerOpen: isViewerOpen
  };
})();
