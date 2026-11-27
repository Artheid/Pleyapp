/**
 * share.js — Share the public PleyStore detail URL, never the APK URL.
 * Uses an Android bridge when the future WebView provides one, then Web Share,
 * then the in-page share sheet as a browser fallback.
 */
(function () {
  "use strict";
  var P = Pley;
  var ui = P.ui;
  var t = ui.t;
  function enc(s) { return encodeURIComponent(s); }
  function shareTargets(url, title) {
    return [
      { label: "WhatsApp", href: "https://wa.me/?text=" + enc(title + " " + url) },
      { label: "Facebook", href: "https://www.facebook.com/sharer/sharer.php?u=" + enc(url) },
      { label: "Telegram", href: "https://t.me/share/url?url=" + enc(url) + "&text=" + enc(title) },
      { label: "Email", href: "mailto:?subject=" + enc(title) + "&body=" + enc(url) }
    ];
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var area = document.createElement("textarea");
    area.value = text; area.setAttribute("readonly", "");
    area.style.position = "fixed"; area.style.opacity = "0";
    document.body.appendChild(area); area.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(area);
    return Promise.resolve();
  }
  function sheetHtml(url, title) {
    var targets = shareTargets(url, title).map(function (x) {
      return '<a class="share-item" href="' + ui.esc(x.href) + '" target="_blank" rel="noopener"><span>' + ui.esc(x.label) + '</span></a>';
    }).join("");
    return '<div class="sheet__handle"></div>' +
      '<div class="sheet__head"><h3>' + ui.esc(t("shareTitle")) + ' · ' + ui.esc(title) + '</h3></div>' +
      '<div class="share-grid">' + targets + '</div>' +
      '<button class="btn-block share-copy" data-action="share-copy" data-value="' + ui.esc(url) + '">' + ui.esc(t("shareCopy")) + '</button>' +
      '<button class="btn-block is-alt" data-action="close-share">' + ui.esc(t("shareClose")) + '</button>';
  }
  var sheetOpen = false;
  function hideSheet() {
    sheetOpen = false;
    document.getElementById("share-sheet").classList.remove("is-open");
    if (!P.state.openId && !P.search.isOpen()) ui.lockScroll(false);
  }
  function showSheet(url, title) {
    document.getElementById("share-body").innerHTML = sheetHtml(url, title);
    document.getElementById("share-sheet").classList.add("is-open");
    ui.lockScroll(true);
    if (!sheetOpen) { sheetOpen = true; ui.openOverlay(hideSheet); }
  }
  function closeSheet() { if (sheetOpen) ui.closeOverlay(); }
  function openUrl(url, title, text) {
    var payload = { title: title, text: text || "", url: url };
    if (window.PleyNative && typeof window.PleyNative.share === "function") {
      try { window.PleyNative.share(title, text || "", url); return; } catch (e) {}
    }
    if (navigator.share) {
      navigator.share(payload).catch(function (err) {
        if (err && err.name === "AbortError") return;
        showSheet(url, title);
      });
      return;
    }
    showSheet(url, title);
  }
  function open(app) {
    if (!app) return;
    openUrl(P.urlFor(app), app.name, app.shortDescription || "Discover this app on PleyApp.");
  }
  function copy(url) {
    copyText(url).then(function () { ui.toast(t("toastCopied")); }, function () { ui.toast(t("toastNoLink")); });
  }
  P.share = { open: open, openUrl: openUrl, close: closeSheet, copy: copy, copyText: copyText };
})();
