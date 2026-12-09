/**
 * admin.js — PleyApp Studio Admin Console (/dash/admin/).
 * Workspace shell with Overview KPIs & 7-day chart, searchable Catalog table & full App/Game editor,
 * Multi-notice & Sponsor manager with live preview, Review & Report moderation, and Store Branding/Social settings.
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, esc = ui.esc;
  var ADMIN_PATH = "/dash/admin/";
  var IDLE_LIMIT_MS = 30 * 60 * 1000;

  var activeTab = "overview";
  var editingId = null;          // null = Catalog table, "__new__"/"__new_game__" or appId = Editor
  var catFilter = "all";         // all | app | game | published | draft
  var catSearch = "";
  var confirmDeleteAppId = null;

  var editingNoticeId = "main";
  var editingSponsorId = "promo";

  var reviewAppId = null;
  var reviewFilter = "all";      // all | reported | unreplied
  var confirmDeleteRevId = null;
  var stopAdminReviews = null;
  var adminReviews = [];
  var adminReports = {};

  var verifiedAdminSession = false;
  var idleTimer = null;
  var renderSeq = 0;
  var prevTitle = "";
  var prevRobots = "";

  function normalizePath(path) {
    path = String(path || "/").split("?")[0].split("#")[0];
    if (path !== "/" && path.charAt(path.length - 1) !== "/") path += "/";
    return path;
  }

  function isRoute(path) {
    return /^\/dash\/admin\/?$/i.test(normalizePath(path));
  }

  function pageEl() {
    return document.getElementById("admin-page");
  }

  function isOpen() {
    var el = pageEl();
    return !!(el && el.classList.contains("is-open"));
  }

  function catalogList() {
    return (P.allCatalogApps && P.allCatalogApps.length ? P.allCatalogApps : P.apps) || [];
  }

  function findAnyApp(id) {
    var list = catalogList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function cleanupListeners() {
    if (stopAdminReviews) {
      stopAdminReviews();
      stopAdminReviews = null;
    }
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function setNoIndex(enable) {
    var meta = document.querySelector('meta[name="robots"]');
    if (!meta) return;
    if (enable) {
      if (!prevRobots) prevRobots = meta.getAttribute("content") || "index, follow";
      meta.setAttribute("content", "noindex, nofollow, noarchive, nosnippet");
    } else if (prevRobots) {
      meta.setAttribute("content", prevRobots);
      prevRobots = "";
    }
  }

  function resetIdleTimer() {
    if (idleTimer) clearTimeout(idleTimer);
    if (!verifiedAdminSession || !isOpen()) return;
    idleTimer = setTimeout(function () {
      verifiedAdminSession = false;
      cleanupListeners();
      if (isRoute(location.pathname)) {
        renderRoute(location.pathname);
        if (ui && ui.toast) ui.toast("Studio session locked due to inactivity");
      }
    }, IDLE_LIMIT_MS);
  }

  function hide() {
    verifiedAdminSession = false;
    cleanupListeners();
    var el = pageEl();
    if (el) {
      el.classList.remove("is-open");
      el.innerHTML = "";
    }
    document.body.classList.remove("admin-open");
    setNoIndex(false);
    if (prevTitle) {
      document.title = prevTitle;
      prevTitle = "";
    }
  }

  function close() {
    hide();
    if (isRoute(location.pathname)) {
      history.replaceState({ pleyHome: true }, "", "/");
    }
    if (P.syncRoute) P.syncRoute();
  }

  function open() {
    if (!isRoute(location.pathname)) {
      history.pushState({ pleyAdmin: true }, "", ADMIN_PATH);
    }
    renderRoute(ADMIN_PATH);
  }

  function setGateHtml(title, innerHtml) {
    var el = pageEl();
    if (!el) return;
    if (!prevTitle) prevTitle = document.title;
    document.title = title + " - " + ((P.config && P.config.site && P.config.site.name) || "PleyApp");
    setNoIndex(true);
    el.innerHTML = '<div class="ad-gate-wrap">' + innerHtml + '</div>';
    document.body.classList.add("admin-open");
    el.classList.add("is-open");
  }

  function setLoginError(msg) {
    var el = document.getElementById("ad-login-err");
    if (el) el.textContent = msg || "";
  }

  function renderLoginGate(statusMsg, deniedMode) {
    verifiedAdminSession = false;
    cleanupListeners();
    var u = P.live.currentUser();
    var memberSignedIn = !!(u && !u.isAnonymous);
    var emailNote = memberSignedIn && u.email
      ? '<p class="ad-signed-note">Signed in as <b>' + esc(u.email) + '</b></p>'
      : '';

    var card;
    if (deniedMode && memberSignedIn) {
      card =
        '<div class="ad-gate">' +
          '<div class="ad-gate__icon is-denied">' + P.art.uiIcon("shield") + '</div>' +
          '<h2>Access Denied</h2>' +
          '<p class="ac-muted">' + esc(statusMsg) + '</p>' +
          emailNote +
          '<div class="ad-gate__btns">' +
            '<button type="button" class="btn-block" data-action="admin-switch-account">Sign out &amp; switch account</button>' +
            '<button type="button" class="btn-block is-alt" data-action="admin-close">Return to Store</button>' +
          '</div>' +
        '</div>';
    } else {
      card =
        '<div class="ad-gate">' +
          '<div class="ad-gate__icon">' + P.art.uiIcon("shield") + '</div>' +
          '<h2>PleyApp Studio Console</h2>' +
          '<p class="ac-muted">' + esc(statusMsg || "Sign in with an authorized studio administrator account to manage apps, moderation, and settings.") + '</p>' +
          '<button type="button" class="ac-google" id="ad-google-btn" data-action="admin-google">' +
            '<span class="ac-google__g">G</span>Continue with Google' +
          '</button>' +
          '<div class="ac-divider"><span>or sign in with studio email</span></div>' +
          '<form class="ad-login-form" id="ad-login-form" novalidate>' +
            '<label>Administrator email' +
              '<input id="ad-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="artheidstudio@gmail.com">' +
            '</label>' +
            '<label>Password' +
              '<div class="ad-pass-wrap">' +
                '<input id="ad-password" name="password" type="password" required minlength="6" autocomplete="current-password" placeholder="Enter your password">' +
                '<button type="button" class="ad-eye-btn" id="ad-toggle-pass" data-action="admin-toggle-pass">Show</button>' +
              '</div>' +
            '</label>' +
            '<p class="ac-error" id="ad-login-err" role="alert" aria-live="polite"></p>' +
            '<button type="submit" class="btn-block" id="ad-login-submit">Unlock Studio Console</button>' +
          '</form>' +
          '<div class="ad-sec-footnote">' +
            '<span>Server-enforced RBAC &amp; Firebase Auth protection</span>' +
            '<button type="button" class="ad-back-link" data-action="admin-close">Return to Store</button>' +
          '</div>' +
        '</div>';
    }

    setGateHtml("Studio Admin", card);
    bindLoginForm();
  }

  function bindLoginForm() {
    var form = document.getElementById("ad-login-form");
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var emailEl = document.getElementById("ad-email");
      var passEl = document.getElementById("ad-password");
      var btn = document.getElementById("ad-login-submit");
      var email = emailEl ? emailEl.value.trim() : "";
      var pass = passEl ? passEl.value : "";

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setLoginError("Enter a valid administrator email address.");
        return;
      }
      if (!pass || pass.length < 6) {
        setLoginError("Password must be at least 6 characters.");
        return;
      }

      setLoginError("");
      if (btn) { btn.disabled = true; btn.textContent = "Verifying…"; }
      P.live.signInEmail(email, pass).then(function () {
        renderRoute(ADMIN_PATH);
      }).catch(function (err) {
        var code = err && err.code;
        var message = code === "auth/invalid-email" ? "Enter a valid email address." :
          code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential" ? "Email or password is incorrect." :
          code === "auth/too-many-requests" ? "Too many failed attempts. Try again later." :
          (err && err.message) || "Sign in failed. Please try again.";
        setLoginError(message);
        if (btn) { btn.disabled = false; btn.textContent = "Unlock Studio Console"; }
      });
    });
  }

  var NAV_ITEMS = [
    ["overview", "Overview"],
    ["catalog", "Catalog"],
    ["notices", "Notices & Ads"],
    ["reviews", "Moderation"],
    ["branding", "Settings"]
  ];

  function tabTitle(tab) {
    for (var i = 0; i < NAV_ITEMS.length; i++) if (NAV_ITEMS[i][0] === tab) return NAV_ITEMS[i][1];
    return "Overview";
  }

  function reportedCount() {
    var n = 0;
    Object.keys(adminReports || {}).forEach(function (rid) {
      if (adminReports[rid] && Object.keys(adminReports[rid]).length) n++;
    });
    return n;
  }

  function navBadge(tab) {
    if (tab === "catalog") return String(catalogList().length);
    if (tab === "reviews") {
      var rep = reportedCount();
      return rep ? String(rep) + "!" : (adminReviews.length ? String(adminReviews.length) : "");
    }
    if (tab === "notices") {
      var activeN = Object.keys(P.notices || {}).filter(function (k) { return P.notices[k] && P.notices[k].enabled !== false; }).length;
      var activeS = Object.keys(P.sponsors || {}).filter(function (k) { return P.sponsors[k] && P.sponsors[k].enabled !== false; }).length;
      return String(activeN + activeS);
    }
    return "";
  }

  function renderWorkspace(bodyHtml, topActionHtml) {
    var el = pageEl();
    if (!el) return;
    if (!prevTitle) prevTitle = document.title;
    var siteName = (P.config && P.config.site && P.config.site.name) || "PleyApp";
    document.title = tabTitle(activeTab) + " · Studio Admin - " + siteName;
    setNoIndex(true);

    var u = P.live.currentUser();
    var userEmail = (u && u.email) ? u.email : "Studio Admin";
    var crumbTail = activeTab === "catalog" && editingId
      ? (editingId === "__new__" ? "New App" : editingId === "__new_game__" ? "New Game" : ((findAnyApp(editingId) && findAnyApp(editingId).name) || editingId))
      : tabTitle(activeTab);

    var sideNav = NAV_ITEMS.map(function (item) {
      var badge = navBadge(item[0]);
      return '<button type="button" class="ad-nav-item' + (activeTab === item[0] ? " is-on" : "") + '" data-action="admin-tab" data-value="' + item[0] + '">' +
        '<span>' + esc(item[1]) + '</span>' +
        (badge ? '<span class="ad-nav-item__num">' + esc(badge) + '</span>' : '') +
      '</button>';
    }).join("");

    var mobileNav = NAV_ITEMS.map(function (item) {
      return '<button type="button" class="ad-mnav__btn' + (activeTab === item[0] ? " is-on" : "") + '" data-action="admin-tab" data-value="' + item[0] + '">' +
        esc(item[1]) + '</button>';
    }).join("");

    el.innerHTML =
      '<div class="ad-shell">' +
        '<aside class="ad-side" aria-label="Studio navigation">' +
          '<div class="ad-side__brand">' +
            P.art.logo(30) +
            '<div><b>' + esc(siteName) + ' Studio</b><small>Admin Console</small></div>' +
          '</div>' +
          '<nav class="ad-side__nav">' + sideNav + '</nav>' +
          '<div class="ad-side__foot">' +
            '<div class="ad-side__user" title="' + esc(userEmail) + '">' + esc(userEmail) + '</div>' +
            '<button type="button" class="ad-btn-ghost" data-action="admin-close">Back to Store</button>' +
            '<button type="button" class="ad-btn-ghost" data-action="admin-lock">Lock Session</button>' +
          '</div>' +
        '</aside>' +
        '<div class="ad-main">' +
          '<header class="ad-top">' +
            '<div class="ad-top__left">' +
              '<button type="button" class="icon-btn" data-action="admin-close" aria-label="Back to store">' + P.art.uiIcon("back") + '</button>' +
              '<div class="ad-crumb"><span>Studio Admin</span><span aria-hidden="true">/</span><strong>' + esc(crumbTail) + '</strong></div>' +
            '</div>' +
            '<div class="ad-top__actions">' +
              (topActionHtml || '') +
              '<button type="button" class="ad-btn-ghost" data-action="admin-lock">Lock</button>' +
            '</div>' +
          '</header>' +
          '<nav class="ad-mnav" aria-label="Admin sections">' + mobileNav + '</nav>' +
          '<div class="ad-body">' + bodyHtml + '</div>' +
        '</div>' +
      '</div>';

    document.body.classList.add("admin-open");
    el.classList.add("is-open");
  }

  // ---------- 1. Overview ----------
  function overviewHtml() {
    var list = catalogList();
    var publishedCount = 0, draftCount = 0, appsCount = 0, gamesCount = 0;
    var totalDl = 0, totalViews = 0, totalSaves = 0, totalRatings = 0, weightedSum = 0;

    list.forEach(function (a) {
      if (a.published === false) draftCount++; else publishedCount++;
      if (String(a.type || "app").toLowerCase() === "game") gamesCount++; else appsCount++;
      var s = ui.liveStat(a.id);
      totalDl += s.downloads;
      totalViews += s.views;
      totalSaves += s.saves;
      if (s.rating != null && s.ratingCount > 0) {
        totalRatings += s.ratingCount;
        weightedSum += s.rating * s.ratingCount;
      }
    });

    var avgRating = totalRatings ? (weightedSum / totalRatings).toFixed(2) : "—";
    var conv = totalViews ? Math.round((totalDl / totalViews) * 100) : 0;
    var days = P.live.dailySummary ? P.live.dailySummary(7) : [];
    var weekDl = days.reduce(function (acc, d) { return acc + d.downloads; }, 0);
    var weekViews = days.reduce(function (acc, d) { return acc + d.views; }, 0);
    var maxDay = Math.max(1, Math.max.apply(null, days.map(function (d) { return Math.max(d.views, d.downloads); }).concat([1])));

    var kpis =
      '<div class="ad-kpis">' +
        '<div class="ad-kpi"><span class="ad-kpi__label">Catalog Items</span><strong class="ad-kpi__val">' + list.length + '</strong><span class="ad-kpi__meta">' + appsCount + ' apps · ' + gamesCount + ' games · ' + draftCount + ' drafts</span></div>' +
        '<div class="ad-kpi"><span class="ad-kpi__label">Total Downloads</span><strong class="ad-kpi__val">' + esc(ui.compact(totalDl)) + '</strong><span class="ad-kpi__meta">+' + esc(ui.compact(weekDl)) + ' in last 7 days</span></div>' +
        '<div class="ad-kpi"><span class="ad-kpi__label">Total Detail Views</span><strong class="ad-kpi__val">' + esc(ui.compact(totalViews)) + '</strong><span class="ad-kpi__meta">+' + esc(ui.compact(weekViews)) + ' (7d) · ' + conv + '% dl rate</span></div>' +
        '<div class="ad-kpi"><span class="ad-kpi__label">Store Rating &amp; Saves</span><strong class="ad-kpi__val">' + esc(String(avgRating)) + ' ★</strong><span class="ad-kpi__meta">' + esc(ui.compact(totalRatings)) + ' ratings · ' + esc(ui.compact(totalSaves)) + ' saves</span></div>' +
      '</div>';

    var chartCols = days.map(function (d) {
      var vH = Math.max(3, Math.round((d.views / maxDay) * 96));
      var dlH = Math.max(3, Math.round((d.downloads / maxDay) * 96));
      return '<div class="ad-chart__col" title="' + esc(d.day + ": " + d.views + " views, " + d.downloads + " downloads") + '">' +
        '<div class="ad-chart__nums">' + esc(ui.compact(d.downloads)) + '</div>' +
        '<div class="ad-chart__bars">' +
          '<span class="ad-chart__bar" style="height:' + vH + 'px"></span>' +
          '<span class="ad-chart__bar ad-chart__bar--dl" style="height:' + dlH + 'px"></span>' +
        '</div>' +
        '<span class="ad-chart__day">' + esc(d.label) + '</span>' +
      '</div>';
    }).join("");

    var chartPanel =
      '<div class="ad-panel">' +
        '<div class="ad-panel__head">' +
          '<div><h3>7-Day Traffic &amp; Downloads</h3><span class="ad-panel__sub">Live counters synced from Firebase Realtime Database</span></div>' +
          '<div class="ad-chart__legend"><span><i class="ad-chart__swatch"></i>Views</span><span><i class="ad-chart__swatch ad-chart__swatch--dl"></i>Downloads</span></div>' +
        '</div>' +
        '<div class="ad-chart">' + chartCols + '</div>' +
      '</div>';

    var sorted = list.slice().sort(function (a, b) {
      return ui.liveStat(b.id).downloads - ui.liveStat(a.id).downloads;
    });
    var rows = sorted.map(function (a) {
      var s = ui.liveStat(a.id);
      var live = a.published !== false;
      return '<tr>' +
        '<td><div class="ad-app-cell">' + P.art.appIcon(a, 34) + '<div><b>' + esc(a.name) + '</b><small>' + esc(a.category || "App") + ' · ' + esc(a.version || "—") + '</small></div></div></td>' +
        '<td>' + esc(String(a.type || "app") === "game" ? "Game" : "App") + '</td>' +
        '<td class="is-num">' + esc(ui.compact(s.downloads)) + '</td>' +
        '<td class="is-num">' + esc(ui.compact(s.views)) + '</td>' +
        '<td class="is-num">' + esc(s.rating == null ? "—" : s.rating.toFixed(1) + " ★") + '</td>' +
        '<td><span class="ad-state-text ' + (live ? "is-live" : "is-draft") + '">' + (live ? "Published" : "Draft") + '</span></td>' +
        '<td class="is-num"><button type="button" class="ad-btn-ghost" data-action="admin-edit-from-overview" data-id="' + esc(a.id) + '">Edit</button></td>' +
      '</tr>';
    }).join("");

    var perfTable =
      '<div class="ad-panel">' +
        '<div class="ad-panel__head"><h3>Catalog Performance</h3><button type="button" class="btn-sm" data-action="admin-new-app">+ New App</button></div>' +
        (rows
          ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Application</th><th>Type</th><th class="is-num">Downloads</th><th class="is-num">Views</th><th class="is-num">Rating</th><th>Status</th><th class="is-num">Action</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : '<p class="ac-muted">No apps published yet. Click "+ New App" to add your first release.</p>') +
      '</div>';

    return kpis + chartPanel + perfTable;
  }

  // ---------- 2. Catalog Manager & Full App/Game Editor ----------
  function filteredCatalog() {
    var q = catSearch.trim().toLowerCase();
    return catalogList().filter(function (a) {
      var isG = String(a.type || "app").toLowerCase() === "game";
      var isPub = a.published !== false;
      if (catFilter === "app" && isG) return false;
      if (catFilter === "game" && !isG) return false;
      if (catFilter === "published" && !isPub) return false;
      if (catFilter === "draft" && isPub) return false;
      if (q) {
        var hay = [a.id, a.name, a.category, a.developer, (a.tags || []).join(" ")].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function catalogTableHtml() {
    var items = filteredCatalog();
    var filters = [
      ["all", "All"],
      ["app", "Apps"],
      ["game", "Games"],
      ["published", "Published"],
      ["draft", "Drafts"]
    ];
    var filterBtns = '<div class="ad-seg">' + filters.map(function (f) {
      return '<button type="button" class="ad-seg__btn' + (catFilter === f[0] ? " is-on" : "") + '" data-action="admin-cat-filter" data-value="' + f[0] + '">' + esc(f[1]) + '</button>';
    }).join("") + '</div>';

    var rows = items.map(function (a) {
      var s = ui.liveStat(a.id);
      var live = a.published !== false;
      return '<tr>' +
        '<td><div class="ad-app-cell">' + P.art.appIcon(a, 36) + '<div><b>' + esc(a.name) + '</b><small class="ad-mono">' + esc(a.id) + '</small></div></div></td>' +
        '<td>' + esc(String(a.type || "app") === "game" ? "Game" : "App") + ' · ' + esc(a.category || "Tools") + '</td>' +
        '<td class="ad-mono">' + esc(a.version || "—") + '</td>' +
        '<td class="is-num">' + esc(ui.compact(s.downloads)) + '</td>' +
        '<td class="is-num">' + esc(s.rating == null ? "—" : s.rating.toFixed(1) + " ★") + '</td>' +
        '<td><span class="ad-state-text ' + (live ? "is-live" : "is-draft") + '">' + (live ? "Published" : "Draft") + '</span></td>' +
        '<td class="is-num"><div class="ad-btn-row" style="justify-content:flex-end">' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-toggle-publish" data-id="' + esc(a.id) + '">' + (live ? "Unpublish" : "Publish") + '</button>' +
          '<button type="button" class="btn-sm" data-action="admin-pick-app" data-id="' + esc(a.id) + '">Edit</button>' +
        '</div></td>' +
      '</tr>';
    }).join("");

    return '<div class="ad-panel">' +
      '<div class="ad-toolbar">' +
        '<input type="search" class="ad-search" id="ad-cat-search" placeholder="Filter by app name, ID, category..." value="' + esc(catSearch) + '">' +
        filterBtns +
      '</div>' +
      (rows
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Application</th><th>Category</th><th>Version</th><th class="is-num">Downloads</th><th class="is-num">Rating</th><th>Status</th><th class="is-num">Actions</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<div class="empty"><p>No matching apps or games found.</p></div>') +
    '</div>';
  }

  function catalogEditorHtml() {
    var isNewApp = editingId === "__new__";
    var isNewGame = editingId === "__new_game__";
    var isNew = isNewApp || isNewGame;
    var current = isNew
      ? {
          id: "", slug: "", name: "", type: isNewGame ? "game" : "app",
          developer: (P.config.site && P.config.site.developer) || "Artheid Studio",
          category: isNewGame ? "Action" : "Tools",
          collection: isNewGame ? "Featured Games" : "Essential Utilities",
          version: "v1.0.0", size: "", updated: new Date().toISOString().slice(0, 10),
          android: "7.0+", ageRating: "Ages 3+", price: "Free",
          verified: true, published: true, containsAds: false,
          permissions: [], tags: [], screenshots: [], releases: []
        }
      : findAnyApp(editingId);

    if (!current) {
      editingId = null;
      return catalogTableHtml();
    }

    var perms = Array.isArray(current.permissions) ? current.permissions.join(", ") : "";
    var tags = Array.isArray(current.tags) ? current.tags.join(", ") : "";
    var shots = Array.isArray(current.screenshots) ? current.screenshots : [];
    var shotsText = shots.join("\n");
    var shotsPreview = shots.map(function (src) {
      var u = ui.assetUrl(src);
      return u ? '<img src="' + esc(u) + '" alt="Screenshot preview" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
    }).join("");

    var relCount = Array.isArray(current.releases) ? current.releases.length : 0;
    var confirmHtml = confirmDeleteAppId === current.id
      ? '<div class="ad-confirm-inline"><span>Remove "' + esc(current.name) + '"?</span>' +
          '<button type="button" class="btn-sm is-danger" data-action="admin-delete-app" data-id="' + esc(current.id) + '">Confirm Delete</button>' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-cancel-delete-app">Cancel</button></div>'
      : '<button type="button" class="ad-btn-ghost is-danger-btn" data-action="admin-ask-delete-app" data-id="' + esc(current.id) + '">Delete App</button>';

    return '<div class="ad-panel">' +
      '<div class="ad-panel__head">' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-back-list">← Catalog</button>' +
          '<h3>' + (isNew ? (isNewGame ? "Publish New Game" : "Publish New App") : "Edit: " + esc(current.name)) + '</h3>' +
        '</div>' +
        (!isNew ? '<a class="ad-btn-ghost" href="' + esc(P.urlFor(current)) + '" target="_blank" rel="noopener noreferrer">Open Public Page</a>' : '') +
      '</div>' +
      '<form class="ad-form" id="ad-app-form">' +
        '<div class="ad-form-sec">' +
          '<h4>Identity &amp; Classification</h4>' +
          '<div class="ad-grid">' +
            '<label>App ID (slug)*<input name="id" class="ad-mono" required pattern="[a-z0-9_-]+" value="' + esc(current.id || "") + '"' + (isNew ? "" : " readonly") + ' placeholder="e.g. besd"></label>' +
            '<label>URL Slug (optional)<input name="slug" class="ad-mono" pattern="[a-z0-9_-]*" value="' + esc(current.slug || "") + '" placeholder="Same as App ID if blank"></label>' +
            '<label>App Name*<input name="name" required maxlength="60" value="' + esc(current.name || "") + '"></label>' +
            '<label>Type<select name="type"><option value="app"' + (current.type !== "game" ? " selected" : "") + '>App</option><option value="game"' + (current.type === "game" ? " selected" : "") + '>Game</option></select></label>' +
            '<label>Category*<input name="category" required maxlength="30" value="' + esc(current.category || "Tools") + '"></label>' +
            '<label>Collection<input name="collection" maxlength="40" value="' + esc(current.collection || "") + '" placeholder="Essential Utilities"></label>' +
            '<label>Developer<input name="developer" maxlength="50" value="' + esc(current.developer || "Artheid Studio") + '"></label>' +
            '<label>Age Rating<input name="ageRating" maxlength="20" value="' + esc(current.ageRating || "Ages 3+") + '"></label>' +
            '<label>Price<input name="price" maxlength="16" value="' + esc(current.price || "Free") + '"></label>' +
          '</div>' +
        '</div>' +

        '<div class="ad-form-sec">' +
          '<h4>Links &amp; Media</h4>' +
          '<div class="ad-grid">' +
            '<label>APK Download URL (HTTPS)<input name="downloadUrl" type="url" value="' + esc(current.downloadUrl || "") + '" placeholder="https://github.com/.../app.apk"></label>' +
            '<label>Play Store / Web URL (HTTPS)<input name="playUrl" type="url" value="' + esc(current.playUrl || "") + '" placeholder="https://play.google.com/store/apps/..."></label>' +
          '</div>' +
          '<label>Icon Path or HTTPS URL<input id="ad-app-icon-input" name="iconUrl" value="' + esc(current.iconUrl || "") + '" placeholder="/assets/icon.png"></label>' +
          '<div class="ad-media-preview" id="ad-icon-preview">' + P.art.appIcon(current, 48) +
            '<div><b>Live Icon Preview</b><small class="ad-panel__sub" style="display:block">Shown on store cards &amp; app details</small></div></div>' +
          '<label>Screenshots URLs (one path or HTTPS URL per line)' +
            '<textarea id="ad-shots-input" name="screenshots" class="ad-mono" rows="4" placeholder="/assets/app-1.jpg&#10;/assets/app-2.jpg">' + esc(shotsText) + '</textarea>' +
          '</label>' +
          (shotsPreview ? '<div class="ad-shots-preview" id="ad-shots-preview">' + shotsPreview + '</div>' : '<div class="ad-shots-preview" id="ad-shots-preview"></div>') +
        '</div>' +

        '<div class="ad-form-sec">' +
          '<h4>Release &amp; Security</h4>' +
          '<div class="ad-grid">' +
            '<label>Version<input name="version" class="ad-mono" maxlength="30" value="' + esc(current.version || "") + '" placeholder="v1.0.0"></label>' +
            '<label>Size<input name="size" maxlength="20" value="' + esc(current.size || "") + '" placeholder="12 MB"></label>' +
            '<label>Updated Date<input name="updated" type="date" value="' + esc(current.updated || "") + '"></label>' +
            '<label>Min Android<input name="android" maxlength="16" value="' + esc(current.android || "7.0+") + '"></label>' +
          '</div>' +
          '<label>SHA-256 Checksum (optional)<input name="sha256" class="ad-mono" maxlength="128" value="' + esc(current.sha256 || "") + '" placeholder="64-char hex digest of APK"></label>' +
          '<label>What\'s New (Release Notes)<textarea name="whatsNew" rows="2" maxlength="400">' + esc(current.whatsNew || "") + '</textarea></label>' +
          (relCount ? '<small class="ad-panel__sub">Stored release history entries: ' + relCount + ' (saving a new version prepends automatically)</small>' : '') +
        '</div>' +

        '<div class="ad-form-sec">' +
          '<h4>Descriptions &amp; Visibility</h4>' +
          '<label>Short Description<input name="shortDescription" maxlength="140" value="' + esc(current.shortDescription || "") + '"></label>' +
          '<label>Full Description<textarea name="description" rows="4" maxlength="1400">' + esc(current.description || "") + '</textarea></label>' +
          '<div class="ad-grid">' +
            '<label>Permissions (comma-separated)<input name="permissions" value="' + esc(perms) + '" placeholder="Network access, Camera"></label>' +
            '<label>Tags (comma-separated)<input name="tags" value="' + esc(tags) + '" placeholder="Offline, Utility"></label>' +
          '</div>' +
          '<div class="ad-checks">' +
            '<label class="ad-check"><input type="checkbox" name="verified"' + (current.verified !== false ? " checked" : "") + '> Verified Developer APK</label>' +
            '<label class="ad-check"><input type="checkbox" name="containsAds"' + (current.containsAds === true ? " checked" : "") + '> Contains Ads</label>' +
            '<label class="ad-check"><input type="checkbox" name="published"' + (current.published !== false ? " checked" : "") + '> Published in Store</label>' +
          '</div>' +
        '</div>' +

        '<div class="ad-form__actions">' +
          '<button type="submit" class="btn-sm" id="ad-app-save">Save Changes</button>' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-back-list">Cancel</button>' +
          (!isNew ? confirmHtml : '') +
        '</div>' +
      '</form>' +
    '</div>';
  }

  function catalogHtml() {
    return editingId ? catalogEditorHtml() : catalogTableHtml();
  }

  // ---------- 3. Notices & Sponsors ----------
  function noticesHtml() {
    var noticesMap = P.notices || {};
    var noticeIds = Object.keys(noticesMap);
    if (noticeIds.indexOf("main") < 0) noticeIds.unshift("main");
    var isNewNotice = editingNoticeId === "__new__";
    var curNotice = isNewNotice ? { title: "", description: "", enabled: true } : (noticesMap[editingNoticeId] || { title: "", description: "", enabled: false });

    var noticeRows = noticeIds.map(function (nid) {
      var item = noticesMap[nid] || { title: "(Empty)", enabled: false };
      var active = !isNewNotice && editingNoticeId === nid ? " is-on" : "";
      return '<div class="ad-item-row' + active + '">' +
        '<div class="ad-item-row__meta"><b>' + esc(item.title || nid) + '</b><small class="ad-mono">' + esc(nid) + ' · ' + (item.enabled ? "Visible" : "Hidden") + '</small></div>' +
        '<div class="ad-btn-row">' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-pick-notice" data-id="' + esc(nid) + '">Edit</button>' +
          (nid !== "main" && noticesMap[nid] ? '<button type="button" class="ad-btn-ghost is-danger-btn" data-action="admin-delete-notice" data-id="' + esc(nid) + '">Delete</button>' : '') +
        '</div>' +
      '</div>';
    }).join("");

    var sponsorsMap = P.sponsors || {};
    var sponsorIds = Object.keys(sponsorsMap);
    if (sponsorIds.indexOf("promo") < 0) sponsorIds.unshift("promo");
    var isNewSponsor = editingSponsorId === "__new__";
    var curSponsor = isNewSponsor
      ? { title: "", text: "", url: "", image: "", placement: "home-top", colors: ["#0b57d0", "#4285f4"], enabled: true }
      : (sponsorsMap[editingSponsorId] || { title: "", text: "", url: "", image: "", placement: "home-top", colors: ["#0b57d0", "#4285f4"], enabled: false });
    var spColors = Array.isArray(curSponsor.colors) && curSponsor.colors.length === 2 ? curSponsor.colors : ["#0b57d0", "#4285f4"];

    var sponsorRows = sponsorIds.map(function (sid) {
      var item = sponsorsMap[sid] || { title: "(Empty)", enabled: false, placement: "home-top" };
      var active = !isNewSponsor && editingSponsorId === sid ? " is-on" : "";
      return '<div class="ad-item-row' + active + '">' +
        '<div class="ad-item-row__meta"><b>' + esc(item.title || sid) + '</b><small class="ad-mono">' + esc(sid) + ' · ' + esc(item.placement || "home-top") + ' · ' + (item.enabled ? "Active" : "Disabled") + '</small></div>' +
        '<div class="ad-btn-row">' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-pick-sponsor" data-id="' + esc(sid) + '">Edit</button>' +
          (sid !== "promo" && sponsorsMap[sid] ? '<button type="button" class="ad-btn-ghost is-danger-btn" data-action="admin-delete-sponsor" data-id="' + esc(sid) + '">Delete</button>' : '') +
        '</div>' +
      '</div>';
    }).join("");

    var previewSponsorHtml = curSponsor.url ? ui.adBanner(Object.assign({}, curSponsor, { title: curSponsor.title || "Sponsor Preview" })) : "";

    return '<div class="ad-two-col">' +
      '<div class="ad-panel">' +
        '<div class="ad-panel__head"><h3>Store Notices</h3><button type="button" class="ad-btn-ghost" data-action="admin-new-notice">+ New Notice</button></div>' +
        '<div class="ad-item-list">' + noticeRows + '</div>' +
        '<form class="ad-form" id="ad-notice-form">' +
          '<label>Notice ID<input name="id" class="ad-mono" required pattern="[a-z0-9_-]+" value="' + esc(isNewNotice ? "" : editingNoticeId) + '"' + (isNewNotice ? "" : " readonly") + ' placeholder="e.g. maintenance"></label>' +
          '<label>Title<input name="title" required maxlength="80" value="' + esc(curNotice.title || "") + '" placeholder="Store announcement"></label>' +
          '<label>Description<textarea name="description" rows="2" maxlength="240">' + esc(curNotice.description || "") + '</textarea></label>' +
          '<label class="ad-check"><input type="checkbox" name="enabled"' + (curNotice.enabled !== false ? " checked" : "") + '> Show notice on Apps home</label>' +
          '<button type="submit" class="btn-sm">Save Notice</button>' +
        '</form>' +
      '</div>' +

      '<div class="ad-panel">' +
        '<div class="ad-panel__head"><h3>Promotional Sponsors</h3><button type="button" class="ad-btn-ghost" data-action="admin-new-sponsor">+ New Sponsor</button></div>' +
        '<div class="ad-item-list">' + sponsorRows + '</div>' +
        '<form class="ad-form" id="ad-sponsor-form">' +
          '<label>Sponsor ID<input name="id" class="ad-mono" required pattern="[a-z0-9_-]+" value="' + esc(isNewSponsor ? "" : editingSponsorId) + '"' + (isNewSponsor ? "" : " readonly") + ' placeholder="e.g. summer-promo"></label>' +
          '<label>Title<input name="title" required maxlength="60" value="' + esc(curSponsor.title || "") + '"></label>' +
          '<label>Subtitle<input name="text" maxlength="120" value="' + esc(curSponsor.text || "") + '"></label>' +
          '<label>Destination URL (HTTPS)<input name="url" type="url" value="' + esc(curSponsor.url || "") + '" placeholder="https://..."></label>' +
          '<label>Background Image URL (optional)<input name="image" value="' + esc(curSponsor.image || "") + '" placeholder="/assets/promo.jpg"></label>' +
          '<div class="ad-grid">' +
            '<label>Placement<select name="placement">' +
              '<option value="home-top"' + (curSponsor.placement === "home-top" ? " selected" : "") + '>Apps Home Top</option>' +
              '<option value="list"' + (curSponsor.placement === "list" ? " selected" : "") + '>Inside App List</option>' +
              '<option value="preview"' + (curSponsor.placement === "preview" ? " selected" : "") + '>App Preview Sidebar</option>' +
            '</select></label>' +
            '<label>Gradient Start<div class="ad-color-pair"><input type="color" data-sync="sp-c1" value="' + esc(spColors[0]) + '"><input id="sp-c1" name="color1" class="ad-mono" value="' + esc(spColors[0]) + '"></div></label>' +
            '<label>Gradient End<div class="ad-color-pair"><input type="color" data-sync="sp-c2" value="' + esc(spColors[1]) + '"><input id="sp-c2" name="color2" class="ad-mono" value="' + esc(spColors[1]) + '"></div></label>' +
          '</div>' +
          '<label class="ad-check"><input type="checkbox" name="enabled"' + (curSponsor.enabled !== false ? " checked" : "") + '> Enable sponsor banner</label>' +
          '<button type="submit" class="btn-sm">Save Sponsor</button>' +
        '</form>' +
        (previewSponsorHtml ? '<div><small class="ad-panel__sub" style="display:block;margin-bottom:6px">Live Banner Preview</small>' + previewSponsorHtml + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  // ---------- 4. Reviews & Moderation ----------
  function reviewsHtml() {
    var list = catalogList();
    if (!reviewAppId && list.length) reviewAppId = list[0].id;
    var options = list.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === reviewAppId ? " selected" : "") + '>' + esc(a.name) + '</option>';
    }).join("");

    var repTotal = reportedCount();
    var unrepliedTotal = adminReviews.filter(function (r) { return !(r.reply && r.reply.text); }).length;

    var filtered = adminReviews.filter(function (r) {
      var rep = adminReports[r.id] ? Object.keys(adminReports[r.id]).length : 0;
      if (reviewFilter === "reported") return rep > 0;
      if (reviewFilter === "unreplied") return !(r.reply && r.reply.text);
      return true;
    });

    var filterSeg = '<div class="ad-seg">' +
      '<button type="button" class="ad-seg__btn' + (reviewFilter === "all" ? " is-on" : "") + '" data-action="admin-rev-filter" data-value="all">All (' + adminReviews.length + ')</button>' +
      '<button type="button" class="ad-seg__btn' + (reviewFilter === "reported" ? " is-on" : "") + '" data-action="admin-rev-filter" data-value="reported">Reported (' + repTotal + ')</button>' +
      '<button type="button" class="ad-seg__btn' + (reviewFilter === "unreplied" ? " is-on" : "") + '" data-action="admin-rev-filter" data-value="unreplied">Needs Reply (' + unrepliedTotal + ')</button>' +
    '</div>';

    var rowsHtml = filtered.length
      ? filtered.map(function (r) {
          var repObj = adminReports[r.id] || {};
          var repKeys = Object.keys(repObj);
          var reasons = repKeys.map(function (k) {
            return (repObj[k] && repObj[k].reason) || "flagged";
          }).join(", ");

          var delControls = confirmDeleteRevId === r.id
            ? '<button type="button" class="btn-sm is-danger" data-action="admin-del-review" data-id="' + esc(r.id) + '">Confirm Delete</button>' +
              '<button type="button" class="ad-btn-ghost" data-action="admin-cancel-del-review">Cancel</button>'
            : '<button type="button" class="ad-btn-ghost is-danger-btn" data-action="admin-ask-del-review" data-id="' + esc(r.id) + '">Delete</button>';

          return '<div class="ad-rev-row">' +
            '<div class="ad-rev-head">' +
              '<b>' + esc(r.name || "User") + '</b>' +
              '<span>' + esc(String(r.stars || 0)) + ' ★</span>' +
              '<span class="ad-rev-meta">' + esc(ui.fmtDate(r.time) || "") + '</span>' +
              (repKeys.length ? '<span class="ad-rev-report">' + repKeys.length + ' report(s): ' + esc(reasons) + '</span>' : '') +
            '</div>' +
            '<p>' + esc(r.text || "(Rating only)") + '</p>' +
            (r.reply && r.reply.text ? '<div class="rv-reply"><b>Developer response</b><small>' + esc(ui.fmtDate(r.reply.time)) + '</small><p>' + esc(r.reply.text) + '</p></div>' : '') +
            '<div class="ad-rev-tools">' +
              '<input type="text" class="ad-reply-input" id="ad-reply-' + esc(r.id) + '" maxlength="300" placeholder="Write developer reply..." value="' + esc((r.reply && r.reply.text) || "") + '">' +
              '<button type="button" class="btn-sm" data-action="admin-reply" data-id="' + esc(r.id) + '">Save Reply</button>' +
              (repKeys.length ? '<button type="button" class="ad-btn-ghost" data-action="admin-clear-reports" data-id="' + esc(r.id) + '">Clear Reports</button>' : '') +
              delControls +
            '</div>' +
          '</div>';
        }).join("")
      : '<p class="ac-muted">No reviews match the current filter.</p>';

    return '<div class="ad-panel">' +
      '<div class="ad-panel__head"><h3>Reviews &amp; Reports Moderation</h3>' + filterSeg + '</div>' +
      '<div class="ad-form"><label>Application<select id="ad-rev-app">' + options + '</select></label></div>' +
      '<div class="ad-rev-list">' + rowsHtml + '</div>' +
    '</div>';
  }

  // ---------- 5. Store Branding & Settings ----------
  function brandingHtml() {
    var s = P.config.site || {};
    var acc = /^#[0-9a-f]{6}$/i.test(s.accent || "") ? s.accent : "#0b57d0";
    var acc2 = /^#[0-9a-f]{6}$/i.test(s.accentEnd || "") ? s.accentEnd : "#4285f4";
    return '<div class="ad-panel">' +
      '<div class="ad-panel__head"><div><h3>Store Branding, Theme &amp; Support Links</h3><span class="ad-panel__sub">Changes sync live to all visitors via Firebase</span></div></div>' +
      '<form class="ad-form" id="ad-brand-form">' +
        '<div class="ad-form-sec">' +
          '<h4>Identity &amp; Theme</h4>' +
          '<div class="ad-grid">' +
            '<label>Store Name<input name="name" maxlength="30" value="' + esc(s.name || "PleyApp") + '"></label>' +
            '<label>Store Version<input name="version" class="ad-mono" maxlength="20" value="' + esc(s.version || "1.0.0") + '"></label>' +
            '<label>Studio / Developer<input name="developer" maxlength="40" value="' + esc(s.developer || "Artheid Studio") + '"></label>' +
            '<label>Logo Path or URL<input name="logo" value="' + esc(s.logo || "data/pleyapp-logo.jpg") + '"></label>' +
            '<label>Primary Accent<div class="ad-color-pair"><input type="color" data-sync="br-c1" value="' + esc(acc) + '"><input id="br-c1" name="accent" class="ad-mono" pattern="#[0-9a-fA-F]{6}" value="' + esc(acc) + '"></div></label>' +
            '<label>Secondary Accent<div class="ad-color-pair"><input type="color" data-sync="br-c2" value="' + esc(acc2) + '"><input id="br-c2" name="accentEnd" class="ad-mono" pattern="#[0-9a-fA-F]{6}" value="' + esc(acc2) + '"></div></label>' +
          '</div>' +
        '</div>' +
        '<div class="ad-form-sec">' +
          '<h4>Contact, Support &amp; Social Channels</h4>' +
          '<div class="ad-grid">' +
            '<label>Contact Email<input name="email" type="email" value="' + esc(s.email || "artheidstudio@gmail.com") + '"></label>' +
            '<label>Support Portal URL<input name="supportUrl" type="url" value="' + esc(s.supportUrl || "https://support.artheid.workers.dev/") + '"></label>' +
            '<label>YouTube URL<input name="youtubeUrl" type="url" value="' + esc(s.youtubeUrl || "https://www.youtube.com/@ArtheidStudio") + '"></label>' +
            '<label>Telegram URL<input name="telegramUrl" type="url" value="' + esc(s.telegramUrl || "https://t.me/artheidstudio") + '"></label>' +
            '<label>TikTok URL<input name="tiktokUrl" type="url" value="' + esc(s.tiktokUrl || "https://tiktok.com/@artheidstudio") + '"></label>' +
          '</div>' +
        '</div>' +
        '<div class="ad-form__actions"><button type="submit" class="btn-sm">Save Store Settings</button></div>' +
      '</form>' +
    '</div>';
  }

  function renderDashboard() {
    if (!verifiedAdminSession || !P.live.isMember()) {
      renderLoginGate("Session verification required.", false);
      return;
    }
    resetIdleTimer();

    var body = "";
    var topAct = "";
    if (activeTab === "overview") {
      body = overviewHtml();
      topAct = '<button type="button" class="btn-sm" data-action="admin-new-app">+ New App</button>';
    } else if (activeTab === "catalog") {
      body = catalogHtml();
      if (!editingId) {
        topAct = '<button type="button" class="btn-sm" data-action="admin-new-app">+ New App</button>' +
          '<button type="button" class="ad-btn-ghost" data-action="admin-new-game">+ New Game</button>';
      }
    } else if (activeTab === "notices") {
      body = noticesHtml();
    } else if (activeTab === "reviews") {
      body = reviewsHtml();
    } else {
      body = brandingHtml();
    }

    renderWorkspace(body, topAct);
    bindForms();
  }

  function isEditingReply() {
    var active = document.activeElement;
    return !!(active && active.classList && active.classList.contains("ad-reply-input"));
  }

  function loadReviewsForAdmin() {
    if (!verifiedAdminSession) return;
    if (stopAdminReviews) { stopAdminReviews(); stopAdminReviews = null; }
    if (!reviewAppId) return;
    stopAdminReviews = P.live.listReviews(reviewAppId, function (rows) {
      adminReviews = rows || [];
      if (isOpen() && verifiedAdminSession && activeTab === "reviews" && !isEditingReply()) renderDashboard();
    });
    P.live.adminListReports(reviewAppId).then(function (rep) {
      adminReports = rep || {};
      if (isOpen() && verifiedAdminSession && activeTab === "reviews" && !isEditingReply()) renderDashboard();
    });
  }

  function bindForms() {
    var searchInp = document.getElementById("ad-cat-search");
    if (searchInp) {
      searchInp.addEventListener("input", function () {
        catSearch = searchInp.value || "";
        var pos = searchInp.selectionStart;
        renderDashboard();
        var nextInp = document.getElementById("ad-cat-search");
        if (nextInp) {
          nextInp.focus();
          if (pos != null && typeof nextInp.setSelectionRange === "function") nextInp.setSelectionRange(pos, pos);
        }
      });
    }

    // Color picker <-> Hex text input sync
    document.querySelectorAll('#admin-page input[type="color"][data-sync]').forEach(function (picker) {
      var target = document.getElementById(picker.getAttribute("data-sync"));
      if (!target) return;
      picker.addEventListener("input", function () { target.value = picker.value; });
      target.addEventListener("input", function () {
        if (/^#[0-9a-f]{6}$/i.test(target.value.trim())) picker.value = target.value.trim();
      });
    });

    // Live icon & screenshots preview inside App Editor
    var iconInp = document.getElementById("ad-app-icon-input");
    if (iconInp) {
      iconInp.addEventListener("input", function () {
        var box = document.getElementById("ad-icon-preview");
        var nameInp = document.querySelector('#ad-app-form input[name="name"]');
        if (!box) return;
        var previewApp = { id: editingId || "app", name: (nameInp && nameInp.value) || "App", iconUrl: iconInp.value.trim() };
        box.innerHTML = P.art.appIcon(previewApp, 48) +
          '<div><b>Live Icon Preview</b><small class="ad-panel__sub" style="display:block">Shown on store cards &amp; app details</small></div>';
      });
    }

    var shotsInp = document.getElementById("ad-shots-input");
    if (shotsInp) {
      shotsInp.addEventListener("input", function () {
        var box = document.getElementById("ad-shots-preview");
        if (!box) return;
        var lines = shotsInp.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        box.innerHTML = lines.map(function (src) {
          var u = ui.assetUrl(src);
          return u ? '<img src="' + esc(u) + '" alt="Screenshot preview" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
        }).join("");
      });
    }

    var appForm = document.getElementById("ad-app-form");
    if (appForm) {
      appForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(appForm);
        var id = String(fd.get("id") || "").trim().toLowerCase();
        var slug = String(fd.get("slug") || "").trim().toLowerCase();
        var name = String(fd.get("name") || "").trim();
        if (!id || !/^[a-z0-9_-]+$/.test(id) || !name) {
          ui.toast("Enter a valid lowercase App ID and Name.");
          return;
        }
        if (slug && !/^[a-z0-9_-]+$/.test(slug)) {
          ui.toast("Slug may only contain lowercase letters, numbers, - and _.");
          return;
        }
        var existing = findAnyApp(id) || {};
        var prevReleases = Array.isArray(existing.releases) ? existing.releases.slice() : [];
        var ver = String(fd.get("version") || "").trim();
        var rawDlUrl = String(fd.get("downloadUrl") || "").trim();
        var safeDlUrl = rawDlUrl ? (ui.safeUrl(rawDlUrl, false) || null) : null;
        var rawPlayUrl = String(fd.get("playUrl") || "").trim();
        var safePlayUrl = rawPlayUrl ? (ui.safeUrl(rawPlayUrl, false) || null) : null;
        var rawIcon = String(fd.get("iconUrl") || "").trim();
        var safeIcon = rawIcon ? (ui.assetUrl(rawIcon) ? rawIcon : null) : null;
        var shots = String(fd.get("screenshots") || "")
          .split(/\r?\n/)
          .map(function (s) { return s.trim(); })
          .filter(function (s) { return !!ui.assetUrl(s); });
        var updated = String(fd.get("updated") || "").trim();
        var size = String(fd.get("size") || "").trim();
        var whatsNew = String(fd.get("whatsNew") || "").trim();

        if (ver && (!prevReleases.length || prevReleases[0].version !== ver)) {
          prevReleases.unshift({
            version: ver,
            date: updated || new Date().toISOString().slice(0, 10),
            size: size || null,
            notes: whatsNew || null,
            downloadUrl: safeDlUrl
          });
        }
        var payload = {
          id: id,
          slug: slug || null,
          name: name,
          type: fd.get("type") === "game" ? "game" : "app",
          developer: String(fd.get("developer") || "Artheid Studio").trim(),
          category: String(fd.get("category") || "Tools").trim(),
          collection: String(fd.get("collection") || "").trim() || null,
          version: ver || "1.0",
          size: size || null,
          updated: updated || new Date().toISOString().slice(0, 10),
          android: String(fd.get("android") || "7.0+").trim(),
          ageRating: String(fd.get("ageRating") || "Ages 3+").trim(),
          price: String(fd.get("price") || "Free").trim(),
          downloadUrl: safeDlUrl,
          playUrl: safePlayUrl,
          iconUrl: safeIcon,
          sha256: String(fd.get("sha256") || "").trim() || null,
          permissions: String(fd.get("permissions") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
          tags: String(fd.get("tags") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
          shortDescription: String(fd.get("shortDescription") || "").trim(),
          description: String(fd.get("description") || "").trim(),
          whatsNew: whatsNew || null,
          screenshots: shots,
          releases: prevReleases.slice(0, 10),
          verified: appForm.querySelector('[name="verified"]').checked,
          containsAds: appForm.querySelector('[name="containsAds"]').checked,
          published: appForm.querySelector('[name="published"]').checked,
          deleted: false
        };
        var saveBtn = document.getElementById("ad-app-save");
        if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Saving…"; }
        P.live.adminSaveApp(id, payload).then(function () {
          editingId = null;
          confirmDeleteAppId = null;
          ui.toast(payload.published ? "App saved & published" : "Saved as draft");
          renderDashboard();
        }).catch(function (err) {
          ui.toast((err && err.message) || "Permission denied saving app");
          if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "Save Changes"; }
        });
      });
    }

    var noticeForm = document.getElementById("ad-notice-form");
    if (noticeForm) {
      noticeForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(noticeForm);
        var nid = String(fd.get("id") || "").trim().toLowerCase();
        if (!nid || !/^[a-z0-9_-]+$/.test(nid)) {
          ui.toast("Enter a valid lowercase Notice ID.");
          return;
        }
        P.live.adminSaveNotice(nid, {
          title: String(fd.get("title") || "").trim(),
          description: String(fd.get("description") || "").trim(),
          enabled: noticeForm.querySelector('[name="enabled"]').checked
        }).then(function () {
          editingNoticeId = nid;
          ui.toast("Notice saved");
          renderDashboard();
        }).catch(function (err) { ui.toast((err && err.message) || "Failed to save notice"); });
      });
    }

    var sponsorForm = document.getElementById("ad-sponsor-form");
    if (sponsorForm) {
      sponsorForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(sponsorForm);
        var sid = String(fd.get("id") || "").trim().toLowerCase();
        if (!sid || !/^[a-z0-9_-]+$/.test(sid)) {
          ui.toast("Enter a valid lowercase Sponsor ID.");
          return;
        }
        var url = String(fd.get("url") || "").trim();
        var img = String(fd.get("image") || "").trim();
        var c1 = String(fd.get("color1") || "#0b57d0").trim();
        var c2 = String(fd.get("color2") || "#4285f4").trim();
        if (!/^#[0-9a-f]{6}$/i.test(c1)) c1 = "#0b57d0";
        if (!/^#[0-9a-f]{6}$/i.test(c2)) c2 = "#4285f4";
        var placement = String(fd.get("placement") || "home-top");
        if (["home-top", "list", "preview"].indexOf(placement) < 0) placement = "home-top";

        P.live.adminSaveSponsor(sid, {
          title: String(fd.get("title") || "").trim(),
          text: String(fd.get("text") || "").trim(),
          url: url ? (ui.safeUrl(url, false) || "") : "",
          image: img ? (ui.assetUrl(img) ? img : "") : "",
          colors: [c1, c2],
          placement: placement,
          enabled: sponsorForm.querySelector('[name="enabled"]').checked
        }).then(function () {
          editingSponsorId = sid;
          ui.toast("Sponsor banner saved");
          renderDashboard();
        }).catch(function (err) { ui.toast((err && err.message) || "Failed to save sponsor"); });
      });
    }

    var brandForm = document.getElementById("ad-brand-form");
    if (brandForm) {
      brandForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(brandForm);
        var acc = String(fd.get("accent") || "#0b57d0").trim();
        var accEnd = String(fd.get("accentEnd") || "#4285f4").trim();
        if (!/^#[0-9a-f]{6}$/i.test(acc)) acc = "#0b57d0";
        if (!/^#[0-9a-f]{6}$/i.test(accEnd)) accEnd = "#4285f4";
        var logo = String(fd.get("logo") || "").trim();
        var email = String(fd.get("email") || "").trim();
        var supportUrl = String(fd.get("supportUrl") || "").trim();
        var youtubeUrl = String(fd.get("youtubeUrl") || "").trim();
        var telegramUrl = String(fd.get("telegramUrl") || "").trim();
        var tiktokUrl = String(fd.get("tiktokUrl") || "").trim();

        P.live.adminSaveSite({
          name: String(fd.get("name") || "PleyApp").trim(),
          version: String(fd.get("version") || "1.0.0").trim(),
          developer: String(fd.get("developer") || "Artheid Studio").trim(),
          logo: logo && ui.assetUrl(logo) ? logo : "data/pleyapp-logo.jpg",
          accent: acc,
          accentEnd: accEnd,
          email: email || "artheidstudio@gmail.com",
          supportUrl: supportUrl ? (ui.safeUrl(supportUrl, false) || "") : "",
          youtubeUrl: youtubeUrl ? (ui.safeUrl(youtubeUrl, false) || "") : "",
          telegramUrl: telegramUrl ? (ui.safeUrl(telegramUrl, false) || "") : "",
          tiktokUrl: tiktokUrl ? (ui.safeUrl(tiktokUrl, false) || "") : ""
        }).then(function () { ui.toast("Store settings saved"); })
          .catch(function (err) { ui.toast((err && err.message) || "Failed to update settings"); });
      });
    }

    var revSelect = document.getElementById("ad-rev-app");
    if (revSelect) {
      revSelect.addEventListener("change", function () {
        resetIdleTimer();
        reviewAppId = revSelect.value;
        confirmDeleteRevId = null;
        loadReviewsForAdmin();
      });
    }
  }

  function refreshIfOpen() {
    if (isOpen() && verifiedAdminSession && !isEditingReply()) {
      var ae = document.activeElement;
      if (ae && ae.closest && ae.closest("#ad-app-form, #ad-brand-form, #ad-notice-form, #ad-sponsor-form, #ad-cat-search")) return;
      renderDashboard();
    }
  }

  function renderRoute(path) {
    if (!isRoute(path || location.pathname)) {
      renderSeq++;
      hide();
      return false;
    }
    var seq = ++renderSeq;
    verifiedAdminSession = false;
    setGateHtml("Studio Admin", '<div class="ad-gate"><p class="ac-muted">Verifying studio authorization…</p></div>');
    P.live.checkAdminAccess(true).then(function (ok) {
      if (seq !== renderSeq || !isRoute(location.pathname)) return;
      if (!P.live.isMember()) {
        renderLoginGate("Sign in with an authorized studio account to unlock PleyApp Studio Console.", false);
        return;
      }
      if (!ok) {
        var cur = P.live.currentUser();
        var msg = (cur && cur.emailVerified === false)
          ? "Please verify your studio email address before accessing PleyApp Studio Console."
          : "Access denied. This account does not have server-verified studio administrator permissions.";
        renderLoginGate(msg, true);
        return;
      }
      verifiedAdminSession = true;
      renderDashboard();
      if (activeTab === "reviews") loadReviewsForAdmin();
    });
    return true;
  }

  function handle(action, id, value) {
    switch (action) {
      case "admin-open": open(); break;
      case "admin-close": close(); break;
      case "admin-lock":
        verifiedAdminSession = false;
        cleanupListeners();
        P.live.signOut().then(function () {
          ui.toast("Studio Admin locked");
          renderRoute(ADMIN_PATH);
        }).catch(function () { renderRoute(ADMIN_PATH); });
        break;
      case "admin-switch-account":
        verifiedAdminSession = false;
        cleanupListeners();
        P.live.signOut().then(function () {
          renderRoute(ADMIN_PATH);
        }).catch(function () { renderRoute(ADMIN_PATH); });
        break;
      case "admin-google":
        P.live.signInGoogle().then(function () {
          renderRoute(ADMIN_PATH);
        }).catch(function (err) {
          setLoginError((err && err.message) || "Google sign-in failed.");
        });
        break;
      case "admin-toggle-pass":
        var passEl = document.getElementById("ad-password");
        var eyeEl = document.getElementById("ad-toggle-pass");
        if (passEl) {
          var show = passEl.type === "password";
          passEl.type = show ? "text" : "password";
          if (eyeEl) eyeEl.textContent = show ? "Hide" : "Show";
        }
        break;
      case "admin-tab":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        activeTab = value || "overview";
        if (activeTab !== "catalog") { editingId = null; confirmDeleteAppId = null; }
        confirmDeleteRevId = null;
        renderDashboard();
        if (activeTab === "reviews") loadReviewsForAdmin();
        break;
      case "admin-cat-filter":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        catFilter = value || "all";
        renderDashboard();
        break;
      case "admin-edit-from-overview":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        activeTab = "catalog";
        editingId = id;
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-pick-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        editingId = id;
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-back-list":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        editingId = null;
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-new-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        activeTab = "catalog";
        editingId = "__new__";
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-new-game":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        activeTab = "catalog";
        editingId = "__new_game__";
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-toggle-publish":
        if (!verifiedAdminSession || !id) return;
        resetIdleTimer();
        var item = findAnyApp(id);
        if (item) {
          var nextPub = item.published === false;
          var updatedItem = Object.assign({}, item, { published: nextPub, deleted: false });
          P.live.adminSaveApp(id, updatedItem).then(function () {
            ui.toast(nextPub ? "Published to store" : "Moved to drafts");
            renderDashboard();
          }).catch(function (e) { ui.toast((e && e.message) || "Update failed"); });
        }
        break;
      case "admin-ask-delete-app":
        if (!verifiedAdminSession) return;
        confirmDeleteAppId = id;
        renderDashboard();
        break;
      case "admin-cancel-delete-app":
        confirmDeleteAppId = null;
        renderDashboard();
        break;
      case "admin-delete-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        if (id) {
          P.live.adminDeleteApp(id).then(function () {
            editingId = null;
            confirmDeleteAppId = null;
            ui.toast("App removed from live store");
            renderDashboard();
          }).catch(function (e) { ui.toast((e && e.message) || "Delete failed"); });
        }
        break;
      case "admin-new-notice":
        editingNoticeId = "__new__";
        renderDashboard();
        break;
      case "admin-pick-notice":
        editingNoticeId = id || "main";
        renderDashboard();
        break;
      case "admin-delete-notice":
        if (!verifiedAdminSession || !id || id === "main") return;
        P.live.adminSaveNotice(id, null).then(function () {
          editingNoticeId = "main";
          ui.toast("Notice deleted");
          renderDashboard();
        }).catch(function (e) { ui.toast((e && e.message) || "Delete failed"); });
        break;
      case "admin-new-sponsor":
        editingSponsorId = "__new__";
        renderDashboard();
        break;
      case "admin-pick-sponsor":
        editingSponsorId = id || "promo";
        renderDashboard();
        break;
      case "admin-delete-sponsor":
        if (!verifiedAdminSession || !id || id === "promo") return;
        P.live.adminSaveSponsor(id, null).then(function () {
          editingSponsorId = "promo";
          ui.toast("Sponsor removed");
          renderDashboard();
        }).catch(function (e) { ui.toast((e && e.message) || "Delete failed"); });
        break;
      case "admin-rev-filter":
        reviewFilter = value || "all";
        confirmDeleteRevId = null;
        renderDashboard();
        break;
      case "admin-reply":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        if (reviewAppId && id) {
          var inp = document.getElementById("ad-reply-" + id);
          P.live.adminReplyReview(reviewAppId, id, inp ? inp.value : "").then(function () {
            ui.toast("Developer reply saved");
          }).catch(function (e) { ui.toast((e && e.message) || "Reply failed"); });
        }
        break;
      case "admin-clear-reports":
        if (!verifiedAdminSession || !reviewAppId || !id) return;
        resetIdleTimer();
        P.live.adminClearReports(reviewAppId, id).then(function () {
          delete adminReports[id];
          ui.toast("Reports cleared");
          renderDashboard();
        }).catch(function (e) { ui.toast((e && e.message) || "Failed to clear reports"); });
        break;
      case "admin-ask-del-review":
        confirmDeleteRevId = id;
        renderDashboard();
        break;
      case "admin-cancel-del-review":
        confirmDeleteRevId = null;
        renderDashboard();
        break;
      case "admin-del-review":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        if (reviewAppId && id) {
          P.live.adminDeleteReview(reviewAppId, id).then(function () {
            confirmDeleteRevId = null;
            ui.toast("Review deleted");
          }).catch(function (e) { ui.toast((e && e.message) || "Delete failed"); });
        }
        break;
    }
  }

  P.admin = {
    isRoute: isRoute,
    isOpen: isOpen,
    renderRoute: renderRoute,
    refreshIfOpen: refreshIfOpen,
    open: open,
    close: close,
    handle: handle
  };
})();
