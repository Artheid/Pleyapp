/**
 * art.js — SVG graphics: UI icon, app icon, logo, empty state.
 */
(function () {
  "use strict";

  var ICONS = {
    search:   '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4.5-4.5"/>',
    back:     '<path d="M15 5l-7 7 7 7"/>',
    share:    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>' +
              '<path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
    heart:    '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 000-7.8z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    open:     '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1h5"/>',
    close:    '<path d="M6 6l12 12M18 6L6 18"/>',
    shield:   '<path d="M12 3l7 3v5c0 4.6-3 8.8-7 10-4-1.2-7-5.4-7-10V6l7-3z"/><path d="M9.5 12l1.8 1.8L15 10"/>',
    install:  '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 7v7M9 11l3 3 3-3M10 18h4"/>',
    qr:       '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 14h3v3M14 18h3v3M19 19h2v2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.7v-2.4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1Z"/>'
  };

  var PLAY_PATH = '<path d="M24 18L48 32L24 46Z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>';

  function hash(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) {
      h = (h * 31 + text.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  // App er colour pair: nijer iconColors thakle sheta, na thakle palette theke naam diye pick
  function colours(app) {
    if (app.iconColors && app.iconColors.length === 2) return app.iconColors;
    var palette = Pley.config.palette;
    return palette[hash(app.name || app.id || "x") % palette.length];
  }

  // Stroke icon
  function uiIcon(name, opts) {
    opts = opts || {};
    var fill = opts.filled ? "currentColor" : "none";
    var size = opts.small ? " icon-svg--sm" : "";
    return '<svg class="icon-svg' + size + '" viewBox="0 0 24 24" style="fill:' + fill + '" aria-hidden="true">' +
      ICONS[name] + '</svg>';
  }

  // App icon: real image thakle sheta, na thakle naam er prothom letter SVG
  function appIcon(app, size) {
    var c = colours(app);
    var radius = Math.round(size * 0.23);
    var inner;

    var iconSrc = app.iconUrl ? Pley.ui.assetUrl(app.iconUrl) : "";
    var letter = String(app.name || "?").trim().charAt(0).toUpperCase();
    var fallback = app.glyph
      ? '<svg viewBox="0 0 48 48" width="' + size + '" height="' + size + '" aria-hidden="true">' +
        '<g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="' + app.glyph + '"/></g></svg>'
      : '<svg viewBox="0 0 64 64" width="' + size + '" height="' + size + '" aria-hidden="true">' +
        '<text x="32" y="43" text-anchor="middle" font-family="Plus Jakarta Sans,system-ui,sans-serif" ' +
        'font-size="30" font-weight="600" fill="#fff">' + Pley.ui.esc(letter) + '</text></svg>';

    if (iconSrc) {
      inner = fallback + '<img src="' + Pley.ui.esc(iconSrc) + '" alt="" loading="lazy" ' +
        'onerror="this.style.display=\'none\'" ' +
        'style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">';
      return '<div class="app-icon" style="position:relative;width:' + size + 'px;height:' + size + 'px;border-radius:' + radius + 'px;' +
        'background:linear-gradient(135deg,' + c[0] + ',' + c[1] + ')">' + inner + '</div>';
    }
    inner = fallback;

    return '<div class="app-icon" style="width:' + size + 'px;height:' + size + 'px;border-radius:' + radius + 'px;' +
      'background:linear-gradient(135deg,' + c[0] + ',' + c[1] + ')">' + inner + '</div>';
  }

  // Header/splash logo: config e logo thakle img, na thakle SVG
  function logo(size) {
    var src = Pley.config.site.logo ? Pley.ui.assetUrl(Pley.config.site.logo) : "";
    if (src) {
      return '<img src="' + Pley.ui.esc(src) + '" alt="' + Pley.ui.esc(Pley.config.site.name) +
        '" style="width:' + size + 'px;height:' + size + 'px;object-fit:contain">';
    }
    return '<svg viewBox="0 0 64 64" width="' + size + '" height="' + size + '" aria-hidden="true">' + PLAY_PATH + '</svg>';
  }

  function emptyArt() {
    return '<svg class="empty__art" viewBox="0 0 120 120" aria-hidden="true">' +
      '<rect x="23" y="27" width="74" height="66" rx="12" fill="none" stroke="var(--line)" stroke-width="4"/>' +
      '<path d="M39 48h42M39 60h28M39 72h18" fill="none" stroke="var(--muted)" stroke-width="4" stroke-linecap="round"/>' +
      '</svg>';
  }

  var TAB_ICONS = {
    apps:    '<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>',
    home:    '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    games:   '<path d="M7 9h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5 2l-1-1h-4l-1 1a3 3 0 0 1-5-2v-1a4 4 0 0 1 4-4z"/><path d="M8 12v3M6.5 13.5h3"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    saved:   '<path d="M6 4h12v17l-6-4-6 4z"/>'
  };
  function tabIcon(name) {
    var body = name === "search" ? ICONS.search : (TAB_ICONS[name] || TAB_ICONS.apps);
    return '<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';
  }

  // SVG star: value 0..1 (half supported). Gradient diye half star.
  var STAR_PATH = "M12 2.8l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.6 6.1 20.8l1.2-6.5L2.5 9.7l6.6-.9z";
  var starSeq = 0;
  function star(value, size) {
    size = size || 20;
    var id = "st" + (++starSeq);
    var fill = value >= 1 ? "var(--star)" : value > 0 ? "url(#" + id + ")" : "none";
    var stroke = value > 0 ? "var(--star)" : "var(--line)";
    return '<svg class="star-svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" x2="1" y1="0" y2="0">' +
      '<stop offset="50%" style="stop-color:var(--star)"/><stop offset="50%" style="stop-color:transparent"/>' +
      '</linearGradient></defs>' +
      '<path d="' + STAR_PATH + '" style="fill:' + (value >= 1 ? "var(--star)" : value > 0 ? "url(#" + id + ")" : "transparent") +
      ';stroke:' + stroke + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  function starRow(value, size) {
    var out = "";
    for (var i = 0; i < 5; i++) out += star(Math.max(0, Math.min(1, value - i)), size);
    return '<span class="star-row">' + out + '</span>';
  }
  function starRow10(value, size) {
    var out = "";
    for (var i = 0; i < 10; i++) out += star(Math.max(0, Math.min(1, value - i)), size);
    return '<span class="star-row star-row--ten">' + out + '</span>';
  }

  Pley.art = {
    uiIcon: uiIcon,
    tabIcon: tabIcon,
    star: star,
    starRow: starRow,
    starRow10: starRow10,
    appIcon: appIcon,
    logo: logo,
    colours: colours,
    emptyArt: emptyArt
  };
})();
