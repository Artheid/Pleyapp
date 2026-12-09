/**
 * app.js — entry: routing (home / detail / reviews), 4-tab native nav (Apps / Games / Search / Profile), global actions, back button, pull-to-refresh.
 */
(function () {
  "use strict";
  var P = Pley, ui = P.ui, t = ui.t;
  P.apps = window.PLEY_APPS || [];
  P.allCatalogApps = (window.PLEY_APPS || []).slice();
  P.setRemoteCatalog = function (remote) {
    var base = (window.PLEY_APPS || []).slice(), map = {};
    base.forEach(function (a) { map[a.id] = a; });
    Object.keys(remote || {}).forEach(function (id) {
      var row = remote[id] || {};
      if (row.deleted === true) { delete map[id]; return; }
      map[id] = Object.assign({}, map[id] || {}, row, { id: id });
    });
    var all = Object.keys(map).map(function (id) { return map[id]; });
    P.allCatalogApps = all;
    P.apps = all.filter(function (a) { return a.published !== false; });
    buildTabbar();
    P.refresh();
    if (P.admin && P.admin.refreshIfOpen) P.admin.refreshIfOpen();
  };
  P.applyRemoteSiteSettings = function (cfg) {
    var site = P.config.site;
    ["name", "version", "developer", "logo", "accent", "accentEnd", "email", "supportUrl", "youtubeUrl", "telegramUrl", "tiktokUrl"].forEach(function (k) {
      if (cfg[k] != null && cfg[k] !== "") site[k] = cfg[k];
    });
    if (cfg.name) {
      document.title = cfg.name;
      var n = document.getElementById("brand-name");
      if (n) n.textContent = cfg.name;
      var splashName = document.getElementById("splash-name");
      if (splashName) splashName.textContent = cfg.name;
    }
    if (cfg.logo !== undefined) {
      var logo = document.getElementById("brand-logo");
      var splashLogo = document.getElementById("splash-logo");
      if (logo) logo.innerHTML = P.art.logo(32);
      if (splashLogo) splashLogo.innerHTML = P.art.logo(52);
    }
    if (typeof cfg.accent === "string" && /^#[0-9a-f]{3,8}$/i.test(cfg.accent)) document.documentElement.style.setProperty("--brand", cfg.accent);
    if (typeof cfg.accentEnd === "string" && /^#[0-9a-f]{3,8}$/i.test(cfg.accentEnd)) document.documentElement.style.setProperty("--brand-2", cfg.accentEnd);
  };
  P.state = {
    tab: "apps", homeView: "all", category: "All", sort: "latest", chart: "free", collection: "",
    searchQuery: "", searchCategory: "All", searchSort: "relevance", searchSubmitted: false,
    openId: null, loaded: !!(window.PLEY_APPS && window.PLEY_APPS.length)
  };

  P.find = function (id) {
    for (var i = 0; i < P.apps.length; i++) if (P.apps[i].id === id) return P.apps[i];
    return null;
  };
  P.urlFor = function (app) {
    var section = String(app.type || "app").toLowerCase() === "game" ? "games" : "apps";
    return location.origin + "/" + section + "/" + encodeURIComponent(app.slug || app.id) + "/";
  };

  // Live update: only refresh the visible view without breaking active Search typing
  P.refresh = function () {
    if (P.state.openId) P.preview.refreshLive();
    else if (P.state.tab === "search") P.search.renderResults();
    else if (P.state.tab === "profile" && P.account && P.account.renderTab) P.account.renderTab();
    else P.home.render();
    P.reviews.repaint();
  };

  P.actions = {
    toggleFavorite: function (id) {
      if (!P.account.requireMember(function(){ P.actions.toggleFavorite(id); }, { type: "favorite", id: id })) return;
      var wasSaved = P.store.isFavorite(id);
      P.store.toggleFavorite(id);
      P.refresh();
      P.live.setCloudSaved(id, !wasSaved).then(function () {
        ui.toast(wasSaved ? t("toastRemoved") : t("toastSaved"));
      }).catch(function () {
        P.store.toggleFavorite(id);
        P.refresh();
        ui.toast(t("errSave"));
      });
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
      if (P.state.tab === "search") P.search.remember();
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
    document.getElementById("brand-name").textContent = site.name;
    document.getElementById("brand-logo").innerHTML = P.art.logo(32);
    document.getElementById("splash-logo").innerHTML = P.art.logo(52);
    document.getElementById("splash-name").textContent = site.name;
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && canonical.getAttribute("href") === "/") canonical.href = location.origin + "/";
  }

  var rtdbState = "connecting";
  var statusHideTimer = null;
  var holdTimer = null;
  var openedByHoldAt = 0;

  function isSlowConnection() {
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    if (conn.saveData) return true;
    var eff = String(conn.effectiveType || "").toLowerCase();
    if (eff === "slow-2g" || eff === "2g" || eff === "3g") return true;
    if (typeof conn.rtt === "number" && conn.rtt >= 600) return true;
    if (typeof conn.downlink === "number" && conn.downlink > 0 && conn.downlink < 0.8) return true;
    return false;
  }

  function getNetInfo() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        key: "offline",
        cls: "is-offline",
        label: "Offline",
        detail: "No internet connection. Showing cached catalog."
      };
    }
    if (isSlowConnection() || rtdbState === "slow" || rtdbState === "offline") {
      return {
        key: "slow",
        cls: "is-slow",
        label: "Weak connection",
        detail: isSlowConnection()
          ? "Slow network speed detected. Loading may take longer."
          : "Connected to internet, syncing with live server..."
      };
    }
    return {
      key: "online",
      cls: "is-online",
      label: "Online",
      detail: "Connected with stable speed and live catalog sync."
    };
  }

  function renderStatusPopover(info) {
    var pop = document.getElementById("status-pop");
    if (!pop) return;
    var rows = [
      ["online", "Green", "Online — Fast & synced"],
      ["slow", "Yellow", "Weak net — Slow or reconnecting"],
      ["offline", "Gray", "Offline — No internet"]
    ].map(function (item) {
      var active = info.key === item[0] ? " is-active" : "";
      return '<div class="status-pop__row' + active + '">' +
        '<span class="status-legend-dot is-' + item[0] + '" aria-hidden="true"></span>' +
        '<span><b>' + ui.esc(item[1]) + ':</b> ' + ui.esc(item[2].split(" — ")[1]) + '</span>' +
      '</div>';
    }).join("");
    pop.innerHTML =
      '<div class="status-pop__now">' +
        '<strong>' + ui.esc(info.label) + '</strong>' +
        '<span>' + ui.esc(info.detail) + '</span>' +
      '</div>' +
      '<div class="status-pop__legend">' + rows + '</div>';
  }

  function showStatusPopover() {
    clearTimeout(statusHideTimer);
    var btn = document.getElementById("status");
    var pop = document.getElementById("status-pop");
    if (!btn || !pop) return;
    renderStatusPopover(getNetInfo());
    pop.hidden = false;
    pop.setAttribute("aria-hidden", "false");
    btn.classList.add("is-open");
    btn.setAttribute("aria-expanded", "true");
  }

  function hideStatusPopover(delayMs) {
    clearTimeout(statusHideTimer);
    statusHideTimer = setTimeout(function () {
      var btn = document.getElementById("status");
      var pop = document.getElementById("status-pop");
      if (!btn || !pop) return;
      pop.hidden = true;
      pop.setAttribute("aria-hidden", "true");
      btn.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }, delayMs || 0);
  }

  function paintStatus() {
    var btn = document.getElementById("status");
    if (!btn) return;
    var info = getNetInfo();
    btn.classList.remove("is-online", "is-slow", "is-offline");
    btn.classList.add(info.cls);
    btn.setAttribute("aria-label", "Connection status: " + info.label);
    var pop = document.getElementById("status-pop");
    if (pop && !pop.hidden) renderStatusPopover(info);
  }

  function bindStatusInteractions() {
    var wrap = document.getElementById("status-wrap");
    var btn = document.getElementById("status");
    if (!wrap || !btn) return;

    wrap.addEventListener("mouseenter", showStatusPopover);
    wrap.addEventListener("mouseleave", function () { hideStatusPopover(140); });
    wrap.addEventListener("focusin", showStatusPopover);
    wrap.addEventListener("focusout", function (e) {
      if (!wrap.contains(e.relatedTarget)) hideStatusPopover(80);
    });

    btn.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") return;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        openedByHoldAt = Date.now();
        showStatusPopover();
      }, 200);
    });
    btn.addEventListener("pointerup", function () { clearTimeout(holdTimer); });
    btn.addEventListener("pointercancel", function () { clearTimeout(holdTimer); });

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (Date.now() - openedByHoldAt < 450) return;
      var pop = document.getElementById("status-pop");
      if (pop && pop.hidden) showStatusPopover();
      else hideStatusPopover(0);
    });

    document.addEventListener("click", function (e) {
      var pop = document.getElementById("status-pop");
      if (pop && !pop.hidden && !wrap.contains(e.target)) hideStatusPopover(0);
    });
  }

  window.addEventListener("online", paintStatus);
  window.addEventListener("offline", paintStatus);
  if (navigator.connection && typeof navigator.connection.addEventListener === "function") {
    navigator.connection.addEventListener("change", paintStatus);
  }

  function buildTabbar() {
    var tabs = [
      ["apps", "tabApps"],
      ["games", "tabGames"],
      ["search", "tabSearch"],
      ["profile", "tabProfile"]
    ];
    var bar = document.getElementById("tabbar");
    if (!bar) return;
    var hasUpdates = P.store && P.store.getUpdates ? P.store.getUpdates(P.apps).length > 0 : false;
    bar.innerHTML = tabs.map(function (x) {
      var on = P.state.tab === x[0] ? " is-on" : "";
      var pillInner = x[0] === "profile" && P.account && P.account.navAvatarHtml
        ? P.account.navAvatarHtml()
        : P.art.tabIcon(x[0]);
      var dot = x[0] === "profile" && hasUpdates ? '<span class="tab__dot" aria-label="Updates available"></span>' : '';
      return '<button class="tab' + on + '" data-action="tab" data-value="' + x[0] + '" aria-label="' + t(x[1]) + '">' +
        '<span class="tab__pill">' + pillInner + dot + '</span><span>' + t(x[1]) + '</span></button>';
    }).join("");
  }
  P.buildTabbar = buildTabbar;

  function renderActiveTab() {
    if (P.state.tab === "search") {
      if (P.home && P.home.stopCarousel) P.home.stopCarousel();
      P.search.open();
    } else if (P.state.tab === "profile") {
      if (P.home && P.home.stopCarousel) P.home.stopCarousel();
      if (P.account && P.account.renderTab) P.account.renderTab();
    } else {
      P.home.render();
    }
  }

  function setTab(name) {
    if (!name) return;
    if (P.admin && P.admin.isOpen()) P.admin.close();
    if (P.account && P.account.isOpen()) {
      history.replaceState({ pleyHome: true }, "", "/");
      P.account.renderRoute("/");
    }
    P.state.tab = name;
    if (name === "apps" || name === "games") {
      P.state.homeView = "all";
      P.state.category = "All";
      P.state.collection = "";
    }
    buildTabbar();
    window.scrollTo(0, 0);
    renderActiveTab();
  }
  P.setTab = setTab;

  // URL: /apps/<slug>/ , /games/<slug>/ , /apps/<slug>/reviews/ , /dash/admin/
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
    if (P.admin && P.admin.renderRoute(location.pathname)) {
      if (P.account && P.account.isOpen()) P.account.renderRoute("/");
      P.reviews.hide();
      if (P.state.openId) P.preview.close({ fromUrl: true });
      return;
    }
    if (P.account && P.account.renderRoute(location.pathname)) {
      P.reviews.hide();
      if (P.state.openId) P.preview.close({ fromUrl: true });
      return;
    }
    var r = parseRoute();
    if (r && r.kind === "reviews") {
      if (!P.reviews.isOpen()) P.reviews.open(r.app.id, { fromUrl: true });
      return;
    }
    P.reviews.hide();
    if (r) {
      if (P.state.openId !== r.app.id) P.preview.open(r.app.id, { fromUrl: true });
      else ui.lockScroll(true);
    } else {
      if (P.state.openId) P.preview.close({ fromUrl: true });
      if (/^\/(apps|games)\//i.test(location.pathname) && P.state.loaded) {
        history.replaceState({ pleyHome: true }, "", "/");
      }
      var mainEl = document.getElementById("main");
      if (mainEl && !mainEl.querySelector(".home-views, .search-tab, .profile-tab")) {
        renderActiveTab();
      }
    }
  }
  P.syncRoute = syncRoute;

  // ---------- Events ----------
  document.addEventListener("click", function (e) {
    var dl = e.target.closest('[data-track="download"]');
    if (dl) {
      var dlId = dl.getAttribute("data-id");
      P.live.trackDownload(dlId);
      if (dl.hasAttribute("download")) {
        var dlApp = P.find(dlId);
        if (dlApp && ui.openDownloadHelper) {
          setTimeout(function () { ui.openDownloadHelper(dlApp); }, 80);
        }
      }
    }

    var anchor = e.target.closest("a");
    if (anchor) {
      var anchorAction = anchor.getAttribute("data-action");
      if (anchorAction === "go-home") {
        e.preventDefault();
        setTab("apps");
        return;
      }
      if (anchorAction && anchorAction.indexOf("account-") === 0) {
        e.preventDefault();
        P.account.handle(anchorAction);
        return;
      }
      return;
    }
    if (e.target.id === "share-sheet") { P.share.close(); return; }
    if (e.target.id === "sheet") { ui.closeSheet(); return; }

    var el = e.target.closest("[data-action]"); if (!el) return;
    buzz();
    var action = el.getAttribute("data-action");
    var id = el.getAttribute("data-id");
    var value = el.getAttribute("data-value");

    if (action.indexOf("account-") === 0) { P.account.handle(action); return; }
    if (action.indexOf("rv-") === 0) { P.reviews.handle(action, id, value); return; }
    if (action.indexOf("admin-") === 0 && P.admin) { P.admin.handle(action, id, value); return; }

    switch (action) {
      case "tab": setTab(value); break;
      case "go-home": setTab("apps"); break;
      case "open-search": setTab("search"); break;
      case "close-search": setTab("apps"); break;
      case "clear-search": P.search.clearQuery(); break;
      case "reset-search-filters": P.search.resetAll(); break;
      case "search-back": P.search.backToHome(); break;
      case "search-pick": P.search.submit(value); break;
      case "search-fill": P.search.fillSuggestion(value); break;
      case "search-category":
        P.state.searchCategory = value;
        P.state.searchSubmitted = (value !== "All") || !!P.state.searchQuery;
        P.search.render();
        break;
      case "search-recent": P.search.useRecent(value); break;
      case "search-recent-remove": P.search.removeRecent(value); break;
      case "search-recent-clear": P.search.clearRecents(); break;
      case "home-view":
        P.state.homeView = value === "charts" ? "charts" : "all";
        P.state.category = "All";
        P.state.collection = "";
        P.home.render();
        window.scrollTo(0, 0);
        break;
      case "home-category": P.state.category = value; P.home.render(); break;
      case "home-chart": P.state.chart = value; P.home.render(); break;
      case "home-collection": P.state.collection = (P.state.collection === value ? "" : value); P.home.render(); break;
      case "copy-hash":
        P.share.copyText(value).then(function () { ui.toast("SHA-256 copied"); });
        break;
      case "dl-helper-close": ui.closeSheet(); break;
      case "mark-updates-seen":
        if (P.store.markAllUpdatesSeen) P.store.markAllUpdatesSeen(P.apps);
        buildTabbar();
        P.refresh();
        ui.toast("All updates marked as seen");
        break;
      case "pwa-install": if (P.pwa) P.pwa.triggerInstall(); break;
      case "pwa-dismiss": if (P.pwa) P.pwa.dismiss(); break;
      case "pwa-apply-update": if (P.pwa) P.pwa.applyUpdate(); break;
      case "pwa-dismiss-update": if (P.pwa) P.pwa.dismissUpdate(); break;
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
      case "share-qr": P.share.open(P.find(id)); break;
      case "share-native": if (P.share.native) P.share.native(); break;
      case "share-copy": P.share.copy(value); break;
      case "close-share": P.share.close(); break;
    }
  });

  document.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "search-form") {
      e.preventDefault();
      P.search.submit();
    }
  });

  document.addEventListener("change", function (e) {
    if (e.target.id === "sort-select") { P.state.sort = e.target.value; P.home.render(); }
    if (e.target.id === "search-sort") { P.state.searchSort = e.target.value; P.search.renderResults(); }
    if (e.target.id === "rp-sort") P.reviews.setSort(e.target.value);
  });

  document.addEventListener("input", function (e) {
    if (e.target.id !== "search-input") return;
    P.search.onInput(e.target.value);
  });
  document.addEventListener("keydown", function (e) {
    if (e.target && e.target.id === "search-input" && e.key === "Enter") {
      e.preventDefault();
      P.search.submit();
      return;
    }
    if (P.preview.isViewerOpen()) {
      if (e.key === "ArrowLeft") P.preview.stepViewer(-1);
      else if (e.key === "ArrowRight") P.preview.stepViewer(1);
    }
    if (e.key !== "Escape") return;
    var statusPop = document.getElementById("status-pop");
    if (statusPop && !statusPop.hidden) { hideStatusPopover(0); return; }
    if (ui.isSheetOpen()) ui.closeSheet();
    else if (P.preview.isViewerOpen()) P.preview.closeViewer();
    else if (document.getElementById("share-sheet").classList.contains("is-open")) P.share.close();
    else if (P.reviews.isOpen()) P.reviews.close();
    else if (P.state.openId) P.actions.closeApp();
    else if (P.state.tab === "search") setTab("apps");
  });

  // Android back / browser back: close overlays first, then sync routes
  window.addEventListener("popstate", function () {
    if (ui.handlePop()) return;
    syncRoute();
  });

  // Block pinch-zoom, double-tap zoom, and Ctrl+wheel browser zoom
  ["gesturestart", "gesturechange", "gestureend"].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false });
  });
  document.addEventListener("touchmove", function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener("wheel", function (e) {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });
  document.addEventListener("dblclick", function (e) { e.preventDefault(); }, { passive: false });

  // Pull to refresh on Apps/Games tab
  var touchStartY = null;
  function overlayOpen() {
    return P.state.openId || P.reviews.isOpen() || ui.isSheetOpen() || P.preview.isViewerOpen() || (P.account && P.account.isOpen()) || (P.admin && P.admin.isOpen());
  }
  document.addEventListener("touchstart", function (e) {
    touchStartY = window.scrollY === 0 && !overlayOpen() && e.touches.length === 1 ? e.touches[0].clientY : null;
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (touchStartY == null) return;
    var dy = e.changedTouches[0].clientY - touchStartY;
    touchStartY = null;
    if (dy > 90) { renderActiveTab(); ui.toast(t("pullRefresh")); }
  }, { passive: true });

  // ---------- Init ----------
  applyBranding();
  buildTabbar();
  bindStatusInteractions();
  paintStatus();
  syncRoute();
  if (!P.state.openId && !P.reviews.isOpen() && !(P.account && P.account.isOpen()) && !(P.admin && P.admin.isOpen())) {
    if (!document.getElementById("main").children.length || P.state.loaded) {
      P.home.render();
    }
  }
  P.live.init();
  P.live.onStatus(function (s) {
    rtdbState = s;
    paintStatus();
  });

  P.live.onReady(function () { P.state.loaded = true; P.refresh(); });
  setTimeout(function () {
    if (!P.state.loaded) { P.state.loaded = true; P.refresh(); }
  }, 1500);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/firebase-messaging-sw.js").then(function (reg) {
      if (reg.waiting && P.pwa && P.pwa.setWaitingWorker) {
        P.pwa.setWaitingWorker(reg.waiting);
      }
      reg.addEventListener("updatefound", function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", function () {
          if (nw.state === "installed" && navigator.serviceWorker.controller && P.pwa && P.pwa.setWaitingWorker) {
            P.pwa.setWaitingWorker(nw);
          }
        });
      });
    }).catch(function (e) {
      console.warn("sw:", e.message);
    });
  }

  setTimeout(function () { var s = document.getElementById("splash"); if (s) s.classList.add("is-hidden"); }, P.config.site.splashMs);
  setTimeout(function () { var s = document.getElementById("splash"); if (s) s.remove(); }, P.config.site.splashMs + 700);
})();
