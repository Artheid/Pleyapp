/* PleyApp account pages, native Profile tab and authentication. */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, esc = ui.esc;
  var user = null, cloudSaved = [], stopSaved = null;
  var mode = "signin", localImport = [], pendingAction = null, pendingIntent = null, returnPath = "/";
  var accountPaths = ["/account/", "/account/login/", "/account/signup/", "/account/reset/", "/account/settings/", "/account/reviews/", "/privacy/", "/about/", "/data-safety/"];

  function member() { return P.live.isMember(); }
  function isAdmin() {
    if (!member() || !user || !user.email) return false;
    var list = (P.config && P.config.site && P.config.site.adminEmails) || ["artheidstudio@gmail.com"];
    return list.indexOf(String(user.email).toLowerCase()) !== -1 && user.emailVerified === true;
  }

  function avatar(u, size) {
    var cls = "ac-avatar" + (size ? " ac-avatar--" + size : "");
    var src = u && u.photoURL ? (ui.safeUrl ? ui.safeUrl(u.photoURL, true) : u.photoURL) : "";
    if (src) {
      return '<img class="' + cls + '" src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">';
    }
    var initial = (u && (u.displayName || u.email) || "G").trim().charAt(0).toUpperCase() || "G";
    return '<span class="' + cls + ' ac-avatar--blank">' + esc(initial) + '</span>';
  }

  function navAvatarHtml() {
    if (!member() || !user) return P.art.tabIcon("profile");
    var src = user.photoURL ? (ui.safeUrl ? ui.safeUrl(user.photoURL, true) : user.photoURL) : "";
    if (src) {
      return '<img class="tab__av" src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">';
    }
    var initial = (user.displayName || user.email || "U").trim().charAt(0).toUpperCase() || "U";
    return '<span class="tab__av tab__av--blank">' + esc(initial) + '</span>';
  }

  function normalizePath(path) {
    path = String(path || "/").split("?")[0].split("#")[0];
    if (path !== "/" && path.charAt(path.length - 1) !== "/") path += "/";
    return path;
  }
  function isAccountPath(path) { return accountPaths.indexOf(normalizePath(path)) !== -1; }

  function navigate(path, replace) {
    path = normalizePath(path);
    if (path !== "/" && !isAccountPath(path)) return;
    if (replace) history.replaceState({ pleyAccount: true }, "", path);
    else if (location.pathname !== path) history.pushState({ pleyAccount: true, from: location.pathname }, "", path);
    renderRoute(path);
    window.scrollTo(0, 0);
  }

  function back() {
    if (history.state && history.state.pleyAccount) history.back();
    else { history.replaceState({ pleyHome: true }, "", "/"); renderRoute("/"); if (P.syncRoute) P.syncRoute(); }
  }

  function pageEl() { return document.getElementById("account-page"); }
  var savedScrollY = 0;

  function setPage(title, body) {
    var el = pageEl();
    if (!el) return;
    if (!document.body.classList.contains("account-open")) {
      savedScrollY = window.scrollY || 0;
    }
    el.innerHTML = '<div class="ac-page"><header class="ac-page__top"><button class="icon-btn" type="button" data-action="account-back" aria-label="Back">' + P.art.uiIcon("back") + '</button><h1>' + esc(title) + '</h1><span></span></header><div class="ac-page__body">' + body + '</div></div>';
    document.body.classList.add("account-open");
    el.classList.add("is-open");
    el.scrollTop = 0;
    ui.lockScroll(false);
    document.title = title + " - " + (P.config.site.name || "PleyApp");
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = location.origin + location.pathname;
  }

  function clearPage() {
    var el = pageEl();
    var wasOpen = document.body.classList.contains("account-open");
    if (el) { el.classList.remove("is-open"); el.innerHTML = ""; }
    document.body.classList.remove("account-open");
    if (wasOpen) {
      document.title = (P.config.site.name || "PleyApp") + " – Android Apps & Tools Directory";
      var canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.href = location.origin + "/";
      if (savedScrollY) {
        requestAnimationFrame(function () { window.scrollTo(0, savedScrollY); });
      }
    }
  }

  function renderRoute(path) {
    path = normalizePath(path || location.pathname);
    if (!isAccountPath(path)) { clearPage(); return false; }
    if (path === "/account/login/") renderAuthPage("signin");
    else if (path === "/account/signup/") renderAuthPage("signup");
    else if (path === "/account/reset/") renderAuthPage("reset");
    else if (path === "/account/settings/") renderSettings();
    else if (path === "/account/reviews/") renderMyReviews();
    else if (path === "/privacy/") renderInfo("privacy");
    else if (path === "/about/") renderInfo("about");
    else if (path === "/data-safety/") renderInfo("safety");
    else renderProfilePage();
    return true;
  }

  function readStoredPending() {
    try {
      var intent = JSON.parse(sessionStorage.getItem("pley.pendingIntent") || "null");
      var path = sessionStorage.getItem("pley.pendingReturnPath") || "";
      return { intent: intent, path: path };
    } catch (e) { return { intent: null, path: "" }; }
  }

  function clearStoredPending() {
    try { sessionStorage.removeItem("pley.pendingIntent"); sessionStorage.removeItem("pley.pendingReturnPath"); } catch (e) { /* ignore */ }
  }

  function completePendingAction() {
    var stored = readStoredPending();
    var action = pendingAction;
    var intent = pendingIntent || stored.intent;
    var path = (returnPath && returnPath !== "/") ? returnPath : (stored.path || returnPath || "/");
    if (!action && !intent) return;
    pendingAction = null;
    pendingIntent = null;
    returnPath = "/";
    clearStoredPending();
    setTimeout(function () {
      history.replaceState({ pleyReturn: true }, "", path);
      if (P.syncRoute) P.syncRoute();
      if (action) action();
      else if (intent && intent.type === "favorite" && P.actions) P.actions.toggleFavorite(intent.id);
      else if (intent && intent.type === "reviewWrite" && P.reviews) P.reviews.handle("rv-write", null, String(intent.stars || 5));
    }, 120);
  }

  function onAuthChanged(u) {
    var wasMember = !!(user && !user.isAnonymous);
    user = u || null;
    if (u && !u.isAnonymous && P.live.checkAccountStatus) {
      P.live.checkAccountStatus(u.uid).catch(function (e) { ui.toast(e.message || "Account disabled"); });
    }
    if (stopSaved) { stopSaved(); stopSaved = null; }
    if (u && !u.isAnonymous) {
      var storedPendingLocal = [];
      try { storedPendingLocal = JSON.parse(localStorage.getItem("pley.pendingLocalFavorites") || "[]"); } catch (e) { storedPendingLocal = []; }
      var oldLocal = Array.from(new Set(P.store.favorites().concat(Array.isArray(storedPendingLocal) ? storedPendingLocal : [])));
      var autoMerged = false;
      stopSaved = P.live.watchSaved(function (ids) {
        cloudSaved = ids.filter(function (id) { return !!P.find(id); });
        localImport = oldLocal.filter(function (id) { return ids.indexOf(id) < 0 && !!P.find(id); });
        if (localImport.length && !autoMerged) {
          autoMerged = true;
          var toMerge = localImport.slice();
          P.live.importLocalSaved(toMerge).then(function () {
            localImport = [];
            try { localStorage.removeItem("pley.pendingLocalFavorites"); } catch (e) {}
            ui.toast("Synced " + toMerge.length + " saved app" + (toMerge.length === 1 ? "" : "s"));
          }).catch(function () {
            try { localStorage.setItem("pley.pendingLocalFavorites", JSON.stringify(localImport)); } catch (e) {}
          });
        } else {
          try {
            if (localImport.length) localStorage.setItem("pley.pendingLocalFavorites", JSON.stringify(localImport));
            else localStorage.removeItem("pley.pendingLocalFavorites");
          } catch (e) { /* storage optional */ }
        }
        P.store.setCloudFavorites(cloudSaved);
        renderTop();
        P.refresh();
        if (location.pathname === "/account/" && isAccountPath(location.pathname)) renderProfilePage();
      });
    } else {
      cloudSaved = [];
      if (wasMember) P.store.setCloudFavorites([]);
    }
    renderTop();
    P.refresh();
    if (P.admin && P.admin.isRoute(location.pathname)) {
      if (!(u && u.isAnonymous && document.getElementById("ad-login-form"))) {
        P.admin.renderRoute(location.pathname);
      }
    } else if (u && !u.isAnonymous) {
      var stored = readStoredPending();
      if (pendingAction || pendingIntent || stored.intent) completePendingAction();
      else if (location.pathname === "/account/login/" || location.pathname === "/account/signup/") {
        if (P.setTab) P.setTab("profile");
        else navigate("/account/", true);
      }
    }
  }

  function renderTop() {
    if (P.buildTabbar) P.buildTabbar();
  }

  function currentTheme() {
    var theme = "auto";
    try { theme = localStorage.getItem("pley.theme") || "auto"; } catch (e) { /* ignore */ }
    return theme;
  }

  // Native Profile tab rendered inside #main
  function renderTab() {
    var main = document.getElementById("main");
    if (!main) return;
    var signedIn = member();
    var theme = currentTheme();
    var localCount = localImport.length;
    var savedApps = P.apps.filter(function (a) { return P.store.isFavorite(a.id); });

    var heroCard = signedIn
      ? '<div class="ac-page-card ac-profile-card">' +
          avatar(user, "large") +
          '<h2>' + esc(user.displayName || "PleyApp user") + '</h2>' +
          '<p>' + esc(user.email || "") + '</p>' +
          '<span class="ac-status-pill">Signed in</span>' +
        '</div>'
      : '<div class="ac-page-card ac-profile-card">' +
          avatar(null, "large") +
          '<h2>Guest</h2>' +
          '<p>Sign in to sync saved apps and post reviews across your devices.</p>' +
          '<button type="button" class="btn-block profile-signin-btn" data-action="account-signin">Sign in / Create account</button>' +
        '</div>';

    var savedCard = '<div class="ac-page-card" id="profile-saved">' +
      '<div class="profile-sec-head"><h3>Saved apps</h3><span class="section__count">' + savedApps.length + '</span></div>' +
      (signedIn && localCount ? '<button type="button" class="ac-page-row" data-action="account-import"><span><b>Import saved apps from this device</b><small>' + localCount + ' local saved app(s) ready to sync</small></span><strong>›</strong></button>' : '') +
      (savedApps.length
        ? ui.appListHtml(savedApps)
        : '<div class="ac-empty"><b>' + esc(ui.t("emptySaved")) + '</b><p>Tap the heart icon on any app to save it here.</p>' +
          '<button type="button" class="btn-pill empty__reset" data-action="tab" data-value="apps">Browse Apps</button></div>') +
    '</div>';

    var updates = P.store.getUpdates ? P.store.getUpdates(P.apps) : [];
    var updatesCard = updates.length
      ? '<div class="ac-page-card updates-card">' +
          '<div class="profile-sec-head"><h3>App updates available (' + updates.length + ')</h3>' +
            '<button type="button" class="btn-sm is-alt" data-action="mark-updates-seen">Mark seen</button></div>' +
          updates.map(function (u) {
            return '<div class="app-row" data-action="open-app" data-id="' + esc(u.app.id) + '">' +
              P.art.appIcon(u.app, 48) +
              '<div class="app-row__text"><b>' + esc(u.app.name) + '</b>' +
                '<small>Updated: ' + esc(u.previousVersion) + ' → ' + esc(u.currentVersion) + '</small></div>' +
              ui.primaryLink(u.app, "btn-pill") +
            '</div>';
          }).join("") +
        '</div>'
      : '';

    var pwaRow = (P.pwa && P.pwa.profileCardHtml) ? P.pwa.profileCardHtml() : '';

    var adminCard = isAdmin()
      ? '<div class="ac-page-card"><h3>Studio Admin</h3>' +
          '<button type="button" class="ac-page-row" data-action="admin-open"><span><b>Open Studio Admin Panel</b><small>Manage apps, notices, banners &amp; review replies</small></span><strong>›</strong></button>' +
        '</div>'
      : '';

    var accountCard = '<div class="ac-page-card"><h3>Account &amp; Preferences</h3>' +
      '<label class="ac-setting profile-theme-row"><span><b>Theme</b><small>System default, Light, or Dark mode</small></span>' +
        '<select id="ac-theme-nav" aria-label="Theme">' +
          '<option value="auto"' + (theme === "auto" ? " selected" : "") + '>System default</option>' +
          '<option value="light"' + (theme === "light" ? " selected" : "") + '>Light</option>' +
          '<option value="dark"' + (theme === "dark" ? " selected" : "") + '>Dark</option>' +
        '</select>' +
      '</label>' +
      pwaRow +
      (signedIn
        ? '<button type="button" class="ac-page-row" data-action="account-reviews"><span><b>My reviews</b><small>View ratings and reviews you have posted</small></span><strong>›</strong></button>' +
          '<button type="button" class="ac-page-row" data-action="account-settings"><span><b>Account settings</b><small>Preferences and account details</small></span><strong>›</strong></button>'
        : '') +
    '</div>';

    var siteCfg = (P.config && P.config.site) || {};
    var supportUrl = ui.safeUrl(siteCfg.supportUrl || "https://support.artheid.workers.dev/", false);
    var ytUrl = ui.safeUrl(siteCfg.youtubeUrl || "https://www.youtube.com/@ArtheidStudio", false);
    var tgUrl = ui.safeUrl(siteCfg.telegramUrl || "https://t.me/artheidstudio", false);
    var siteEmail = siteCfg.email || "artheidstudio@gmail.com";

    var supportCard = '<div class="ac-page-card"><h3>Support &amp; Community</h3>' +
      (supportUrl ? '<a class="ac-page-row" href="' + esc(supportUrl) + '" target="_blank" rel="noopener noreferrer"><span><b>Support Portal</b><small>Get help, report issues, or request support</small></span><strong>›</strong></a>' : '') +
      (ytUrl ? '<a class="ac-page-row" href="' + esc(ytUrl) + '" target="_blank" rel="noopener noreferrer"><span><b>YouTube · Artheid Studio</b><small>App previews, release updates &amp; tutorials</small></span><strong>›</strong></a>' : '') +
      (tgUrl ? '<a class="ac-page-row" href="' + esc(tgUrl) + '" target="_blank" rel="noopener noreferrer"><span><b>Telegram Community</b><small>Join updates &amp; community chat</small></span><strong>›</strong></a>' : '') +
      '<a class="ac-page-row" href="mailto:' + esc(siteEmail) + '"><span><b>Contact Email</b><small>' + esc(siteEmail) + '</small></span><strong>›</strong></a>' +
    '</div>';

    var infoCard = '<div class="ac-page-card"><h3>Information &amp; Legal</h3>' +
      '<a class="ac-page-row" href="/privacy/" data-action="account-privacy"><span><b>Privacy policy</b><small>How PleyApp handles information</small></span><strong>›</strong></a>' +
      '<a class="ac-page-row" href="/data-safety/" data-action="account-data-safety"><span><b>Data safety</b><small>Data categories and user controls</small></span><strong>›</strong></a>' +
      '<a class="ac-page-row" href="/about/" data-action="account-about"><span><b>About PleyApp</b><small>Directory version &amp; developer info</small></span><strong>›</strong></a>' +
      '<p class="profile-copy">© ' + new Date().getFullYear() + ' ' + esc(siteCfg.developer || "Artheid Studio") + ' · v' + esc(siteCfg.version || "1.0.0") + '</p>' +
    '</div>';

    var actionsCard = signedIn
      ? '<div class="ac-page-card ac-account-actions">' +
          '<button type="button" class="btn-block is-alt" data-action="account-signout">Sign out</button>' +
          '<button type="button" class="ac-danger-link" data-action="account-delete">Delete account</button>' +
        '</div>'
      : '';

    main.innerHTML = '<section class="profile-tab" aria-label="Profile and settings">' +
      heroCard + updatesCard + adminCard + savedCard + accountCard + supportCard + infoCard + actionsCard +
    '</section>';

    var themeSelect = document.getElementById("ac-theme-nav");
    if (themeSelect) {
      themeSelect.addEventListener("change", function () { applyTheme(themeSelect.value); });
    }
  }

  function authHtml() {
    var title = mode === "signup" ? "Create your account" : mode === "reset" ? "Reset password" : "Sign in to PleyApp";
    var description = mode === "signup" ? "Save apps and write reviews across your devices." : mode === "reset" ? "We will email you a password reset link." : "Sign in to save apps and share your app reviews.";
    return '<div class="ac-auth-card"><div class="ac-auth-mark">' + P.art.logo(48) + '</div><h2>' + title + '</h2><p class="ac-muted">' + description + '</p>' +
      (mode === "signin" ? '<button class="ac-google" data-action="account-google" type="button"><span class="ac-google__g">G</span>Continue with Google</button><div class="ac-divider"><span>or continue with email</span></div>' : '') +
      '<form id="ac-form" novalidate>' +
      (mode === "signup" ? '<label>Display name<input id="ac-name" name="name" type="text" maxlength="40" autocomplete="name" placeholder="Your name"></label>' : '') +
      '<label>Email address<input id="ac-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="name@example.com"></label>' +
      (mode === "reset" ? '' : '<label>Password<input id="ac-password" name="password" type="password" required minlength="6" autocomplete="' + (mode === "signup" ? 'new-password' : 'current-password') + '" placeholder="At least 6 characters"></label>') +
      '<p class="ac-error" id="ac-error" role="alert" aria-live="polite"></p>' +
      '<button class="btn-block ac-submit" id="ac-submit" type="submit">' + (mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in") + '</button>' +
      '</form><div class="ac-links">' + (mode === "signin" ? '<button type="button" data-action="account-reset">Forgot password?</button><button type="button" data-action="account-signup">Create account</button>' : '<button type="button" data-action="account-back-signin">Back to sign in</button>') + '</div></div>';
  }

  function renderAuthPage(nextMode) {
    mode = nextMode;
    setPage(mode === "signup" ? "Create account" : mode === "reset" ? "Reset password" : "Sign in", authHtml());
  }

  function authError(message) {
    var el = document.getElementById("ac-error");
    if (el) el.textContent = message;
  }

  function submitAuth(e) {
    if (e) e.preventDefault();
    var emailEl = document.getElementById("ac-email"), passEl = document.getElementById("ac-password"), nameEl = document.getElementById("ac-name");
    var email = emailEl ? emailEl.value.trim() : "", pass = passEl ? passEl.value : "", name = nameEl ? nameEl.value.trim() : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { authError("Enter a valid email address."); return; }
    if (mode !== "reset" && pass.length < 6) { authError("Password must be at least 6 characters."); return; }
    var button = document.getElementById("ac-submit");
    if (button) { button.disabled = true; button.textContent = "Please wait…"; }
    var requestedMode = mode;
    var storedPending = readStoredPending();
    var continuingPendingAction = !!pendingAction || !!pendingIntent || !!storedPending.intent;
    var job = requestedMode === "signup" ? P.live.createEmail(email, pass, name) : requestedMode === "reset" ? P.live.resetPassword(email) : P.live.signInEmail(email, pass);
    job.then(function () {
      if (requestedMode === "reset") { authError("Password reset email sent. Check your inbox."); if (button) { button.disabled = false; button.textContent = "Send reset link"; } return; }
      ui.toast(requestedMode === "signup" ? "Account created" : "Welcome back");
      if (!continuingPendingAction) {
        if (P.setTab) P.setTab("profile");
        else navigate("/account/", true);
      }
    }).catch(function (err) {
      var code = err && err.code;
      var message = code === "auth/invalid-email" ? "Enter a valid email address." :
        code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential" ? "Email or password is incorrect." :
        code === "auth/email-already-in-use" ? "This email is already registered." :
        code === "auth/weak-password" ? "Choose a stronger password with at least 6 characters." :
        code === "auth/too-many-requests" ? "Too many attempts. Please try again later." : (err.message || "Could not continue. Please try again.");
      authError(message);
      if (button) { button.disabled = false; button.textContent = requestedMode === "signup" ? "Create account" : "Sign in"; }
    });
  }

  function renderProfilePage() {
    if (!member()) {
      setPage("Your account", '<div class="ac-page-card ac-profile-card">' + avatar(null, "large") + '<h2>Welcome to PleyApp</h2><p>Sign in to save apps and manage your reviews across devices.</p><button class="btn-block" data-action="account-signin">Sign in / Create account</button></div>');
      return;
    }
    var localCount = localImport.length;
    setPage("Your account", '<div class="ac-page-card ac-profile-card">' + avatar(user, "large") + '<h2>' + esc(user.displayName || "PleyApp user") + '</h2><p>' + esc(user.email || "") + '</p><span class="ac-status-pill">Signed in</span></div>' +
      '<div class="ac-page-card"><h3>Account</h3>' +
      '<button class="ac-page-row" data-action="account-reviews"><span><b>My reviews</b><small>View ratings and reviews you have posted</small></span><strong>›</strong></button>' +
      '<button class="ac-page-row" data-action="account-saved"><span><b>Saved apps</b><small>' + cloudSaved.length + ' saved app(s)</small></span><strong>›</strong></button>' +
      (localCount ? '<button class="ac-page-row" data-action="account-import"><span><b>Import saved apps from this device</b><small>' + localCount + ' local saved app(s) not in your account</small></span><strong>›</strong></button>' : '') +
      '<button class="ac-page-row" data-action="account-settings"><span><b>Settings</b><small>Appearance and account preferences</small></span><strong>›</strong></button></div>' +
      '<div class="ac-page-card"><h3>Support &amp; Information</h3>' +
      '<a class="ac-page-row" href="https://support.artheid.workers.dev/" target="_blank" rel="noopener noreferrer"><span><b>Support Portal</b><small>Help center &amp; support requests</small></span><strong>›</strong></a>' +
      '<button class="ac-page-row" data-action="account-privacy"><span><b>Privacy policy</b><small>How PleyApp handles information</small></span><strong>›</strong></button>' +
      '<button class="ac-page-row" data-action="account-data-safety"><span><b>Data safety</b><small>Data categories and account controls</small></span><strong>›</strong></button>' +
      '<button class="ac-page-row" data-action="account-about"><span><b>About PleyApp</b><small>Product and developer information</small></span><strong>›</strong></button></div>' +
      '<div class="ac-page-card ac-account-actions"><button class="btn-block is-alt" data-action="account-signout">Sign out</button><button class="ac-danger-link" data-action="account-delete">Delete account</button></div>');
  }

  function syncThemeMeta(modeValue) {
    var osDark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = modeValue === "dark" || (modeValue === "auto" && osDark);
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", isDark ? "#111820" : "#ffffff");
    var appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleMeta) appleMeta.setAttribute("content", isDark ? "black-translucent" : "default");
  }

  function applyTheme(value) {
    var modeVal = (value === "light" || value === "dark") ? value : "auto";
    if (modeVal === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", modeVal);
    try { localStorage.setItem("pley.theme", modeVal); } catch (e) { /* storage unavailable */ }
    syncThemeMeta(modeVal);
    var navSelect = document.getElementById("ac-theme-nav");
    if (navSelect && navSelect.value !== modeVal) navSelect.value = modeVal;
    var pageSelect = document.getElementById("ac-theme");
    if (pageSelect && pageSelect.value !== modeVal) pageSelect.value = modeVal;
  }

  if (window.matchMedia) {
    var mq = matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) {
      mq.addEventListener("change", function () {
        if (currentTheme() === "auto") syncThemeMeta("auto");
      });
    }
  }

  function renderSettings() {
    var theme = currentTheme();
    setPage("Settings", '<div class="ac-page-card"><h3>Appearance</h3><label class="ac-setting"><span><b>Theme</b><small>Choose how PleyApp looks on this device.</small></span><select id="ac-theme"><option value="auto"' + (theme === "auto" ? " selected" : "") + '>System default</option><option value="light"' + (theme === "light" ? " selected" : "") + '>Light</option><option value="dark"' + (theme === "dark" ? " selected" : "") + '>Dark</option></select></label></div>' +
      '<div class="ac-page-card"><h3>Account</h3><p class="ac-muted">' + (member() ? 'Signed in as ' + esc(user.email || "your account") + '.' : 'You are browsing as a guest.') + '</p>' + (member() ? '<button class="ac-page-row" data-action="account-profile"><span><b>Account profile</b><small>Manage your PleyApp account</small></span><strong>›</strong></button>' : '<button class="btn-block" data-action="account-signin">Sign in</button>') + '</div>');
    var select = document.getElementById("ac-theme");
    if (select) select.addEventListener("change", function () { applyTheme(select.value); });
  }

  function renderInfo(which) {
    var title = which === "privacy" ? "Privacy policy" : which === "safety" ? "Data safety" : "About PleyApp";
    var body;
    if (which === "privacy") {
      body = '<div class="ac-legal"><p><b>Last updated: 26 November 2026</b></p><p>PleyApp is an app and games discovery platform operated by Artheid Studio. This page explains the information used by the website.</p><h3>Information you provide</h3><p>When you create an account or sign in, Firebase Authentication processes your email address and, depending on the sign-in provider, your display name and profile photo. Saved apps and reviews are associated with your account.</p><h3>Usage information</h3><p>PleyApp records app detail views and download-button selections, and may store review ratings, review text, helpful votes and reports so these features work. A download-button selection does not confirm that an app was installed.</p><h3>Advertising &amp; Cookies</h3><p>PleyApp may display advertisements served by third-party networks such as Google AdSense, which may use cookies or web beacons to serve relevant ads. You can manage personalized ad settings through Google Ad Settings.</p><h3>Storage and service providers</h3><p>Account, saved-app, review and usage data are stored using Firebase services configured for PleyApp. The website may store recent searches, recently opened apps, theme preferences and guest saved apps in your browser storage.</p><h3>Your choices</h3><p>You can browse without creating an account. Account holders can manage saved apps and reviews and request account deletion from the profile area. Some technical records may remain where required to operate, secure or comply with applicable obligations.</p><h3>Contact</h3><p>For privacy questions, contact Artheid Studio at <a href="mailto:artheidstudio@gmail.com">artheidstudio@gmail.com</a>.</p><p>This notice describes the current website behavior and may be updated as features change.</p></div>';
    } else if (which === "safety") {
      body = '<div class="ac-legal"><p>PleyApp uses the following data to provide its features:</p><h3>Account information</h3><p>Email address, display name and profile image when supplied by your sign-in provider.</p><h3>App activity</h3><p>App detail views and download-button selections are counted for public app statistics. These events do not prove an app was installed.</p><h3>User content</h3><p>Saved app selections, ratings, reviews, helpful votes and review reports are stored to support community features.</p><h3>Device storage</h3><p>Recent searches, recently opened apps, theme preference and guest saved apps may remain in local browser storage.</p><h3>Controls</h3><p>You can browse as a guest, manage saved apps and reviews while signed in, and request account deletion from your account page. Helpful votes are available to guests and do not require account sign-in.</p></div>';
    } else {
      body = '<div class="ac-legal"><div class="ac-about-mark">' + P.art.logo(64) + '</div><p><b>PleyApp</b> is an app and games directory developed by Artheid Studio.</p><p>Discover apps, view details and screenshots, compare ratings, read reviews and save apps to your account.</p><p>Version ' + esc(P.config.site.version || "1.0.0") + '</p><h3>Developer &amp; Support</h3><p>Artheid Studio<br>Independent software studio</p><p><a href="https://support.artheid.workers.dev/" target="_blank" rel="noopener noreferrer">Support Portal</a> · <a href="mailto:artheidstudio@gmail.com">artheidstudio@gmail.com</a></p><h3>Social Media</h3><p><a href="https://www.youtube.com/@ArtheidStudio" target="_blank" rel="noopener noreferrer">YouTube</a> · <a href="https://t.me/artheidstudio" target="_blank" rel="noopener noreferrer">Telegram</a> · <a href="https://tiktok.com/@artheidstudio" target="_blank" rel="noopener noreferrer">TikTok</a></p></div>';
    }
    setPage(title, '<div class="ac-page-card ac-info-card">' + body + '</div>');
  }

  function renderMyReviews() {
    if (!member()) { navigate("/account/login/", true); return; }
    setPage("My reviews", '<div class="ac-page-card"><p class="ac-muted">Loading your reviews…</p><div id="ac-my-reviews"></div></div>');
    P.live.getMyReviews().then(function (rows) {
      var host = document.getElementById("ac-my-reviews");
      if (!host) return;
      rows = rows || [];
      if (!rows.length) { host.innerHTML = '<div class="ac-empty"><b>No reviews yet</b><p>Your ratings and reviews will appear here.</p></div>'; return; }
      host.innerHTML = rows.map(function (r) {
        var app = P.find(r.appId);
        return '<button class="ac-review-row" data-action="open-app" data-id="' + esc(r.appId) + '">' +
          (app ? P.art.appIcon(app, 48) : '') + '<span><b>' + esc(app ? app.name : r.appId) + '</b><span class="ac-review-stars">' + esc(String(r.stars || 0)) + ' ★</span><small>' + esc(r.text || "Rating only") + '</small></span><strong>›</strong></button>';
      }).join("");
    }).catch(function () {
      var host = document.getElementById("ac-my-reviews");
      if (host) host.innerHTML = '<p class="ac-error">Could not load your reviews. Check your connection and try again.</p>';
    });
  }

  function importSaved() {
    if (!localImport.length) { ui.toast("No local saved apps to import"); return; }
    var ids = localImport.slice();
    P.live.importLocalSaved(ids).then(function () {
      cloudSaved = Array.from(new Set(cloudSaved.concat(ids)));
      localImport = [];
      try { localStorage.removeItem("pley.pendingLocalFavorites"); } catch (e) {}
      P.store.setCloudFavorites(cloudSaved);
      ui.toast("Saved apps imported");
      if (location.pathname === "/account/") renderProfilePage();
      P.refresh();
    }).catch(function () { ui.toast("Could not import saved apps"); });
  }

  function signOut() {
    P.live.signOut().then(function () {
      ui.toast("Signed out");
      if (isAccountPath(location.pathname)) navigate("/", true);
      if (P.syncRoute) P.syncRoute();
      P.refresh();
    }).catch(function () { ui.toast("Could not sign out. Try again."); });
  }

  function confirmDelete() {
    var current = P.live.currentUser();
    var providers = current && current.providerData ? current.providerData.map(function (p) { return p.providerId; }) : [];
    var needsPass = providers.indexOf("password") !== -1;
    ui.showSheet(
      '<form class="rv-confirm" id="ac-delete-form">' +
        '<h3>Delete account?</h3>' +
        '<p>This will permanently delete your PleyApp account, saved apps, reviews, and votes. This cannot be undone.</p>' +
        (needsPass ? '<div style="margin-top:12px"><input id="ac-delete-pass" type="password" autocomplete="current-password" placeholder="Enter your password to confirm" style="width:100%;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);color:var(--text)"></div>' : '') +
        '<p class="ac-error" id="ac-delete-err" style="margin-top:8px"></p>' +
        '<div class="rv-confirm__btns">' +
          '<button type="button" class="btn-sm is-alt" data-action="account-delete-cancel">Cancel</button>' +
          '<button type="submit" class="btn-sm is-danger" id="ac-delete-go">Delete</button>' +
        '</div>' +
      '</form>'
    );
    var form = document.getElementById("ac-delete-form");
    if (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var errEl = document.getElementById("ac-delete-err");
        var btn = document.getElementById("ac-delete-go");
        var passEl = document.getElementById("ac-delete-pass");
        var password = passEl ? passEl.value : null;
        if (needsPass && !password) {
          if (errEl) errEl.textContent = "Password is required to delete your account.";
          return;
        }
        if (btn) { btn.disabled = true; btn.textContent = "Deleting…"; }
        if (errEl) errEl.textContent = "";
        P.live.reauthenticateForDelete(password).then(function () {
          return P.live.deleteAccount();
        }).then(function () {
          ui.closeSheet();
          ui.toast("Account deleted");
          navigate("/", true);
          if (P.syncRoute) P.syncRoute();
        }).catch(function (e) {
          if (btn) { btn.disabled = false; btn.textContent = "Delete"; }
          var msg = e && e.code === "auth/wrong-password" ? "Password is incorrect." :
            e && e.code === "auth/popup-closed-by-user" ? "Deletion cancelled." :
            (e.message || "Account deletion could not be completed.");
          if (errEl) errEl.textContent = msg;
        });
      });
    }
  }

  function handle(action) {
    switch (action) {
      case "account-open":
        if (P.setTab) P.setTab("profile");
        else navigate("/account/");
        break;
      case "account-signin": navigate("/account/login/"); break;
      case "account-profile": navigate("/account/"); break;
      case "account-settings": navigate("/account/settings/"); break;
      case "account-privacy": navigate("/privacy/"); break;
      case "account-about": navigate("/about/"); break;
      case "account-data-safety": navigate("/data-safety/"); break;
      case "account-reviews": navigate("/account/reviews/"); break;
      case "account-saved":
        if (location.pathname !== "/") { history.pushState({ pleyHome: true }, "", "/"); if (P.syncRoute) P.syncRoute(); }
        if (P.setTab) P.setTab("profile");
        setTimeout(function () {
          var el = document.getElementById("profile-saved");
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
        break;
      case "account-back": back(); break;
      case "account-signup": navigate("/account/signup/"); break;
      case "account-reset": navigate("/account/reset/"); break;
      case "account-back-signin": navigate("/account/login/"); break;
      case "account-google":
        var stored = readStoredPending();
        var continuing = !!pendingAction || !!pendingIntent || !!stored.intent;
        P.live.signInGoogle().then(function () {
          if (!continuing) {
            if (P.setTab) P.setTab("profile");
            else navigate("/account/", true);
          }
        }).catch(function (e) { authError(e.message || "Google sign-in failed."); });
        break;
      case "account-submit": submitAuth(); break;
      case "account-signout": signOut(); break;
      case "account-delete": confirmDelete(); break;
      case "account-delete-cancel": ui.closeSheet(); break;
      case "account-import": importSaved(); break;
    }
  }

  document.addEventListener("submit", function (e) { if (e.target && e.target.id === "ac-form") submitAuth(e); });

  P.account = {
    onAuthChanged: onAuthChanged,
    requireMember: function (after, intent) {
      if (member()) return true;
      pendingAction = typeof after === "function" ? after : null;
      pendingIntent = intent || null;
      returnPath = location.pathname + location.search + location.hash;
      try {
        sessionStorage.setItem("pley.pendingReturnPath", returnPath);
        if (pendingIntent) sessionStorage.setItem("pley.pendingIntent", JSON.stringify(pendingIntent));
      } catch (e) { /* browser storage may be unavailable */ }
      navigate("/account/login/");
      return false;
    },
    handle: handle,
    renderTop: renderTop,
    renderTab: renderTab,
    navAvatarHtml: navAvatarHtml,
    isMember: member,
    cloudSaved: function () { return cloudSaved.slice(); },
    isOpen: function () { return isAccountPath(location.pathname) && !!(pageEl() && pageEl().classList.contains("is-open")); },
    renderRoute: renderRoute,
    isRoute: isAccountPath
  };

  applyTheme(currentTheme());
})();
