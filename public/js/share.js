/**
 * share.js — Share the public PleyApp detail URL (with pure-JS scannable QR SVG),
 * native Web Share / WebView bridge, and browser share sheet fallback.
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
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(area);
    return Promise.resolve();
  }

  // ---------- Minimal ISO-18004 Byte-mode QR Code Generator (EC Level L, V1..V9) ----------
  var QR_EXP = new Array(512);
  var QR_LOG = new Array(256);
  (function initGf() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      QR_EXP[i] = x;
      QR_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) QR_EXP[j] = QR_EXP[j - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : QR_EXP[QR_LOG[a] + QR_LOG[b]];
  }

  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      var root = QR_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    var gen = rsGenerator(ecCount);
    var rem = new Array(ecCount);
    for (var i = 0; i < ecCount; i++) rem[i] = 0;
    for (var j = 0; j < data.length; j++) {
      var factor = data[j] ^ rem[0];
      rem.shift();
      rem.push(0);
      if (factor !== 0) {
        for (var k = 0; k < ecCount; k++) {
          rem[k] ^= gfMul(gen[k + 1], factor);
        }
      }
    }
    return rem;
  }

  // [version, dataCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2] for EC-L (V1..V9)
  var QR_VER = [
    null,
    [1,  19,  7,  1,  19, 0,  0],
    [2,  34,  10, 1,  34, 0,  0],
    [3,  55,  15, 1,  55, 0,  0],
    [4,  80,  20, 1,  80, 0,  0],
    [5,  108, 26, 1, 108, 0,  0],
    [6,  136, 18, 2,  68, 0,  0],
    [7,  156, 20, 2,  78, 0,  0],
    [8,  194, 24, 2,  97, 0,  0],
    [9,  232, 30, 2, 116, 0,  0]
  ];
  var QR_ALIGN = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]
  ];
  // Precomputed 15-bit BCH format strings for EC Level L (01) + masks 0..7
  var QR_FORMAT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
  var QR_VER_BITS = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99 };

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(str));
    var raw = unescape(encodeURIComponent(str));
    var out = [];
    for (var i = 0; i < raw.length; i++) out.push(raw.charCodeAt(i));
    return out;
  }

  function makeQrMatrix(text) {
    var bytes = utf8Bytes(String(text || ""));
    var v = 1;
    var cap;
    for (; v < QR_VER.length; v++) {
      cap = QR_VER[v][1];
      var headerBytes = (v <= 9) ? 2 : 3; // 4-bit mode + 8-bit len + 4-bit terminator ~= 2 bytes
      if (bytes.length + headerBytes <= cap) break;
    }
    if (v >= QR_VER.length) return null;

    var spec = QR_VER[v];
    var totalData = spec[1];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    pushBits(0x4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var b = 0; b < bytes.length; b++) pushBits(bytes[b], 8);
    var maxBits = totalData * 8;
    for (var tBit = 0; tBit < 4 && bits.length < maxBits; tBit++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var padIdx = 0;
    while (bits.length < maxBits) {
      pushBits(padIdx % 2 === 0 ? 0xec : 0x11, 8);
      padIdx++;
    }

    var dataBytes = [];
    for (var bi = 0; bi < bits.length; bi += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[bi + k];
      dataBytes.push(val);
    }

    // Split blocks & compute RS ECC
    var blocks = [];
    var ecBlocks = [];
    var pos = 0;
    var ecLen = spec[2];
    for (var b1 = 0; b1 < spec[3]; b1++) {
      var slice1 = dataBytes.slice(pos, pos + spec[4]);
      pos += spec[4];
      blocks.push(slice1);
      ecBlocks.push(rsEncode(slice1, ecLen));
    }
    var interleaved = [];
    var maxDataLen = Math.max.apply(null, blocks.map(function (blk) { return blk.length; }));
    for (var c = 0; c < maxDataLen; c++) {
      for (var bl = 0; bl < blocks.length; bl++) if (c < blocks[bl].length) interleaved.push(blocks[bl][c]);
    }
    for (var e = 0; e < ecLen; e++) {
      for (var eb = 0; eb < ecBlocks.length; eb++) interleaved.push(ecBlocks[eb][e]);
    }

    var size = 17 + v * 4;
    var grid = new Array(size);
    var fixed = new Array(size);
    for (var r = 0; r < size; r++) {
      grid[r] = new Array(size).fill(0);
      fixed[r] = new Array(size).fill(false);
    }

    function setFixed(row, col, dark) {
      if (row < 0 || col < 0 || row >= size || col >= size) return;
      grid[row][col] = dark ? 1 : 0;
      fixed[row][col] = true;
    }

    function placeFinder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var rr = r0 + dr, cc = c0 + dc;
          if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
          var inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          var dark = inBox && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFixed(rr, cc, dark);
        }
      }
    }
    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Timing patterns
    for (var i = 8; i < size - 8; i++) {
      setFixed(6, i, i % 2 === 0);
      setFixed(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    var centers = QR_ALIGN[v];
    for (var ai = 0; ai < centers.length; ai++) {
      for (var aj = 0; aj < centers.length; aj++) {
        var ar = centers[ai], ac = centers[aj];
        if ((ar <= 8 && ac <= 8) || (ar <= 8 && ac >= size - 9) || (ar >= size - 9 && ac <= 8)) continue;
        for (var dr2 = -2; dr2 <= 2; dr2++) {
          for (var dc2 = -2; dc2 <= 2; dc2++) {
            setFixed(ar + dr2, ac + dc2, Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1);
          }
        }
      }
    }

    // Dark module & reserve format/version strips
    setFixed(4 * v + 9, 8, true);
    for (var f = 0; f < 9; f++) {
      if (!fixed[8][f]) setFixed(8, f, false);
      if (!fixed[f][8]) setFixed(f, 8, false);
    }
    for (var f2 = 0; f2 < 8; f2++) {
      setFixed(8, size - 1 - f2, false);
      if (f2 < 7) setFixed(size - 1 - f2, 8, false);
    }
    if (v >= 7 && QR_VER_BITS[v]) {
      var vb = QR_VER_BITS[v];
      for (var vi = 0; vi < 18; vi++) {
        var bit = (vb >>> vi) & 1;
        var vr = Math.floor(vi / 3);
        var vc = (size - 11) + (vi % 3);
        setFixed(vr, vc, !!bit);
        setFixed(vc, vr, !!bit);
      }
    }

    // Place data bits in zig-zag columns
    var streamBits = [];
    for (var sb = 0; sb < interleaved.length; sb++) {
      for (var bitPos = 7; bitPos >= 0; bitPos--) streamBits.push((interleaved[sb] >>> bitPos) & 1);
    }
    var bitIdx = 0;
    var dir = -1;
    var row = size - 1;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      while (true) {
        for (var cOff = 0; cOff < 2; cOff++) {
          var cc2 = col - cOff;
          if (!fixed[row][cc2]) {
            grid[row][cc2] = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
          }
        }
        row += dir;
        if (row < 0 || row >= size) {
          row -= dir;
          dir = -dir;
          break;
        }
      }
    }

    // Mask evaluation
    function maskCond(m, r, c) {
      switch (m) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
        case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
        default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      }
    }

    function applyFormat(mat, maskIdx) {
      var fmt = QR_FORMAT_L[maskIdx];
      for (var i = 0; i < 6; i++) {
        var b = (fmt >>> (14 - i)) & 1;
        mat[8][i] = b;
        mat[size - 1 - i][8] = b;
      }
      mat[8][7] = (fmt >>> 8) & 1;
      mat[size - 7][8] = (fmt >>> 8) & 1;
      mat[8][8] = (fmt >>> 7) & 1;
      mat[8][size - 8] = (fmt >>> 7) & 1;
      mat[7][8] = (fmt >>> 6) & 1;
      mat[8][size - 7] = (fmt >>> 6) & 1;
      for (var j = 9; j < 15; j++) {
        var b2 = (fmt >>> (14 - j)) & 1;
        mat[14 - j][8] = b2;
        mat[8][size - 15 + j] = b2;
      }
    }

    function penaltyScore(mat) {
      var score = 0;
      for (var r = 0; r < size; r++) {
        var run = 1;
        for (var c = 1; c < size; c++) {
          if (mat[r][c] === mat[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
          else run = 1;
        }
      }
      for (var c2 = 0; c2 < size; c2++) {
        var run2 = 1;
        for (var r2 = 1; r2 < size; r2++) {
          if (mat[r2][c2] === mat[r2 - 1][c2]) { run2++; if (run2 === 5) score += 3; else if (run2 > 5) score += 1; }
          else run2 = 1;
        }
      }
      for (var r3 = 0; r3 < size - 1; r3++) {
        for (var c3 = 0; c3 < size - 1; c3++) {
          var s = mat[r3][c3] + mat[r3][c3 + 1] + mat[r3 + 1][c3] + mat[r3 + 1][c3 + 1];
          if (s === 0 || s === 4) score += 3;
        }
      }
      return score;
    }

    var bestMat = null;
    var bestScore = Infinity;
    for (var m = 0; m < 8; m++) {
      var cand = grid.map(function (rArr, rr) {
        return rArr.map(function (val, cc) {
          return (!fixed[rr][cc] && maskCond(m, rr, cc)) ? (val ^ 1) : val;
        });
      });
      applyFormat(cand, m);
      var p = penaltyScore(cand);
      if (p < bestScore) { bestScore = p; bestMat = cand; }
    }
    return bestMat;
  }

  function qrSvg(url) {
    var mat = makeQrMatrix(url);
    if (!mat) return "";
    var quiet = 4;
    var n = mat.length;
    var total = n + quiet * 2;
    var paths = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (mat[r][c]) paths.push("M" + (c + quiet) + "," + (r + quiet) + "h1v1h-1z");
      }
    }
    return '<svg class="share-qr__svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" role="img" aria-label="QR code to open link">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/>' +
      '<path d="' + paths.join("") + '" fill="#111820"/>' +
    '</svg>';
  }

  var lastShare = { url: "", title: "", text: "" };

  function canNativeShare() {
    return !!(
      (window.PleyNative && typeof window.PleyNative.share === "function") ||
      (typeof navigator !== "undefined" && typeof navigator.share === "function")
    );
  }

  function sheetHtml(url, title) {
    var qr = qrSvg(url);
    var targets = shareTargets(url, title).map(function (x) {
      return '<a class="share-item" href="' + ui.esc(x.href) + '" target="_blank" rel="noopener noreferrer"><span>' + ui.esc(x.label) + '</span></a>';
    }).join("");
    var nativeBtn = canNativeShare()
      ? '<button type="button" class="btn-block is-alt share-native" data-action="share-native">Share via device apps</button>'
      : '';
    return '<div class="sheet__handle"></div>' +
      '<div class="sheet__head"><h3>' + ui.esc(t("shareTitle")) + ' · ' + ui.esc(title) + '</h3></div>' +
      (qr
        ? '<div class="share-qr">' +
            '<div class="share-qr__box">' + qr + '</div>' +
            '<span class="share-qr__caption">Scan with phone camera to open on device</span>' +
            '<span class="share-qr__url">' + ui.esc(url) + '</span>' +
          '</div>'
        : '') +
      '<div class="share-grid">' + targets + '</div>' +
      '<button type="button" class="btn-block share-copy" data-action="share-copy" data-value="' + ui.esc(url) + '">' + ui.esc(t("shareCopy")) + '</button>' +
      nativeBtn +
      '<button type="button" class="btn-block is-alt" data-action="close-share">' + ui.esc(t("shareClose")) + '</button>';
  }

  var sheetOpen = false;
  function hideSheet() {
    sheetOpen = false;
    document.getElementById("share-sheet").classList.remove("is-open");
    if (!P.state.openId) ui.lockScroll(false);
  }
  function showSheet(url, title, text) {
    lastShare = { url: url, title: title, text: text || "" };
    document.getElementById("share-body").innerHTML = sheetHtml(url, title);
    document.getElementById("share-sheet").classList.add("is-open");
    ui.lockScroll(true);
    if (!sheetOpen) { sheetOpen = true; ui.openOverlay(hideSheet); }
  }
  function closeSheet() { if (sheetOpen) ui.closeOverlay(); }

  function native() {
    if (!lastShare.url) return;
    if (window.PleyNative && typeof window.PleyNative.share === "function") {
      try { window.PleyNative.share(lastShare.title, lastShare.text || "", lastShare.url); return; } catch (e) {}
    }
    if (navigator.share) {
      navigator.share({ title: lastShare.title, text: lastShare.text || "", url: lastShare.url }).catch(function () {});
    }
  }

  function openUrl(url, title, text) {
    showSheet(url, title, text);
  }

  function open(app) {
    if (!app) return;
    showSheet(P.urlFor(app), app.name, app.shortDescription || "Discover this app on PleyApp.");
  }

  function openQr(app) {
    open(app);
  }

  function copy(url) {
    copyText(url).then(function () { ui.toast(t("toastCopied")); }, function () { ui.toast(t("toastNoLink")); });
  }

  P.share = { open: open, openQr: openQr, openUrl: openUrl, native: native, close: closeSheet, copy: copy, copyText: copyText, qrSvg: qrSvg };
})();
