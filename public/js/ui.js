/**
 * ui.js — shared helper: escape, text, row, ad, sort, toast, scroll lock, live stat format.
 */
(function () {
  "use strict";

  var config = Pley.config;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function t(key, vars) {
    var s = config.text[key];
    if (s == null) return key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }

  // Resolve local paths and allow only HTTP(S), including direct hosted image URLs.
  function safeUrl(value, allowHttp) {
    if (!value) return "";
    try {
      var url = new URL(String(value).trim(), location.origin + "/");
      var sameOriginHttp = allowHttp && url.protocol === "http:" && url.origin === location.origin;
      if (url.protocol !== "https:" && !sameOriginHttp) return "";
      return url.href;
    } catch (error) { return ""; }
  }
  function assetUrl(path) { return safeUrl(path, true); }

  // 1234 -> "1.2K", 1500000 -> "1.5M"
  function compact(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K";
    return String(n);
  }

  // Live stat: P.live theke, rating/downloads/reviews sob real
  function liveStat(appId) {
    return (window.Pley && Pley.live) ? Pley.live.stat(appId) : { views: 0, downloads: 0, saves: 0, rating: null, ratingCount: 0, dist: [0, 0, 0, 0, 0] };
  }

  function ratingText(appId) {
    var s = liveStat(appId);
    return (s.rating == null ? "0.0" : s.rating.toFixed(1)) + " ★";
  }

  function primaryLink(app, cls) {
    var download = safeUrl(app.downloadUrl, false);
    var play = safeUrl(app.playUrl, false);
    if (download) {
      return '<a class="' + cls + '" href="' + esc(download) + '" download rel="noopener noreferrer" ' +
        'data-track="download" data-id="' + esc(app.id) + '">' +
        Pley.art.uiIcon("download") + '<span>' + esc(t("download")) + '</span></a>';
    }
    if (play) {
      return '<a class="' + cls + '" href="' + esc(play) + '" target="_blank" rel="noopener noreferrer" ' +
        'data-track="download" data-id="' + esc(app.id) + '">' +
        Pley.art.uiIcon("open") + '<span>' + esc(t("open")) + '</span></a>';
    }
    return "";
  }

  function appRow(app, rank) {
    var meta = [
      ratingText(app.id),
      app.size,
      app.category
    ].filter(Boolean);
    return '<div class="app-row" data-action="open-app" data-id="' + esc(app.id) + '">' +
        (rank != null ? '<span class="app-rank">' + rank + '</span>' : '') +
        Pley.art.appIcon(app, 56) +
        '<div class="app-row__text">' +
          '<b>' + esc(app.name) + '</b>' +
          (app.developer ? '<small>' + esc(app.developer) + '</small>' : '') +
          '<div class="app-row__meta">' +
            meta.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join("") +
          '</div>' +
        '</div>' +
        primaryLink(app, "btn-pill") +
      '</div>';
  }

  function adBanner(ad, extraClass) {
    var rawColors = Array.isArray(ad.colors) ? ad.colors : [];
    var c = rawColors.slice(0, 2).map(function (color) {
      return typeof color === "string" && /^#[0-9a-f]{3,8}$/i.test(color) ? color : null;
    });
    if (c.length !== 2 || !c[0] || !c[1]) c = ["#0b57d0", "#4285f4"];
    var href = safeUrl(ad.url, false);
    if (!href) return "";
    var imageUrl = ad.image ? assetUrl(ad.image) : "";
    var image = imageUrl ? '<img class="ad__img" src="' + esc(imageUrl) + '" alt="" loading="lazy">' : "";
    return '<a class="ad ' + (extraClass || "") + '" href="' + esc(href) + '" target="_blank" rel="sponsored noopener noreferrer" ' +
      'style="background:linear-gradient(135deg,' + c[0] + ',' + c[1] + ')">' +
      image +
      '<span class="ad__label">' + esc(ad.label || t("sponsored")) + '</span>' +
      '<span class="ad__text"><b>' + esc(ad.title) + '</b>' +
        (ad.text ? '<small>' + esc(ad.text) + '</small>' : '') +
      '</span></a>';
  }

  function allAds() {
    var items = ((config.ads && config.ads.items) || []).slice();
    Object.keys(Pley.sponsors || {}).forEach(function (id) {
      var sponsor = Pley.sponsors[id];
      if (!sponsor || sponsor.enabled === false) return;
      items.push({
        id: id,
        placement: sponsor.placement || "home-top",
        label: sponsor.label || t("sponsored"),
        title: sponsor.title || "Sponsored",
        text: sponsor.text || sponsor.description || "",
        image: sponsor.image || sponsor.imageUrl || "",
        url: sponsor.url || "",
        colors: sponsor.colors
      });
    });
    return items;
  }
  function adFor(placement) {
    var items = allAds();
    for (var i = 0; i < items.length; i++) if (items[i].placement === placement) return items[i];
    return null;
  }

  function adsFor(placement) {
    return allAds().filter(function (x) { return x.placement === placement; });
  }

  function emptyState(message) {
    return '<div class="empty">' + Pley.art.emptyArt() + '<p>' + esc(message) + '</p></div>';
  }

  // mode: "latest" | "name" | "rating" | "downloads"
  function sortApps(list, mode) {
    var copy = list.slice();
    if (mode === "name") {
      copy.sort(function (a, b) { return a.name.localeCompare(b.name); });
    } else if (mode === "rating") {
      copy.sort(function (a, b) {
        var ra = liveStat(a.id).rating, rb = liveStat(b.id).rating;
        return (rb == null ? -1 : rb) - (ra == null ? -1 : ra);
      });
    } else if (mode === "downloads") {
      copy.sort(function (a, b) { return liveStat(b.id).downloads - liveStat(a.id).downloads; });
    } else {
      copy.sort(function (a, b) { return String(b.updated || "").localeCompare(String(a.updated || "")); });
    }
    return copy;
  }

  function appListHtml(list) {
    var every = (config.ads && config.ads.everyNApps) || 0;
    var listAds = adsFor("list");
    var out = [];
    list.forEach(function (app, i) {
      out.push(appRow(app));
      if (every && listAds.length && (i + 1) % every === 0) {
        out.push(adBanner(listAds[Math.floor(i / every) % listAds.length], "ad--list"));
      }
    });
    return '<div class="app-list">' + out.join("") + '</div>';
  }

  // "2026-10-20" ba timestamp (ms) -> "3d ago"
  function relTime(value) {
    var then = typeof value === "number" ? value : Date.parse(value);
    if (isNaN(then)) return "";
    var s = Math.max(0, (Date.now() - then) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    var d = Math.floor(s / 86400);
    if (d < 30) return d + "d ago";
    return new Date(then).toLocaleDateString();
  }

  function isRecent(dateStr, days) {
    var then = Date.parse(dateStr);
    if (isNaN(then)) return false;
    return Date.now() - then <= days * 86400000;
  }

  function updatedBadge(app) {
    var days = (config.site && config.site.updatedDays) || 14;
    return isRecent(app.updated, days) ? '<span class="badge">' + esc(t("updated")) + '</span>' : "";
  }

  function fmtDate(value) {
    var d = new Date(typeof value === "number" ? value : Date.parse(value));
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  // ---------- Overlay stack: Android back button sheet/viewer bondho kore ----------
  var overlayStack = [];
  function openOverlay(hideFn) {
    overlayStack.push(hideFn);
    history.pushState({ pleyOverlay: true }, "", location.href);
  }
  function closeOverlay() { if (overlayStack.length) history.back(); }
  function handlePop() {
    if (!overlayStack.length) return false;
    var fn = overlayStack.pop();
    try { fn(); } catch (e) { console.warn(e); }
    return true;
  }

  // ---------- Generic bottom sheet (#sheet) ----------
  var sheetOpen = false;
  function hideSheet() {
    sheetOpen = false;
    clearDlTimers();
    var el = document.getElementById("sheet");
    if (el) el.classList.remove("is-open");
  }
  function showSheet(html) {
    var el = document.getElementById("sheet");
    document.getElementById("sheet-body").innerHTML = '<div class="sheet__handle"></div>' + html;
    el.classList.add("is-open");
    if (!sheetOpen) { sheetOpen = true; openOverlay(hideSheet); }
  }
  function closeSheet() { if (sheetOpen) closeOverlay(); }
  function isSheetOpen() { return sheetOpen; }

  var toastTimer = null;
  function toast(message) {
    var el = document.getElementById("toast");
    el.textContent = message;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-show"); }, 2200);
  }

  var dlTimers = [];
  function clearDlTimers() {
    while (dlTimers.length) clearTimeout(dlTimers.pop());
  }
  function openDownloadHelper(app) {
    if (!app) return;
    clearDlTimers();
    var dl = safeUrl(app.downloadUrl, false);
    if (!dl) return;
    showSheet(
      '<div class="dl-helper">' +
        '<div class="dl-helper__head">' +
          Pley.art.appIcon(app, 52) +
          '<div><h3>' + esc(app.name) + '</h3>' +
          '<small>' + esc([app.version, app.size, app.android ? "Android " + app.android : ""].filter(Boolean).join(" · ")) + '</small></div>' +
        '</div>' +
        '<div class="dl-helper__bar"><i id="dl-progress-fill" style="width:24%"></i></div>' +
        '<p class="dl-helper__status" id="dl-status-text">Starting APK download from verified release…</p>' +
        (app.sha256 ? '<div class="dl-helper__hash"><span>SHA-256: <code>' + esc(app.sha256.slice(0, 20)) + '…</code></span><button type="button" class="btn-sm is-alt" data-action="copy-hash" data-value="' + esc(app.sha256) + '">Copy</button></div>' : '') +
        '<div class="dl-helper__steps">' +
          '<b>How to install on Android:</b>' +
          '<ol><li>Open the downloaded <code>.apk</code> file from browser notifications.</li><li>If asked, allow <b>Install unknown apps</b> for your browser.</li><li>Tap <b>Install</b> to finish setup.</li></ol>' +
        '</div>' +
        '<div class="dl-helper__btns">' +
          '<a class="btn-block" href="' + esc(dl) + '" download rel="noopener noreferrer">Download again</a>' +
          '<button type="button" class="btn-block is-alt" data-action="dl-helper-close">Done</button>' +
        '</div>' +
      '</div>'
    );
    dlTimers.push(setTimeout(function () {
      var fill = document.getElementById("dl-progress-fill");
      var txt = document.getElementById("dl-status-text");
      if (fill) fill.style.width = "68%";
      if (txt) txt.textContent = "Downloading package (" + (app.size || "APK") + ")…";
    }, 350));
    dlTimers.push(setTimeout(function () {
      var fill = document.getElementById("dl-progress-fill");
      var txt = document.getElementById("dl-status-text");
      if (fill) fill.style.width = "100%";
      if (txt) txt.textContent = "Download started! Check your device Downloads folder.";
    }, 1150));
  }

  function lockScroll(on) { document.body.classList.toggle("is-locked", !!on); }

  Pley.ui = {
    fmtDate: fmtDate, openOverlay: openOverlay, closeOverlay: closeOverlay, handlePop: handlePop,
    showSheet: showSheet, closeSheet: closeSheet, isSheetOpen: isSheetOpen, openDownloadHelper: openDownloadHelper,
    relTime: relTime, isRecent: isRecent, updatedBadge: updatedBadge,
    esc: esc, t: t, assetUrl: assetUrl, safeUrl: safeUrl, compact: compact, liveStat: liveStat,
    ratingText: ratingText, primaryLink: primaryLink, appRow: appRow,
    adBanner: adBanner, adFor: adFor, adsFor: adsFor, emptyState: emptyState,
    sortApps: sortApps, appListHtml: appListHtml, toast: toast, lockScroll: lockScroll
  };
})();
