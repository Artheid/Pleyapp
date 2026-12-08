/**
 * pwa.js — Install PleyApp prompt (Chromium + iOS Safari fallback) and Offline connectivity indicator.
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, esc = ui.esc;
  var deferredPrompt = null;
  var DISMISS_KEY = "pley.pwaDismissed";

  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
  }

  function isDismissed() {
    try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch (e) { return false; }
  }

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch (e) {}
    if (P.refresh) P.refresh();
  }

  function updateOnlineBar() {
    var bar = document.getElementById("offline-bar");
    if (!bar) return;
    bar.hidden = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (P.refresh) P.refresh();
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    if (ui && ui.toast) ui.toast("PleyApp installed!");
    if (P.refresh) P.refresh();
  });

  window.addEventListener("online", updateOnlineBar);
  window.addEventListener("offline", updateOnlineBar);

  function triggerInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function (choice) {
        if (choice && choice.outcome === "accepted") deferredPrompt = null;
        if (P.refresh) P.refresh();
      }).catch(function () {});
      return;
    }
    if (isIOS()) {
      showIosGuide();
      return;
    }
    if (ui && ui.toast) ui.toast("Open browser menu and choose Install app / Add to Home screen");
  }

  function showIosGuide() {
    ui.showSheet(
      '<div class="dl-helper">' +
        '<h3>Install PleyApp on iPhone / iPad</h3>' +
        '<div class="dl-helper__steps"><ol>' +
          '<li>Tap the <b>Share</b> icon in Safari\'s toolbar.</li>' +
          '<li>Scroll down and choose <b>Add to Home Screen</b>.</li>' +
          '<li>Tap <b>Add</b> to launch PleyApp like a native app.</li>' +
        '</ol></div>' +
        '<button type="button" class="btn-block" data-action="dl-helper-close">Got it</button>' +
      '</div>'
    );
  }

  function bannerHtml() {
    if (isStandalone() || isDismissed()) return "";
    if (!deferredPrompt && !isIOS()) return "";
    return '<div class="pwa-banner">' +
      '<div class="pwa-banner__icon">' + P.art.uiIcon("install") + '</div>' +
      '<div class="pwa-banner__text"><b>Install PleyApp</b><small>Faster offline catalog &amp; native app mode</small></div>' +
      '<div class="notify__btns">' +
        '<button type="button" class="btn-sm is-alt" data-action="pwa-dismiss">Later</button>' +
        '<button type="button" class="btn-sm" data-action="pwa-install">' + (isIOS() ? "How to" : "Install") + '</button>' +
      '</div>' +
    '</div>';
  }

  function profileCardHtml() {
    if (isStandalone()) {
      return '<div class="ac-page-row"><span><b>PleyApp Web App</b><small>Installed in standalone mode</small></span><span class="ac-status-pill">Installed</span></div>';
    }
    var sub = deferredPrompt ? "Install on your phone or desktop for offline access" : isIOS() ? "Add PleyApp to your iPhone/iPad Home Screen" : "Install via browser menu or supported device";
    return '<button type="button" class="ac-page-row" data-action="pwa-install"><span><b>Install PleyApp</b><small>' + esc(sub) + '</small></span><strong>›</strong></button>';
  }

  updateOnlineBar();

  P.pwa = {
    bannerHtml: bannerHtml,
    profileCardHtml: profileCardHtml,
    triggerInstall: triggerInstall,
    dismiss: dismiss,
    isStandalone: isStandalone
  };
})();
