/**
 * reviews.js — Play Store style ratings & reviews.
 *  - Inline summary + top reviews on app page (#rv-summary, #rv-list)
 *  - Full page /apps/<id>/reviews/ (summary, bars, filter, sort, list)
 *  - Helpful Yes / No vote, report, edit, delete, "read more", write sheet
 * Ek user = ek review (reviews/<appId>/<uid>).
 */
(function () {
  "use strict";

  var P = Pley, ui = P.ui, t = ui.t, esc = ui.esc;

  var data = { appId: null, list: [], votes: {}, myReview: null, loaded: false };
  var stops = [], uses = {};
  var expanded = {};
  var state = { filter: 0, sort: "helpful" };
  var draft = { stars: 5 };
  var pageApp = null, pushed = false, busy = false;

  var AV = ["#01875f", "#1a73e8", "#e8710a", "#9334e6", "#d93025", "#007b83", "#c2185b", "#5f6368"];
  var THUMB = '<path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/>';
  var DOTS = '<circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/>';
  var ICON_EDIT = '<path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>';
  var ICON_DEL = '<path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>';
  var ICON_FLAG = '<path d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6h-5.6z"/>';

  function ico(path, cls) {
    return '<svg class="rv-ico ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
  }

  var GRID = '<svg class="rp-grid" viewBox="0 0 320 160" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><pattern id="rpdot" width="18" height="18" patternUnits="userSpaceOnUse">' +
    '<circle cx="2" cy="2" r="1.3" style="fill:var(--line)"/></pattern></defs>' +
    '<rect width="320" height="160" style="fill:url(#rpdot)"/>' +
    '<path d="M0 134 C60 90 120 126 170 94 S270 70 320 88" fill="none" style="stroke:var(--brand)" stroke-width="2.5" stroke-linecap="round" opacity=".5"/>' +
    '<path d="M0 150 C70 118 130 146 190 124 S280 112 320 126" fill="none" style="stroke:var(--brand-2)" stroke-width="2" stroke-linecap="round" opacity=".3"/>' +
    '</svg>';

  // ---------- Live data (ek listener, preview + page share kore) ----------
  function stopListening() {
    stops.splice(0).forEach(function (fn) { fn(); });
    data.appId = null; data.list = []; data.votes = {}; data.myReview = null; data.loaded = false;
  }
  function use(name, appId) {
    uses[name] = true;
    if (data.appId === appId && stops.length) return;
    stopListening();
    data.appId = appId;
    stops.push(P.live.listReviews(appId, function (rows) { data.list = rows; data.loaded = true; repaint(); }));
    stops.push(P.live.listVotes(appId, function (v) { data.votes = v; repaint(); }));
    if (P.live.getMyAppReview) {
      P.live.getMyAppReview(appId).then(function (mine) {
        if (data.appId !== appId) return;
        data.myReview = mine;
        repaint();
      });
    }
  }
  function release(name) {
    delete uses[name];
    if (!Object.keys(uses).length) stopListening();
  }

  function myUid() { return P.live.uid(); }
  function mineReview() {
    var u = myUid();
    if (!u) return null;
    for (var i = 0; i < data.list.length; i++) if (data.list[i].id === u) return data.list[i];
    return data.myReview && data.myReview.id === u ? data.myReview : null;
  }
  function helpfulCount(rid) {
    var v = data.votes[rid] || {}, n = 0;
    Object.keys(v).forEach(function (k) { if (v[k] === 1) n++; });
    return n;
  }
  function myVote(rid) {
    var u = myUid(), v = data.votes[rid];
    return (u && v && v[u]) || 0;
  }

  function sorted(mode) {
    var rows = data.list.slice();
    if (mode === "new") rows.sort(function (a, b) { return (b.time || 0) - (a.time || 0); });
    else if (mode === "high") rows.sort(function (a, b) { return b.stars - a.stars || (b.time || 0) - (a.time || 0); });
    else if (mode === "low") rows.sort(function (a, b) { return a.stars - b.stars || (b.time || 0) - (a.time || 0); });
    else if (mode === "helpful") rows.sort(function (a, b) { return helpfulCount(b.id) - helpfulCount(a.id) || (b.time || 0) - (a.time || 0); });
    return rows;
  }

  // ---------- HTML pieces ----------
  function avatar(name, key) {
    var str = String(name || key || "a"), h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    var ch = Array.from(String(name || "A").trim())[0] || "A";
    var found = data.list.filter(function (r) { return r.id === key; })[0];
    var photo = found && found.photoURL ? ui.safeUrl(found.photoURL, true) : "";
    var fallback = '<span class="rv-av" style="background:' + AV[h % AV.length] + (photo ? ';display:none' : '') + '">' + esc(ch.toUpperCase()) + '</span>';
    return photo
      ? '<img class="rv-av" src="' + esc(photo) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'grid\'">' + fallback
      : fallback;
  }

  function cardHtml(r) {
    var me = myUid() && r.id === myUid();
    var text = r.text || "";
    var cut = text.length > 200 && !expanded[r.id];
    var shown = cut ? text.slice(0, 200).trim() + "…" : text;
    var n = helpfulCount(r.id), mv = myVote(r.id);

    var vote = me ? "" :
      '<div class="rv-helpful"><span>' + esc(t("wasHelpful")) + '</span>' +
        '<button class="rv-pill' + (mv === 1 ? " is-on" : "") + '" data-action="rv-vote" data-id="' + esc(r.id) + '" data-value="1" aria-pressed="' + (mv === 1) + '">' +
          ico(THUMB) + esc(t("yes")) + '</button>' +
        '<button class="rv-pill' + (mv === -1 ? " is-on" : "") + '" data-action="rv-vote" data-id="' + esc(r.id) + '" data-value="-1" aria-pressed="' + (mv === -1) + '">' +
          ico(THUMB, "rv-ico--down") + esc(t("no")) + '</button></div>';

    return '<article class="rv-card">' +
      '<div class="rv-card__head">' + avatar(r.name, r.id) +
        '<div class="rv-card__who"><b>' + esc(r.name || t("anonymous")) + '</b>' +
          (me ? '<em>' + esc(t("reviewYou")) + '</em>' : '') + '</div>' +
        '<button class="rv-dots" data-action="rv-menu" data-id="' + esc(r.id) + '" aria-label="More">' + ico(DOTS) + '</button>' +
      '</div>' +
      '<div class="rv-card__meta">' + P.art.starRow(r.stars, 13) + '<span>' + esc(ui.fmtDate(r.time)) + '</span></div>' +
      (shown ? '<p class="rv-card__text">' + esc(shown) + '</p>' : '') +
      (cut ? '<button class="rv-more" data-action="rv-more" data-id="' + esc(r.id) + '">' + esc(t("readMore")) + '</button>' : '') +
      (r.reply && r.reply.text
        ? '<div class="rv-reply"><b>' + esc(t("devReply")) + '</b><small>' + esc(ui.fmtDate(r.reply.time)) + '</small><p>' + esc(r.reply.text) + '</p></div>'
        : '') +
      (n > 0 ? '<small class="rv-count">' + esc(n === 1 ? t("helpfulSingle") : t("helpfulCount", { n: ui.compact(n) })) + '</small>' : '') +
      vote +
    '</article>';
  }

  function summaryHtml(appId) {
    var s = ui.liveStat(appId);
    var totalRatings = Math.max(0, Number(s.ratingCount) || 0);
    var max = Math.max.apply(null, s.dist.concat([1]));
    var bars = [5, 4, 3, 2, 1].map(function (n) {
      var count = Math.max(0, Number(s.dist[n - 1]) || 0);
      var percent = totalRatings ? Math.round(count / totalRatings * 100) : 0;
      return '<div class="rv-bar"><span>' + n + '★</span><div class="rv-bar__track"><i style="width:' +
        Math.round(count / max * 100) + '%"></i></div><small>' + esc(ui.compact(count)) + '</small><small>' + percent + '%</small></div>';
    }).join("");
    var score = s.rating == null ? 0 : s.rating;
    return '<div class="rv-sum">' +
      '<div class="rv-sum__left"><div class="rv-big">' + score.toFixed(1) + '</div>' +
        P.art.starRow(score, 15) +
        '<small>' + esc(ui.compact(totalRatings)) + " " + esc(totalRatings === 1 ? t("ratingSingle") : t("ratings")) + '</small></div>' +
      '<div class="rv-bars">' + bars + '</div></div>';
  }

  function rateRowHtml(appId) {
    var mine = mineReview();
    if (mine) {
      if (!isOpen()) {
        return '<button type="button" class="rv-rate rv-rate--done" data-action="rv-open" data-id="' + esc(appId) + '">' +
          '<b>Your review: ' + mine.stars + ' ★</b>' +
          '<small>Tap to view all reviews or edit yours</small></button>';
      }
      return "";
    }
    var my = P.live.myRating(appId), stars = "";
    for (var i = 1; i <= 5; i++) {
      stars += '<button class="rv-rate__star" data-action="rv-write" data-value="' + i + '" aria-label="' + i + ' star">' +
        P.art.star(i <= my ? 1 : 0, 34) + '</button>';
    }
    var heading = my ? "Your rating: " + my + " ★" : t("rateThis");
    var sub = my ? "Tap a star to update your rating or add a written review" : t("tellOthers");
    return '<div class="rv-rate"><b>' + esc(heading) + '</b><small>' + esc(sub) + '</small>' +
      '<div class="rv-rate__stars">' + stars + '</div></div>';
  }

  // ---------- Paint ----------
  function emptyHtml(msg) { return '<p class="rv-empty">' + esc(msg) + '</p>'; }

  function paintInline() {
    var sum = document.getElementById("rv-summary");
    if (!sum || !P.state.openId || data.appId !== P.state.openId) return;
    sum.innerHTML = summaryHtml(data.appId) + rateRowHtml(data.appId);
  }

  function paintPage() {
    if (!isOpen() || !data.appId) return;
    var id = data.appId;
    document.getElementById("rp-summary").innerHTML = summaryHtml(id);
    document.getElementById("rp-rate").innerHTML = rateRowHtml(id);

    document.getElementById("rp-filters").innerHTML = [0, 5, 4, 3, 2, 1].map(function (n) {
      return '<button class="chip' + (state.filter === n ? " is-on" : "") + '" data-action="rv-filter" data-value="' + n + '">' +
        (n ? n + " ★" : esc(t("filterAll"))) + '</button>';
    }).join("");

    var sortEl = document.getElementById("rp-sort");
    if (sortEl && sortEl.value !== state.sort) sortEl.value = state.sort;

    var rows = sorted(state.sort).filter(function (r) { return !state.filter || Math.round(r.stars) === state.filter; });
    document.getElementById("rp-list").innerHTML = !data.loaded ? emptyHtml(t("reviewsLoading"))
      : rows.length ? rows.map(cardHtml).join("")
      : emptyHtml(data.list.length ? t("filterEmpty") : t("noReviews"));
  }

  function repaint() { paintInline(); paintPage(); }

  // ---------- Page open / close ----------
  function pageEl() { return document.getElementById("reviews-page"); }
  function isOpen() { return pageEl().classList.contains("is-open"); }

  function renderPage(app) {
    pageEl().innerHTML =
      '<div class="rp">' +
        '<div class="rp-top">' +
          '<button class="icon-btn" data-action="rv-close" aria-label="' + esc(t("back")) + '">' + P.art.uiIcon("back") + '</button>' +
          '<div class="rp-top__text"><b>' + esc(t("reviewsPage")) + '</b><small>' + esc(app.name) + '</small></div>' +
        '</div>' +
        '<div class="rp-cols">' +
          '<aside class="rp-side"><div class="rp-hero">' + GRID + '<div id="rp-summary"></div></div>' +
            '<div id="rp-rate"></div></aside>' +
          '<div class="rp-main">' +
            '<div class="rp-tools"><div class="chips" id="rp-filters"></div>' +
              '<select class="sort-select" id="rp-sort" aria-label="Sort">' +
                '<option value="helpful">' + esc(t("sortHelpful")) + '</option>' +
                '<option value="new">' + esc(t("sortNewest")) + '</option>' +
                '<option value="high">' + esc(t("sortHighest")) + '</option>' +
                '<option value="low">' + esc(t("sortLowest")) + '</option>' +
              '</select></div>' +
            '<div class="rp-list" id="rp-list"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function open(appId, options) {
    options = options || {};
    var app = P.find(appId);
    if (!app) return;
    if (!options.fromUrl && !pushed) {
      var target = new URL(P.urlFor(app) + "reviews/");
      if (location.pathname !== target.pathname) {
        history.pushState({ pleyReviews: true }, "", target.pathname);
        pushed = true;
      }
    }
    pageApp = appId;
    state.filter = 0; state.sort = "helpful";
    use("page", appId);
    renderPage(app);
    var el = pageEl();
    el.classList.add("is-open");
    el.scrollTop = 0;
    ui.lockScroll(true);
    document.title = t("reviewsPage") + " - " + app.name + " - " + (P.config.site.name || "PleyApp");
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = P.urlFor(app) + "reviews/";
    paintPage();
  }

  // URL na chhuye hide (popstate er shomoy)
  function hide() {
    if (!isOpen()) return;
    pushed = false;
    pageEl().classList.remove("is-open");
    release("page");
    ui.lockScroll(!!P.state.openId);
    var app = P.state.openId ? P.find(P.state.openId) : null;
    document.title = app ? (app.name + " - " + (P.config.site.name || "PleyApp")) : (P.config.site.name || "PleyApp");
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = app ? P.urlFor(app) : (location.origin + "/");
  }

  // Back arrow
  function close() {
    if (!isOpen()) return;
    var wasPushed = pushed, app = P.find(pageApp);
    hide();
    if (wasPushed) history.back();
    else if (app) {
      history.replaceState({ pleyDetail: true }, "", new URL(P.urlFor(app)).pathname);
      if (P.state.openId !== app.id) P.preview.open(app.id, { fromUrl: true });
    }
  }

  // ---------- Vote ----------
  function vote(rid, val) {
    if (!myUid()) { ui.toast(t("errAuth")); return; }
    var next = myVote(rid) === val ? 0 : val;
    var u = myUid();
    data.votes[rid] = data.votes[rid] || {};
    var previous = myVote(rid);
    if (next) data.votes[rid][u] = next; else delete data.votes[rid][u];
    repaint();
    P.live.vote(data.appId, rid, next).catch(function () {
      data.votes[rid] = data.votes[rid] || {};
      if (previous) data.votes[rid][u] = previous; else delete data.votes[rid][u];
      repaint();
      ui.toast(t("errSave"));
    });
  }

  // ---------- Sheets ----------
  function menuItem(action, id, icon, label, danger) {
    return '<button class="rv-menu__item' + (danger ? " is-danger" : "") + '" data-action="' + action + '" data-id="' + esc(id || "") + '">' +
      ico(icon) + '<span>' + esc(label) + '</span></button>';
  }

  function openMenu(rid) {
    var mine = myUid() && rid === myUid();
    ui.showSheet('<div class="rv-menu">' + (mine
      ? menuItem("rv-edit", rid, ICON_EDIT, t("menuEdit")) + menuItem("rv-del-ask", rid, ICON_DEL, t("menuDelete"), true)
      : menuItem("rv-report-ask", rid, ICON_FLAG, t("menuReport"))) + '</div>');
  }

  function askDelete() {
    ui.showSheet('<div class="rv-confirm"><h3>' + esc(t("deleteTitle")) + '</h3><p>' + esc(t("deleteText")) + '</p>' +
      '<div class="rv-confirm__btns"><button class="btn-sm is-alt" data-action="rv-sheet-close">' + esc(t("rvCancel")) + '</button>' +
      '<button class="btn-sm is-danger" data-action="rv-del">' + esc(t("menuDelete")) + '</button></div></div>');
  }

  function doDelete() {
    if (busy) return;
    busy = true;
    P.live.deleteReview(data.appId).then(function () {
      ui.toast(t("reviewDeleted"));
      ui.closeSheet();
      P.refresh();
    }).catch(function () { ui.toast(t("errSave")); }).then(function () { busy = false; });
  }

  function askReport(rid) {
    if (P.live.hasReported(rid)) { ui.closeSheet(); ui.toast(t("reportAlready")); return; }
    var reasons = [["spam", "reportSpam"], ["offensive", "reportOffensive"], ["irrelevant", "reportIrrelevant"], ["other", "reportOther"]];
    ui.showSheet('<div class="rv-confirm"><h3>' + esc(t("reportTitle")) + '</h3>' +
      '<div class="rv-menu">' + reasons.map(function (x) {
        return '<button class="rv-menu__item" data-action="rv-report" data-id="' + esc(rid) + '" data-value="' + x[0] + '"><span>' + esc(t(x[1])) + '</span></button>';
      }).join("") + '</div></div>');
  }

  function doReport(rid, reason) {
    P.live.report(data.appId, rid, reason).then(function (res) {
      ui.toast(t(res === "already" ? "reportAlready" : "reportThanks"));
      ui.closeSheet();
    }).catch(function () { ui.toast(myUid() ? t("errSave") : t("errAuth")); });
  }

  function pickerHtml(n) {
    var s = "";
    for (var i = 1; i <= 5; i++) {
      s += '<button type="button" class="rv-pick" data-action="rv-pick" data-value="' + i + '" aria-label="' + i + ' star">' +
        P.art.star(i <= n ? 1 : 0, 38) + '</button>';
    }
    return s;
  }

  function openWrite(stars) {
    if (!P.account.requireMember(function () { openWrite(stars); }, { type: "reviewWrite", stars: Number(stars) || 5 })) return;
    var app = P.find(data.appId);
    if (!app) return;
    var mine = mineReview();
    draft.stars = stars || (mine ? mine.stars : P.live.myRating(data.appId)) || 5;
    draft.edit = !!mine;
    var currentUser = P.live.currentUser();
    var name = mine ? (mine.name || "") : "";
    if (!mine) {
      try { name = localStorage.getItem("pley.name") || ""; } catch (e) { /* optional */ }
      if (!name && currentUser && currentUser.displayName) name = currentUser.displayName;
    }
    var text = mine ? (mine.text || "") : "";
    ui.showSheet(
      '<div class="rv-write">' +
        '<div class="rv-write__app">' + P.art.appIcon(app, 46) +
          '<div><b>' + esc(app.name) + '</b><small>' + esc(t("writeNote")) + '</small></div></div>' +
        '<div class="rv-write__stars" id="rv-pick">' + pickerHtml(draft.stars) + '</div>' +
        '<input id="rv-name" maxlength="30" autocomplete="nickname" placeholder="' + esc(t("reviewName")) + '" value="' + esc(name) + '">' +
        '<textarea id="rv-text" maxlength="300" placeholder="' + esc(t("reviewPlaceholder")) + '">' + esc(text) + '</textarea>' +
        '<div class="rv-write__foot"><small id="rv-count">' + text.length + '/300</small>' +
          '<div><button class="btn-sm is-alt" data-action="rv-sheet-close">' + esc(t("rvCancel")) + '</button>' +
          '<button class="btn-sm" id="rv-post" data-action="rv-post">' + esc(t("postBtn")) + '</button></div></div>' +
      '</div>');
  }

  function pickStars(n) {
    draft.stars = n;
    var el = document.getElementById("rv-pick");
    if (el) el.innerHTML = pickerHtml(n);
  }

  function post() {
    if (busy) return;
    var text = (document.getElementById("rv-text").value || "").trim();
    var currentUser = P.live.currentUser();
    var typedName = (document.getElementById("rv-name").value || "").trim();
    var name = typedName || (currentUser && currentUser.displayName) || "";
    var btn = document.getElementById("rv-post");
    var appId = data.appId;

    if (draft.edit && !text) { ui.toast(t("reviewEmpty")); return; }
    busy = true;
    btn.disabled = true;
    btn.textContent = t("posting");
    if (typedName) { try { localStorage.setItem("pley.name", typedName); } catch (e) { /* optional */ } }

    var job;
    if (!text) job = P.live.rate(appId, draft.stars).then(function (ok) { if (!ok) throw new Error("fail"); return "rated"; });
    else if (draft.edit) job = P.live.updateReview(appId, name, draft.stars, text);
    else job = P.live.submitReview(appId, name, draft.stars, text);

    job.then(function (res) {
      ui.toast(res === "rated" ? t("thanksRated") :
        res === "saved-rating-sync-warning" ? "Review saved. Rating summary may take a moment to update." : t("reviewThanks"));
      ui.closeSheet();
      P.refresh();
    }).catch(function (err) {
      var msg = err && err.message ? err.message : "";
      ui.toast(msg === "nouid" ? t("errAuth") : /permission/i.test(msg) ? t("errPermission") : t("errSave"));
      btn.disabled = false;
      btn.textContent = t("postBtn");
    }).then(function () { busy = false; });
  }

  document.addEventListener("input", function (e) {
    if (e.target.id !== "rv-text") return;
    var c = document.getElementById("rv-count");
    if (c) c.textContent = e.target.value.length + "/300";
  });

  // ---------- Action router (app.js theke) ----------
  function handle(action, id, value) {
    switch (action) {
      case "rv-open": open(id); break;
      case "rv-close": close(); break;
      case "rv-write": {
        var pickedStars = Number(value) || 0;
        if (!isOpen() && (id || data.appId)) open(id || data.appId);
        openWrite(pickedStars);
        break;
      }
      case "rv-edit": openWrite(0); break;
      case "rv-pick": pickStars(Number(value)); break;
      case "rv-post": post(); break;
      case "rv-sheet-close": ui.closeSheet(); break;
      case "rv-vote": vote(id, Number(value)); break;
      case "rv-more": expanded[id] = true; repaint(); break;
      case "rv-menu": openMenu(id); break;
      case "rv-del-ask": askDelete(); break;
      case "rv-del": doDelete(); break;
      case "rv-report-ask": askReport(id); break;
      case "rv-report": doReport(id, value); break;
      case "rv-filter": state.filter = Number(value); paintPage(); break;
    }
  }

  function setSort(v) { state.sort = v; paintPage(); }

  P.reviews = {
    use: use, release: release, repaint: repaint,
    open: open, close: close, hide: hide, isOpen: isOpen,
    handle: handle, setSort: setSort, paint: repaint
  };
})();
