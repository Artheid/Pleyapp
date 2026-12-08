/**
 * admin.js — Protected PleyApp Studio Admin (/dash/admin/).
 * Hidden from public navigation & crawlers; protected by a dedicated Studio login gate,
 * fresh Firebase Auth token claims, and server-side Firebase Realtime Database security rules.
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, esc = ui.esc;
  var ADMIN_PATH = "/dash/admin/";
  var IDLE_LIMIT_MS = 30 * 60 * 1000;

  var activeTab = "catalog";
  var editingId = null;
  var reviewAppId = null;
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
      meta.setAttribute("content", "noindex, nofollow");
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

  function shell(title, body, unlocked) {
    var el = pageEl();
    if (!el) return;
    if (!prevTitle) prevTitle = document.title;
    document.title = title + " - " + ((P.config && P.config.site && P.config.site.name) || "PleyApp");
    setNoIndex(true);
    var actions = unlocked
      ? '<span class="ad-pill ad-pill--live">Verified</span>' +
        '<button type="button" class="btn-sm is-alt ad-lock-btn" data-action="admin-lock">Lock</button>'
      : '<span class="ad-pill">Protected</span>';
    el.innerHTML =
      '<div class="ad-wrap">' +
        '<header class="ad-top">' +
          '<button type="button" class="icon-btn" data-action="admin-close" aria-label="Back to store">' + P.art.uiIcon("back") + '</button>' +
          '<div><h1>' + esc(title) + '</h1><small>PleyApp Studio</small></div>' +
          '<div class="ad-top__actions">' + actions + '</div>' +
        '</header>' +
        '<div class="ad-body">' + body + '</div>' +
      '</div>';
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

    var body;
    if (deniedMode && memberSignedIn) {
      body =
        '<div class="ac-page-card ad-gate ad-login-card">' +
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
      body =
        '<div class="ac-page-card ad-gate ad-login-card">' +
          '<div class="ad-gate__icon">' + P.art.uiIcon("shield") + '</div>' +
          '<h2>PleyApp Studio Sign In</h2>' +
          '<p class="ac-muted">' + esc(statusMsg || "Authenticate with your authorized studio administrator account. Access is verified on the server.") + '</p>' +
          '<button type="button" class="ac-google" id="ad-google-btn" data-action="admin-google">' +
            '<span class="ac-google__g">G</span>Continue with Google' +
          '</button>' +
          '<div class="ac-divider"><span>or sign in with studio email</span></div>' +
          '<form class="ad-login-form" id="ad-login-form" novalidate>' +
            '<label>Administrator email' +
              '<input id="ad-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="studio@domain.com">' +
            '</label>' +
            '<label>Password' +
              '<div class="ad-pass-wrap">' +
                '<input id="ad-password" name="password" type="password" required minlength="6" autocomplete="current-password" placeholder="Enter your password">' +
                '<button type="button" class="ad-eye-btn" id="ad-toggle-pass" data-action="admin-toggle-pass">Show</button>' +
              '</div>' +
            '</label>' +
            '<p class="ac-error" id="ad-login-err" role="alert" aria-live="polite"></p>' +
            '<button type="submit" class="btn-block" id="ad-login-submit">Unlock Studio Dashboard</button>' +
          '</form>' +
          '<div class="ad-sec-footnote">' +
            '<span>Server-enforced RBAC &amp; Firebase Auth protection</span>' +
            '<button type="button" class="ad-back-link" data-action="admin-close">Return to Store</button>' +
          '</div>' +
        '</div>';
    }

    shell("Studio Admin", body, false);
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
        if (btn) { btn.disabled = false; btn.textContent = "Unlock Studio Dashboard"; }
      });
    });
  }

  function renderDashboard() {
    if (!verifiedAdminSession || !P.live.isMember()) {
      renderLoginGate("Session verification required.", false);
      return;
    }
    resetIdleTimer();
    var tabs = [
      ["catalog", "Apps & Games"],
      ["notices", "Notices & Ads"],
      ["reviews", "Reviews"],
      ["branding", "Branding"]
    ];
    var tabBar = '<div class="chips ad-tabs">' + tabs.map(function (tb) {
      return '<button type="button" class="chip' + (activeTab === tb[0] ? " is-on" : "") + '" data-action="admin-tab" data-value="' + tb[0] + '">' + esc(tb[1]) + '</button>';
    }).join("") + '</div>';

    var body = "";
    if (activeTab === "catalog") body = catalogHtml();
    else if (activeTab === "notices") body = noticesHtml();
    else if (activeTab === "reviews") body = reviewsHtml();
    else body = brandingHtml();

    shell("Studio Admin", tabBar + body, true);
    bindForms();
  }

  function catalogHtml() {
    var list = P.apps || [];
    var current = editingId === "__new__"
      ? { id: "", name: "", type: "app", developer: "Artheid Studio", category: "Tools", collection: "Essential Utilities", version: "1.0.0", size: "", updated: new Date().toISOString().slice(0, 10), android: "7.0+", ageRating: "Ages 3+", price: "Free", verified: true, published: true, permissions: [], tags: [] }
      : (editingId ? P.find(editingId) : list[0]) || null;
    if (!editingId && current) editingId = current.id;

    var selector = '<div class="ac-page-card ad-list-card">' +
      '<div class="ad-card-head"><h3>Catalog (' + list.length + ')</h3>' +
        '<button type="button" class="btn-sm" data-action="admin-new-app">+ New App</button></div>' +
      '<div class="ad-app-pills">' + list.map(function (a) {
        return '<button type="button" class="chip' + (editingId === a.id ? " is-on" : "") + '" data-action="admin-pick-app" data-id="' + esc(a.id) + '">' +
          esc(a.name) + '</button>';
      }).join("") + '</div></div>';

    if (!current) return selector;
    var isNew = editingId === "__new__";
    var perms = Array.isArray(current.permissions) ? current.permissions.join(", ") : "";
    var tags = Array.isArray(current.tags) ? current.tags.join(", ") : "";

    var form = '<form class="ac-page-card ad-form" id="ad-app-form">' +
      '<h3>' + (isNew ? "Publish New App / Game" : "Edit: " + esc(current.name)) + '</h3>' +
      '<div class="ad-grid">' +
        '<label>App ID (slug)*<input name="id" required pattern="[a-z0-9_-]+" value="' + esc(current.id || "") + '"' + (isNew ? "" : " readonly") + ' placeholder="e.g. mygame"></label>' +
        '<label>App Name*<input name="name" required maxlength="60" value="' + esc(current.name || "") + '"></label>' +
        '<label>Type<select name="type"><option value="app"' + (current.type !== "game" ? " selected" : "") + '>App</option><option value="game"' + (current.type === "game" ? " selected" : "") + '>Game</option></select></label>' +
        '<label>Category*<input name="category" required maxlength="30" value="' + esc(current.category || "Tools") + '"></label>' +
        '<label>Collection<input name="collection" maxlength="40" value="' + esc(current.collection || "") + '" placeholder="Essential Utilities"></label>' +
        '<label>Developer<input name="developer" maxlength="50" value="' + esc(current.developer || "Artheid Studio") + '"></label>' +
        '<label>Version<input name="version" maxlength="30" value="' + esc(current.version || "") + '" placeholder="v1.0.0"></label>' +
        '<label>Size<input name="size" maxlength="20" value="' + esc(current.size || "") + '" placeholder="12 MB"></label>' +
        '<label>Updated Date<input name="updated" type="date" value="' + esc(current.updated || "") + '"></label>' +
        '<label>Min Android<input name="android" maxlength="16" value="' + esc(current.android || "7.0+") + '"></label>' +
        '<label>Age Rating<input name="ageRating" maxlength="20" value="' + esc(current.ageRating || "Ages 3+") + '"></label>' +
        '<label>Price<input name="price" maxlength="16" value="' + esc(current.price || "Free") + '"></label>' +
      '</div>' +
      '<label>APK Download URL (HTTPS)<input name="downloadUrl" type="url" value="' + esc(current.downloadUrl || "") + '" placeholder="https://github.com/.../app.apk"></label>' +
      '<label>Icon Path or HTTPS URL<input name="iconUrl" value="' + esc(current.iconUrl || "") + '" placeholder="/assets/icon.png"></label>' +
      '<label>SHA-256 Checksum (optional)<input name="sha256" maxlength="128" value="' + esc(current.sha256 || "") + '" placeholder="Optional SHA-256 hex digest"></label>' +
      '<label>Permissions (comma-separated)<input name="permissions" value="' + esc(perms) + '" placeholder="Network access, Camera"></label>' +
      '<label>Tags (comma-separated)<input name="tags" value="' + esc(tags) + '" placeholder="Offline, Utility"></label>' +
      '<label>Short Description<input name="shortDescription" maxlength="140" value="' + esc(current.shortDescription || "") + '"></label>' +
      '<label>Full Description<textarea name="description" rows="3" maxlength="1200">' + esc(current.description || "") + '</textarea></label>' +
      '<label>What\'s New (Release Notes)<textarea name="whatsNew" rows="2" maxlength="400">' + esc(current.whatsNew || "") + '</textarea></label>' +
      '<div class="ad-checks">' +
        '<label class="ad-check"><input type="checkbox" name="verified"' + (current.verified !== false ? " checked" : "") + '> Verified Official APK</label>' +
        '<label class="ad-check"><input type="checkbox" name="published"' + (current.published !== false ? " checked" : "") + '> Published in Store</label>' +
      '</div>' +
      '<div class="ad-form__actions">' +
        '<button type="submit" class="btn-block" id="ad-app-save">Save &amp; Publish</button>' +
        (!isNew ? '<button type="button" class="btn-block is-alt is-danger-btn" data-action="admin-delete-app" data-id="' + esc(current.id) + '">Unpublish / Remove</button>' : '') +
      '</div>' +
    '</form>';

    return selector + form;
  }

  function noticesHtml() {
    var n = (P.notices && P.notices.main) || { title: "", description: "", enabled: false };
    var sp = (P.sponsors && P.sponsors.promo) || { title: "", text: "", url: "", placement: "home-top", enabled: false };
    return '<form class="ac-page-card ad-form" id="ad-notice-form">' +
        '<h3>Store Notice Banner</h3>' +
        '<label>Title<input name="title" maxlength="80" value="' + esc(n.title || "") + '" placeholder="Store update or announcement"></label>' +
        '<label>Description<textarea name="description" rows="2" maxlength="240">' + esc(n.description || "") + '</textarea></label>' +
        '<label class="ad-check"><input type="checkbox" name="enabled"' + (n.enabled ? " checked" : "") + '> Show notice on Apps home</label>' +
        '<button type="submit" class="btn-block">Save Notice</button>' +
      '</form>' +
      '<form class="ac-page-card ad-form" id="ad-sponsor-form">' +
        '<h3>Featured Sponsor / Promo Card</h3>' +
        '<label>Title<input name="title" maxlength="60" value="' + esc(sp.title || "") + '"></label>' +
        '<label>Subtitle<input name="text" maxlength="120" value="' + esc(sp.text || "") + '"></label>' +
        '<label>Destination URL (HTTPS)<input name="url" type="url" value="' + esc(sp.url || "") + '" placeholder="https://..."></label>' +
        '<label>Placement<select name="placement"><option value="home-top"' + (sp.placement !== "preview" ? " selected" : "") + '>Apps Home</option><option value="preview"' + (sp.placement === "preview" ? " selected" : "") + '>App Preview Sidebar</option></select></label>' +
        '<label class="ad-check"><input type="checkbox" name="enabled"' + (sp.enabled ? " checked" : "") + '> Enable sponsor card</label>' +
        '<button type="submit" class="btn-block">Save Sponsor</button>' +
      '</form>';
  }

  function reviewsHtml() {
    var list = P.apps || [];
    if (!reviewAppId && list.length) reviewAppId = list[0].id;
    var options = list.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === reviewAppId ? " selected" : "") + '>' + esc(a.name) + '</option>';
    }).join("");

    var rowsHtml = adminReviews.length
      ? adminReviews.map(function (r) {
          var repCount = adminReports[r.id] ? Object.keys(adminReports[r.id]).length : 0;
          return '<div class="ad-rev-row">' +
            '<div class="ad-rev-head"><b>' + esc(r.name || "User") + '</b><span>' + esc(String(r.stars || 0)) + ' ★</span>' +
              (repCount ? '<span class="ad-report-pill">' + repCount + ' report(s)</span>' : '') + '</div>' +
            '<p>' + esc(r.text || "(Rating only)") + '</p>' +
            (r.reply && r.reply.text ? '<div class="rv-reply"><b>Developer response</b><p>' + esc(r.reply.text) + '</p></div>' : '') +
            '<div class="ad-rev-tools">' +
              '<input type="text" class="ad-reply-input" id="ad-reply-' + esc(r.id) + '" maxlength="300" placeholder="Write developer reply..." value="' + esc((r.reply && r.reply.text) || "") + '">' +
              '<button type="button" class="btn-sm" data-action="admin-reply" data-id="' + esc(r.id) + '">Reply</button>' +
              '<button type="button" class="btn-sm is-danger" data-action="admin-del-review" data-id="' + esc(r.id) + '">Delete</button>' +
            '</div>' +
          '</div>';
        }).join("")
      : '<p class="ac-muted">No reviews found for this app.</p>';

    return '<div class="ac-page-card ad-form">' +
      '<h3>Reviews &amp; Reports Moderation</h3>' +
      '<label>Select App<select id="ad-rev-app">' + options + '</select></label>' +
      '<div class="ad-rev-list">' + rowsHtml + '</div>' +
    '</div>';
  }

  function brandingHtml() {
    var s = P.config.site || {};
    return '<form class="ac-page-card ad-form" id="ad-brand-form">' +
      '<h3>Store Branding &amp; Theme</h3>' +
      '<label>Store Name<input name="name" maxlength="30" value="' + esc(s.name || "PleyApp") + '"></label>' +
      '<label>Store Version<input name="version" maxlength="20" value="' + esc(s.version || "1.0.0") + '"></label>' +
      '<label>Primary Accent (Hex)<input name="accent" pattern="#[0-9a-fA-F]{6}" value="' + esc(s.accent || "#0b57d0") + '"></label>' +
      '<label>Secondary Accent (Hex)<input name="accentEnd" pattern="#[0-9a-fA-F]{6}" value="' + esc(s.accentEnd || "#4285f4") + '"></label>' +
      '<button type="submit" class="btn-block">Save Branding</button>' +
    '</form>';
  }

  function loadReviewsForAdmin() {
    if (!verifiedAdminSession) return;
    if (stopAdminReviews) { stopAdminReviews(); stopAdminReviews = null; }
    if (!reviewAppId) return;
    stopAdminReviews = P.live.listReviews(reviewAppId, function (rows) {
      adminReviews = rows || [];
      if (isOpen() && verifiedAdminSession && activeTab === "reviews") renderDashboard();
    });
    P.live.adminListReports(reviewAppId).then(function (rep) {
      adminReports = rep || {};
      if (isOpen() && verifiedAdminSession && activeTab === "reviews") renderDashboard();
    });
  }

  function bindForms() {
    var appForm = document.getElementById("ad-app-form");
    if (appForm) {
      appForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(appForm);
        var id = String(fd.get("id") || "").trim().toLowerCase();
        var name = String(fd.get("name") || "").trim();
        if (!id || !/^[a-z0-9_-]+$/.test(id) || !name) {
          ui.toast("Enter a valid lowercase ID and Name.");
          return;
        }
        var existing = P.find(id) || {};
        var prevReleases = Array.isArray(existing.releases) ? existing.releases.slice() : [];
        var ver = String(fd.get("version") || "").trim();
        var rawDlUrl = String(fd.get("downloadUrl") || "").trim();
        var safeDlUrl = rawDlUrl ? (ui.safeUrl(rawDlUrl, false) || null) : null;
        var rawIcon = String(fd.get("iconUrl") || "").trim();
        var safeIcon = rawIcon ? (ui.assetUrl(rawIcon) ? rawIcon : null) : null;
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
          iconUrl: safeIcon,
          sha256: String(fd.get("sha256") || "").trim() || null,
          permissions: String(fd.get("permissions") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
          tags: String(fd.get("tags") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
          shortDescription: String(fd.get("shortDescription") || "").trim(),
          description: String(fd.get("description") || "").trim(),
          whatsNew: whatsNew || null,
          screenshots: Array.isArray(existing.screenshots) ? existing.screenshots : [],
          releases: prevReleases.slice(0, 10),
          verified: appForm.querySelector('[name="verified"]').checked,
          published: appForm.querySelector('[name="published"]').checked,
          deleted: false
        };
        P.live.adminSaveApp(id, payload).then(function () {
          editingId = id;
          ui.toast("App saved & published");
        }).catch(function (err) {
          ui.toast((err && err.message) || "Permission denied saving app");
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
        P.live.adminSaveNotice("main", {
          title: String(fd.get("title") || "").trim(),
          description: String(fd.get("description") || "").trim(),
          enabled: noticeForm.querySelector('[name="enabled"]').checked
        }).then(function () { ui.toast("Notice updated"); })
          .catch(function (err) { ui.toast((err && err.message) || "Failed to save notice"); });
      });
    }

    var sponsorForm = document.getElementById("ad-sponsor-form");
    if (sponsorForm) {
      sponsorForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        var fd = new FormData(sponsorForm);
        var url = String(fd.get("url") || "").trim();
        P.live.adminSaveSponsor("promo", {
          title: String(fd.get("title") || "").trim(),
          text: String(fd.get("text") || "").trim(),
          url: url ? (ui.safeUrl(url, false) || "") : "",
          placement: fd.get("placement") === "preview" ? "preview" : "home-top",
          enabled: sponsorForm.querySelector('[name="enabled"]').checked
        }).then(function () { ui.toast("Sponsor banner saved"); })
          .catch(function (err) { ui.toast((err && err.message) || "Failed to save sponsor"); });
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
        P.live.adminSaveSite({
          name: String(fd.get("name") || "PleyApp").trim(),
          version: String(fd.get("version") || "1.0.0").trim(),
          accent: acc,
          accentEnd: accEnd
        }).then(function () { ui.toast("Branding updated"); })
          .catch(function (err) { ui.toast((err && err.message) || "Failed to update branding"); });
      });
    }

    var revSelect = document.getElementById("ad-rev-app");
    if (revSelect) {
      revSelect.addEventListener("change", function () {
        resetIdleTimer();
        reviewAppId = revSelect.value;
        loadReviewsForAdmin();
      });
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
    shell("Studio Admin", '<div class="ac-page-card ad-gate"><p class="ac-muted">Verifying studio authorization…</p></div>', false);
    P.live.checkAdminAccess(true).then(function (ok) {
      if (seq !== renderSeq || !isRoute(location.pathname)) return;
      if (!P.live.isMember()) {
        renderLoginGate("Sign in with an authorized studio account to unlock PleyApp Admin.", false);
        return;
      }
      if (!ok) {
        var cur = P.live.currentUser();
        var msg = (cur && cur.emailVerified === false)
          ? "Please verify your studio email address before accessing PleyApp Admin."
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
        activeTab = value || "catalog";
        renderDashboard();
        if (activeTab === "reviews") loadReviewsForAdmin();
        break;
      case "admin-pick-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        editingId = id;
        renderDashboard();
        break;
      case "admin-new-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        editingId = "__new__";
        renderDashboard();
        break;
      case "admin-delete-app":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        if (id) {
          P.live.adminDeleteApp(id).then(function () {
            editingId = null;
            ui.toast("App removed from live store");
            renderDashboard();
          }).catch(function (e) { ui.toast((e && e.message) || "Delete failed"); });
        }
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
      case "admin-del-review":
        if (!verifiedAdminSession) return;
        resetIdleTimer();
        if (reviewAppId && id) {
          P.live.adminDeleteReview(reviewAppId, id).then(function () {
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
    open: open,
    close: close,
    handle: handle
  };
})();
