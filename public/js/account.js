/* PleyApp account pages, profile menu and authentication. */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, esc = ui.esc;
  var user = null, cloudSaved = [], stopSaved = null;
  var mode = "signin", localImport = [], pendingAction = null, pendingIntent = null, returnPath = "/";
  var accountPaths = ["/account/", "/account/login/", "/account/signup/", "/account/reset/", "/account/settings/", "/account/reviews/", "/privacy/", "/about/", "/data-safety/"];

  function member() { return P.live.isMember(); }
  function avatar(u, size) {
    var cls = "ac-avatar" + (size ? " ac-avatar--" + size : "");
    if (u && u.photoURL) return '<img class="' + cls + '" src="' + esc(ui.safeUrl ? ui.safeUrl(u.photoURL, true) : u.photoURL) + '" alt="">';
    var initial = (u && (u.displayName || u.email) || "G").trim().charAt(0).toUpperCase() || "G";
    return '<span class="' + cls + ' ac-avatar--blank">' + esc(initial) + '</span>';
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
    closeProfileMenu();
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
  function setPage(title, body) {
    var el = pageEl();
    if (!el) return;
    el.innerHTML = '<div class="ac-page"><header class="ac-page__top"><button class="icon-btn" type="button" data-action="account-back" aria-label="Back">' + P.art.uiIcon("back") + '</button><h1>' + esc(title) + '</h1><span></span></header><div class="ac-page__body">' + body + '</div></div>';
    document.body.classList.add("account-open");
    el.classList.add("is-open");
    ui.lockScroll(false);
  }
  function clearPage() {
    var el = pageEl();
    if (el) { el.classList.remove("is-open"); el.innerHTML = ""; }
    document.body.classList.remove("account-open");
  }

  function renderRoute(path) {
    path = normalizePath(path || location.pathname);
    if (!isAccountPath(path)) { clearPage(); return false; }
    closeProfileMenu();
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
      var oldLocal = P.store.favorites();
      stopSaved = P.live.watchSaved(function (ids) {
        cloudSaved = ids.filter(function (id) { return !!P.find(id); });
        localImport = oldLocal.filter(function (id) { return ids.indexOf(id) < 0 && !!P.find(id); });
        P.store.setCloudFavorites(cloudSaved);
        if (P.account && P.account.renderTop) P.account.renderTop();
        P.refresh();
        if (location.pathname === "/account/" && isAccountPath(location.pathname)) renderProfilePage();
      });
    } else {
      cloudSaved = [];
      if (wasMember) P.store.setCloudFavorites([]);
    }
    renderTop();
    if (u && !u.isAnonymous) {
      var stored = readStoredPending();
      if (pendingAction || pendingIntent || stored.intent) completePendingAction();
      else if (location.pathname === "/account/login/" || location.pathname === "/account/signup/") navigate("/account/", true);
    }
  }

  function renderTop() {
    var b = document.getElementById("account-trigger");
    if (!b) return;
    b.innerHTML = avatar(member() ? user : null);
    b.setAttribute("aria-label", member() ? "Profile" : "Guest profile and sign in");
    b.setAttribute("aria-expanded", document.getElementById("profile-menu") ? "true" : "false");
  }

  function closeProfileMenu() {
    var old = document.getElementById("profile-menu");
    if (old) old.remove();
    var b = document.getElementById("account-trigger");
    if (b) b.setAttribute("aria-expanded", "false");
  }
  function openProfile() {
    closeProfileMenu();
    var menu = document.createElement("div");
    menu.id = "profile-menu";
    menu.className = "profile-menu";
    if (!member()) {
      menu.innerHTML = '<div class="profile-menu__head">' + avatar(null) + '<div><b>Guest</b><small>Sign in to save apps and write reviews</small></div></div>' +
        '<button data-action="account-signin" class="ac-row">Sign in / Create account <span>›</span></button>' +
        '<button data-action="account-privacy" class="ac-row">Privacy policy <span>›</span></button>' +
        '<button data-action="account-data-safety" class="ac-row">Data safety <span>›</span></button>' +
        '<button data-action="account-about" class="ac-row">About PleyApp <span>›</span></button>';
    } else {
      menu.innerHTML = '<div class="profile-menu__head">' + avatar(user) + '<div><b>' + esc(user.displayName || "PleyApp user") + '</b><small>' + esc(user.email || "") + '</small></div></div>' +
        '<button data-action="account-profile" class="ac-row">My profile <span>›</span></button>' +
        '<button data-action="account-saved" class="ac-row">Saved apps <b>' + cloudSaved.length + '</b></button>' +
        '<button data-action="account-reviews" class="ac-row">My reviews <span>›</span></button>' +
        '<button data-action="account-settings" class="ac-row">Settings <span>›</span></button>' +
        '<button data-action="account-privacy" class="ac-row">Privacy policy <span>›</span></button>' +
        '<button data-action="account-data-safety" class="ac-row">Data safety <span>›</span></button>' +
        '<button data-action="account-about" class="ac-row">About PleyApp <span>›</span></button>' +
        '<button data-action="account-signout" class="ac-row">Sign out</button>' +
        '<button data-action="account-delete" class="ac-row is-danger">Delete account</button>';
    }
    document.body.appendChild(menu);
    var trigger = document.getElementById("account-trigger");
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    setTimeout(function () { document.addEventListener("click", outsideProfile, { once: true }); }, 0);
  }
  function outsideProfile(e) {
    var m = document.getElementById("profile-menu"), b = document.getElementById("account-trigger");
    if (m && !m.contains(e.target) && !(b && b.contains(e.target))) closeProfileMenu();
    else if (m) setTimeout(function () { document.addEventListener("click", outsideProfile, { once: true }); }, 0);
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
      if (!continuingPendingAction) navigate("/account/", true);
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
      '<div class="ac-page-card"><h3>Information</h3>' +
      '<button class="ac-page-row" data-action="account-privacy"><span><b>Privacy policy</b><small>How PleyApp handles information</small></span><strong>›</strong></button>' +
      '<button class="ac-page-row" data-action="account-data-safety"><span><b>Data safety</b><small>Data categories and account controls</small></span><strong>›</strong></button>' +
      '<button class="ac-page-row" data-action="account-about"><span><b>About PleyApp</b><small>Product and developer information</small></span><strong>›</strong></button></div>' +
      '<div class="ac-page-card ac-account-actions"><button class="btn-block is-alt" data-action="account-signout">Sign out</button><button class="ac-danger-link" data-action="account-delete">Delete account</button></div>');
  }

  function applyTheme(value) {
    if (value === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", value);
    try { localStorage.setItem("pley.theme", value); } catch (e) { /* storage unavailable */ }
  }
  function renderSettings() {
    var theme = "auto";
    try { theme = localStorage.getItem("pley.theme") || "auto"; } catch (e) { /* ignore */ }
    setPage("Settings", '<div class="ac-page-card"><h3>Appearance</h3><label class="ac-setting"><span><b>Theme</b><small>Choose how PleyApp looks on this device.</small></span><select id="ac-theme"><option value="auto"' + (theme === "auto" ? " selected" : "") + '>System default</option><option value="light"' + (theme === "light" ? " selected" : "") + '>Light</option><option value="dark"' + (theme === "dark" ? " selected" : "") + '>Dark</option></select></label></div>' +
      '<div class="ac-page-card"><h3>Account</h3><p class="ac-muted">' + (member() ? 'Signed in as ' + esc(user.email || "your account") + '.' : 'You are browsing as a guest.') + '</p>' + (member() ? '<button class="ac-page-row" data-action="account-profile"><span><b>Account profile</b><small>Manage your PleyApp account</small></span><strong>›</strong></button>' : '<button class="btn-block" data-action="account-signin">Sign in</button>') + '</div>');
    var select = document.getElementById("ac-theme");
    if (select) select.addEventListener("change", function () { applyTheme(select.value); });
  }

  function renderInfo(which) {
    var title = which === "privacy" ? "Privacy policy" : which === "safety" ? "Data safety" : "About PleyApp";
    var body;
    if (which === "privacy") {
      body = '<div class="ac-legal"><p><b>Last updated: 26 November 2026</b></p><p>PleyApp is an app and games discovery platform operated by Artheid Studio. This page explains the information used by the website.</p><h3>Information you provide</h3><p>When you create an account or sign in, Firebase Authentication processes your email address and, depending on the sign-in provider, your display name and profile photo. Saved apps and reviews are associated with your account.</p><h3>Usage information</h3><p>PleyApp records app detail views and download-button selections, and may store review ratings, review text, helpful votes and reports so these features work. A download-button selection does not confirm that an app was installed.</p><h3>Storage and service providers</h3><p>Account, saved-app, review and usage data are stored using Firebase services configured for PleyApp. The website may store recent searches, recently opened apps, theme preferences and guest saved apps in your browser storage.</p><h3>Your choices</h3><p>You can browse without creating an account. Account holders can manage saved apps and reviews and request account deletion from the profile area. Some technical records may remain where required to operate, secure or comply with applicable obligations.</p><h3>Contact</h3><p>For privacy questions, contact Artheid Studio at <a href="mailto:artheid.feedback@gmail.com">artheid.feedback@gmail.com</a>.</p><p>This notice describes the current website behavior and may be updated as features change.</p></div>';
    } else if (which === "safety") {
      body = '<div class="ac-legal"><p>PleyApp uses the following data to provide its features:</p><h3>Account information</h3><p>Email address, display name and profile image when supplied by your sign-in provider.</p><h3>App activity</h3><p>App detail views and download-button selections are counted for public app statistics. These events do not prove an app was installed.</p><h3>User content</h3><p>Saved app selections, ratings, reviews, helpful votes and review reports are stored to support community features.</p><h3>Device storage</h3><p>Recent searches, recently opened apps, theme preference and guest saved apps may remain in local browser storage.</p><h3>Controls</h3><p>You can browse as a guest, manage saved apps and reviews while signed in, and request account deletion from your account page. Helpful votes are available to guests and do not require account sign-in.</p></div>';
    } else {
      body = '<div class="ac-legal"><div class="ac-about-mark">' + P.art.logo(64) + '</div><p><b>PleyApp</b> is an app and games discovery platform developed by Artheid Studio.</p><p>Discover apps, view details and screenshots, compare ratings, read reviews and save apps to your account.</p><p>Version ' + esc(P.config.site.version || "1.0.0") + '</p><h3>Developer</h3><p>Artheid Studio<br>Independent software company</p><p><a href="https://www.youtube.com/@ArtheidStudio" target="_blank" rel="noopener">YouTube</a> · <a href="https://tiktok.com/@artheidstudio" target="_blank" rel="noopener">TikTok</a></p><p><a href="https://t.me/artheidstudio" target="_blank" rel="noopener">Telegram community</a></p><p><a href="mailto:artheidbd@gmail.com">artheidbd@gmail.com</a></p></div>';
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
      P.store.setCloudFavorites(cloudSaved);
      ui.toast("Saved apps imported");
      if (location.pathname === "/account/") renderProfilePage();
      P.refresh();
    }).catch(function () { ui.toast("Could not import saved apps"); });
  }

  function signOut() {
    P.live.signOut().then(function () {
      closeProfileMenu();
      ui.toast("Signed out");
      navigate("/", true);
      if (P.syncRoute) P.syncRoute();
    }).catch(function () { ui.toast("Could not sign out. Try again."); });
  }
  function confirmDelete() {
    if (!window.confirm("Delete your PleyApp account and associated saved apps, reviews and votes? This cannot be undone.")) return;
    var current = P.live.currentUser();
    var providers = current && current.providerData ? current.providerData.map(function (p) { return p.providerId; }) : [];
    var password = null;
    if (providers.indexOf("password") !== -1) {
      password = window.prompt("Enter your account password to verify this deletion.");
      if (password === null) return;
      if (!password) { ui.toast("Password is required to delete your account."); return; }
    }
    P.live.reauthenticateForDelete(password).then(function () {
      return P.live.deleteAccount();
    }).then(function () {
      ui.toast("Account deleted");
      navigate("/", true);
      if (P.syncRoute) P.syncRoute();
    }).catch(function (e) {
      ui.toast(e && e.code === "auth/wrong-password" ? "Password is incorrect." :
        e && e.code === "auth/popup-closed-by-user" ? "Deletion cancelled." :
        (e.message || "Account deletion could not be completed."));
    });
  }

  function handle(action) {
    switch (action) {
      case "account-open": openProfile(); break;
      case "account-signin": navigate("/account/login/"); break;
      case "account-profile": navigate("/account/"); break;
      case "account-settings": navigate("/account/settings/"); break;
      case "account-privacy": navigate("/privacy/"); break;
      case "account-about": navigate("/about/"); break;
      case "account-data-safety": navigate("/data-safety/"); break;
      case "account-reviews": navigate("/account/reviews/"); break;
      case "account-saved":
        closeProfileMenu();
        if (location.pathname !== "/") { history.pushState({ pleyHome: true }, "", "/"); if (P.syncRoute) P.syncRoute(); }
        var tab = document.querySelector('[data-action="tab"][data-value="saved"]');
        if (tab) tab.click(); else { P.state.tab = "saved"; document.getElementById("tabbar").querySelector('[data-value="saved"]')?.click(); }
        break;
      case "account-back": back(); break;
      case "account-signup": navigate("/account/signup/"); break;
      case "account-reset": navigate("/account/reset/"); break;
      case "account-back-signin": navigate("/account/login/"); break;
      case "account-google":
        var stored = readStoredPending();
        var continuing = !!pendingAction || !!pendingIntent || !!stored.intent;
        P.live.signInGoogle().then(function () { if (!continuing) navigate("/account/", true); }).catch(function (e) { authError(e.message || "Google sign-in failed."); });
        break;
      case "account-submit": submitAuth(); break;
      case "account-signout": signOut(); break;
      case "account-delete": confirmDelete(); break;
      case "account-import": importSaved(); break;
    }
  }

  document.addEventListener("submit", function (e) { if (e.target && e.target.id === "ac-form") submitAuth(e); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeProfileMenu(); });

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
    isMember: member,
    cloudSaved: function () { return cloudSaved.slice(); },
    isOpen: function () { return isAccountPath(location.pathname) && !!(pageEl() && pageEl().classList.contains("is-open")); },
    renderRoute: renderRoute,
    isRoute: isAccountPath
  };

  var savedTheme = "auto";
  try { savedTheme = localStorage.getItem("pley.theme") || "auto"; } catch (e) { /* ignore */ }
  applyTheme(savedTheme);
})();
