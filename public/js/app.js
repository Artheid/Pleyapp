/**
 * app.js — entry: routing (home / detail / reviews), tabs, global actions, back button, pull-to-refresh.
 */
(function () {
  "use strict";
  var P = Pley, ui = P.ui, t = ui.t;
  P.apps = window.PLEY_APPS || [];
  P.setRemoteCatalog = function(remote){
    var base=(window.PLEY_APPS||[]).slice(), map={};
    base.forEach(function(a){map[a.id]=a;});
    Object.keys(remote||{}).forEach(function(id){var row=remote[id]||{};if(row.deleted===true || row.published===false){delete map[id];return;}map[id]=Object.assign({},map[id]||{},row,{id:id});});
    P.apps=Object.keys(map).map(function(id){return map[id];});
    P.refresh();
  };
  P.applyRemoteSiteSettings = function(cfg){
    var site=P.config.site;
    ["name","version","developer","logo","accent","accentEnd"].forEach(function(k){if(cfg[k]!=null)site[k]=cfg[k];});
    if(cfg.name){document.title=cfg.name;var n=document.getElementById("brand-name");if(n)n.textContent=cfg.name;var splashName=document.getElementById("splash-name");if(splashName)splashName.textContent=cfg.name;}
    if(cfg.logo!==undefined){var logo=document.getElementById("brand-logo");var splashLogo=document.getElementById("splash-logo");if(logo)logo.innerHTML=P.art.logo(32);if(splashLogo)splashLogo.innerHTML=P.art.logo(52);}
    if(typeof cfg.accent === "string" && /^#[0-9a-f]{3,8}$/i.test(cfg.accent))document.documentElement.style.setProperty("--brand",cfg.accent);
    if(typeof cfg.accentEnd === "string" && /^#[0-9a-f]{3,8}$/i.test(cfg.accentEnd))document.documentElement.style.setProperty("--brand-2",cfg.accentEnd);
  };
  P.state = {
    tab: "home", category: "All", sort: "latest",
    searchQuery: "", searchCategory: "All",
    openId: null, loaded: false
  };

  P.find = function (id) {
    for (var i = 0; i < P.apps.length; i++) if (P.apps[i].id === id) return P.apps[i];
    return null;
  };
  P.urlFor = function (app) {
    var section = String(app.type || "app").toLowerCase() === "game" ? "games" : "apps";
    return location.origin + "/" + section + "/" + encodeURIComponent(app.slug || app.id) + "/";
  };

  // Live update: jeta khola ache sudhu seta update (home bar bar re-render hoy na)
  P.refresh = function () {
    if (P.state.openId) P.preview.refreshLive();
    else P.home.render();
    if (P.search.isOpen()) P.search.render();
    P.reviews.repaint();
  };

  P.actions = {
    toggleFavorite: function (id) {
      if (!P.account.requireMember(function(){ P.actions.toggleFavorite(id); }, { type: "favorite", id: id })) return;
      var wasSaved = P.store.isFavorite(id);
      P.store.toggleFavorite(id);
      P.live.setCloudSaved(id, !wasSaved).catch(function(){ ui.toast(t("errSave")); });
      ui.toast(wasSaved ? t("toastRemoved") : t("toastSaved"));
      P.refresh();
    },
    enablePush: function () {
      P.live.enablePush().then(function (res) {
        if (res === "granted") ui.toast(t("notifyDone"));
        else if (res === "denied") ui.toast(t("notifyOff"));
        P.refresh();
      }).catch(function () { ui.toast(t("errSave")); });
    },
    dismissPush: function () { P.live.dismissNotify(); P.refresh(); },
    openApp: function (id) {
      if (P.search.isOpen()) { P.search.remember(); P.search.close(); }
      if (P.account && P.account.isOpen()) P.account.renderRoute("/");
      P.preview.open(id);
    },
    closeApp: function () { P.preview.close(); }
  };

  function buzz() { if (navigator.vibrate) navigator.vibrate(6); }

  function applyBranding() {
    var site = P.config.site, root = document.documentElement.style;
    root.setProperty("--brand", site.accent);
    root.setProperty("--brand-2", site.accentEnd);
    document.title = site.name;
    document.getElementById("brand-name").textContent = site.name;
    document.getElementById("brand-logo").innerHTML = P.art.logo(32);
    document.getElementById("splash-logo").innerHTML = P.art.logo(52);
    document.getElementById("splash-name").textContent = site.name;
    document.getElementById("search-input").setAttribute("placeholder", t("searchPlaceholder"));
    var dark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = document.querySelector('meta[name="theme-color"]');
    if (theme) theme.setAttribute("content", dark ? "#121316" : "#ffffff");
  }

  function paintStatus(s) {
    var el = document.getElementById("status");
    if (!el) return;
    var label = s === "live" ? t("statusLive") : s === "offline" ? t("statusOffline") : t("statusConnecting");
    el.className = "status is-" + s;
    el.querySelector("em").textContent = label;
  }

  function buildTabbar() {
    var tabs = [["home", "tabHome"], ["games", "tabGames"], ["search", "tabSearch"], ["saved", "tabSaved"]];
    document.getElementById("tabbar").innerHTML = tabs.map(function (x) {
      var on = P.state.tab === x[0] ? " is-on" : "";
      var action = x[0] === "search" ? "open-search" : "tab";
      return '<button class="tab' + on + '" data-action="' + action + '" data-value="' + x[0] + '" aria-label="' + t(x[1]) + '">' +
        '<span class="tab__pill">' + P.art.tabIcon(x[0]) + '</span><span>' + t(x[1]) + '</span></button>';
    }).join("");
  }

  function setTab(name) {
    P.state.tab = name;
    P.state.category = "All";
    buildTabbar();
    window.scrollTo(0, 0);
    P.home.render();
  }

  // URL: /apps/<slug>/ , /games/<slug>/ , /apps/<slug>/reviews/
  function parseRoute() {
    var m = location.pathname.match(/^\/(apps|games)\/([^/]+)\/?(reviews\/?)?$/i);
    if (!m) return null;
    var slug;
    try { slug = decodeURIComponent(m[2]); } catch (e) { slug = m[2]; }
    var wantGame = m[1].toLowerCase() === "games";
    var kind = m[3] ? "reviews" : "detail";
    for (var i = 0; i < P.apps.length; i++) {
      var app = P.apps[i];
      var isGame = String(app.type || "app").toLowerCase() === "game";
      if ((app.slug || app.id) === slug && isGame === wantGame) return { kind: kind, app: app };
    }
    return null;
  }

  function syncRoute() {
    if (P.account && P.account.renderRoute(location.pathname)) {
      P.reviews.hide();
      return;
    }
    var r = parseRoute();
    if (r && r.kind === "reviews") {
      if (!P.reviews.isOpen()) P.reviews.open(r.app.id, { fromUrl: true });
      return;
    }
    P.reviews.hide();
    if (r) { if (P.state.openId !== r.app.id) P.preview.open(r.app.id, { fromUrl: true }); }
    else if (P.state.openId) P.preview.close({ fromUrl: true });
  }
  P.syncRoute = syncRoute;

  // ---------- Events ----------
  document.addEventListener("click", function (e) {
    var dl = e.target.closest('[data-track="download"]');
    if (dl) P.live.trackDownload(dl.getAttribute("data-id"));

    if (e.target.closest("a")) { e.stopPropagation(); return; }
    if (e.target.id === "share-sheet") { P.share.close(); return; }
    if (e.target.id === "sheet") { ui.closeSheet(); return; }

    var el = e.target.closest("[data-action]"); if (!el) return;
    buzz();
    var action = el.getAttribute("data-action");
    var id = el.getAttribute("data-id");
    var value = el.getAttribute("data-value");

    if (action.indexOf("account-") === 0) { P.account.handle(action); return; }
    if (action.indexOf("rv-") === 0) { P.reviews.handle(action, id, value); return; }

    switch (action) {
      case "tab": setTab(value); break;
      case "open-search": P.search.open(); break;
      case "close-search": P.search.close(); break;
      case "search-category": P.state.searchCategory = value; P.search.render(); break;
      case "search-recent": P.search.useRecent(value); break;
      case "search-recent-clear": P.search.clearRecents(); break;
      case "home-category": P.state.category = value; P.home.render(); break;
      case "open-app": P.actions.openApp(id); break;
      case "close-preview": P.actions.closeApp(); break;
      case "toggle-favorite": P.actions.toggleFavorite(id); break;
      case "open-shot": P.preview.openViewer(id, Number(value)); break;
      case "viewer-close": P.preview.closeViewer(); break;
      case "viewer-prev": P.preview.stepViewer(-1); break;
      case "viewer-next": P.preview.stepViewer(1); break;
      case "notify-enable": P.actions.enablePush(); break;
      case "notify-dismiss": P.actions.dismissPush(); break;
      case "share": P.share.open(P.find(id)); break;
      case "share-copy": P.share.copy(value); break;
      case "close-share": P.share.close(); break;
    }
  });

  document.addEventListener("change", function (e) {
    if (e.target.id === "sort-select") { P.state.sort = e.target.value; P.home.render(); }
    if (e.target.id === "rp-sort") P.reviews.setSort(e.target.value);
  });

  var searchInput = document.getElementById("search-input");
  searchInput.addEventListener("input", function (e) {
    P.state.searchQuery = e.target.value.trim().toLowerCase();
    P.search.render();
  });
  searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { P.search.remember(); searchInput.blur(); }
  });

  document.addEventListener("keydown", function (e) {
    if (P.preview.isViewerOpen()) {
      if (e.key === "ArrowLeft") P.preview.stepViewer(-1);
      else if (e.key === "ArrowRight") P.preview.stepViewer(1);
    }
    if (e.key !== "Escape") return;
    if (ui.isSheetOpen()) ui.closeSheet();
    else if (P.preview.isViewerOpen()) P.preview.closeViewer();
    else if (document.getElementById("share-sheet").classList.contains("is-open")) P.share.close();
    else if (P.reviews.isOpen()) P.reviews.close();
    else if (P.state.openId) P.actions.closeApp();
    else if (P.search.isOpen()) P.search.close();
  });

  // Android back / browser back: age sheet/viewer, tarpor route
  window.addEventListener("popstate", function () {
    if (ui.handlePop()) return;
    syncRoute();
  });

  // Pull to refresh (home e, top e thakle)
  var touchStartY = null;
  function overlayOpen() {
    return P.state.openId || P.search.isOpen() || P.reviews.isOpen() || ui.isSheetOpen() || P.preview.isViewerOpen();
  }
  document.addEventListener("touchstart", function (e) {
    touchStartY = window.scrollY === 0 && !overlayOpen() ? e.touches[0].clientY : null;
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (touchStartY == null) return;
    var dy = e.changedTouches[0].clientY - touchStartY;
    touchStartY = null;
    if (dy > 90) { P.home.render(); ui.toast(t("pullRefresh")); }
  }, { passive: true });

  // ---------- Init ----------
  applyBranding();
  buildTabbar();
  P.home.render();                 // skeleton
  P.live.onStatus(paintStatus);
  P.live.init();

  P.live.onReady(function () { P.state.loaded = true; P.refresh(); });
  setTimeout(function () {
    if (!P.state.loaded) { P.state.loaded = true; P.refresh(); }
  }, 2500);

  syncRoute();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/firebase-messaging-sw.js").catch(function (e) {
      console.warn("sw:", e.message);
    });
  }

  setTimeout(function () { var s = document.getElementById("splash"); if (s) s.classList.add("is-hidden"); }, P.config.site.splashMs);
  setTimeout(function () { var s = document.getElementById("splash"); if (s) s.remove(); }, P.config.site.splashMs + 700);
})();
