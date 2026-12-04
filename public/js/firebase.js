/**
 * firebase.js — Realtime Database: stats, daily trending, reviews, votes, reports, push, connection status.
 */
(function () {
  "use strict";
  var P = Pley;

  var firebaseConfig = window.__PLEY_FIREBASE_CONFIG__ || {};

  var VAPID = (P.config.push && P.config.push.vapidKey) || "";
  var KEY = {
    rated: "pley.rated.", mine: "pley.myreview.", reported: "pley.reported.",
    notifyDismissed: "pley.notifyDismissed"
  };

  var db = null, auth = null, messaging = null, uid = null;
  var counts = {}, daily = {}, ratingCache = {}, ratingRef = null;
  var ready = false, readyCbs = [];
  var status = "connecting", statusCbs = [];
  var viewed = {};
  var refreshTimer = null, lastErrToast = 0;

  function t(k) { return P.ui ? P.ui.t(k) : k; }
  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* local storage is optional */ } }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* local storage is optional */ } }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(back) {
    var d = new Date();
    d.setDate(d.getDate() - (back || 0));
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () { if (P.refresh) P.refresh(); }, 250);
  }
  function markReady() {
    if (ready) return;
    ready = true;
    readyCbs.splice(0).forEach(function (fn) { fn(); });
  }
  function onReady(fn) { if (ready) fn(); else readyCbs.push(fn); }

  function setStatus(s) {
    if (status === s) return;
    status = s;
    statusCbs.forEach(function (fn) { fn(s); });
  }
  function onStatus(fn) { statusCbs.push(fn); fn(status); }

  function reportError(err) {
    var msg = (err && err.message) || String(err);
    console.warn("firebase:", msg);
    var now = Date.now();
    if (now - lastErrToast < 8000) return;
    lastErrToast = now;
    P.ui.toast(/permission/i.test(msg) ? t("errPermission") : t("errSave"));
  }

  function init() {
    if (!window.firebase || !firebase.database || !firebaseConfig.apiKey || !firebaseConfig.databaseURL || !firebaseConfig.projectId) {
      setStatus("offline");
      markReady();
      return;
    }
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    db = firebase.database();

    if (firebase.auth) {
      auth = firebase.auth();
      auth.onAuthStateChanged(function (u) {
        uid = u ? u.uid : null;
        bindUserRatings(u);
        if (P.account) P.account.onAuthChanged(u);
        scheduleRefresh();
        if (!u) auth.signInAnonymously().catch(reportError);
      });
    }

    db.ref(".info/connected").on("value", function (snap) {
      setStatus(snap.val() === true ? "live" : "offline");
    });
    setTimeout(function () {
      if (status === "connecting") {
        console.warn("RTDB: connect hoyni. databaseURL check koro:", firebaseConfig.databaseURL);
        setStatus("offline");
      }
    }, 8000);

    db.ref("stats").on("value", function (snap) {
      counts = snap.val() || {};
      markReady();
      scheduleRefresh();
    }, function (err) { reportError(err); markReady(); });

    db.ref("daily").orderByKey().startAt(dayKey(6)).on("value", function (snap) {
      daily = snap.val() || {};
      scheduleRefresh();
    }, function (err) { reportError(err); });

    // Admin-managed catalog and public site metadata (Spark-compatible RTDB).
    db.ref("catalog/apps").on("value", function (snap) {
      var remote = snap.val() || {};
      if (P.setRemoteCatalog) P.setRemoteCatalog(remote);
    }, function (err) { console.warn("catalog listener:", err.message); });
    db.ref("sitePublic").on("value", function (snap) {
      var cfg = snap.val() || {};
      if (P.applyRemoteSiteSettings) P.applyRemoteSiteSettings(cfg);
    }, function (err) { console.warn("site settings listener:", err.message); });
    db.ref("sponsors").on("value", function(snap){ P.sponsors=snap.val()||{}; scheduleRefresh(); }, function(err){ console.warn("sponsors:",err.message); });
    db.ref("notices").on("value", function(snap){ P.notices=snap.val()||{}; scheduleRefresh(); }, function(err){ console.warn("notices:",err.message); });
    setupMessaging();
  }

  function setupMessaging() {
    if (!VAPID || !window.firebase || !firebase.messaging) return;
    var supported;
    try {
      supported = typeof firebase.messaging.isSupported === "function" ? firebase.messaging.isSupported() : true;
    } catch (e) { return; }
    Promise.resolve(supported).then(function (ok) {
      if (!ok) return;
      try {
        messaging = firebase.messaging();
        messaging.onMessage(function (payload) {
          var n = payload.notification || {};
          if (n.title) P.ui.toast(n.title);
          scheduleRefresh();
        });
      } catch (e) { messaging = null; }
    }).catch(function () { messaging = null; });
  }

  function stat(appId) {
    var s = counts[appId] || {};
    var dist = [1, 2, 3, 4, 5].map(function (n) { return Math.max(0, Math.floor(Number(s.dist && s.dist["s" + n]) || 0)); });
    var count = Math.max(0, Math.floor(Number(s.ratingCount) || 0));
    var sum = Math.max(0, Number(s.ratingSum) || 0);
    // The 1–5 distribution is the best source for repairing stale aggregate fields.
    var distCount = dist.reduce(function (a, b) { return a + b; }, 0);
    var distSum = dist.reduce(function (a, n, i) { return a + n * (i + 1); }, 0);
    if (distCount) { count = distCount; sum = distSum; }
    var average = count ? Math.max(0, Math.min(5, sum / count)) : null;
    return {
      views: Math.max(0, Number(s.views) || 0),
      downloads: Math.max(0, Number(s.downloads) || 0),
      saves: Math.max(0, Number(s.saves) || 0),
      rating: average,
      ratingCount: count,
      dist: dist
    };
  }

  function trending(limit) {
    var totals = {};
    Object.keys(daily).forEach(function (day) {
      var row = daily[day] || {};
      Object.keys(row).forEach(function (id) {
        totals[id] = (totals[id] || 0) + ((row[id] && row[id].downloads) || 0);
      });
    });
    return Object.keys(totals)
      .filter(function (id) { return totals[id] > 0; })
      .sort(function (a, b) { return totals[b] - totals[a]; })
      .slice(0, limit)
      .map(function (id) { return { id: id, count: totals[id] }; });
  }

  function increment(path) {
    if (!db) return;
    db.ref(path).transaction(function (v) { return (Number(v) || 0) + 1; }).catch(reportError);
  }
  function trackView(appId) {
    if (viewed[appId]) return;
    viewed[appId] = true;
    increment("stats/" + appId + "/views");
    increment("daily/" + dayKey(0) + "/" + appId + "/views");
  }
  function trackDownload(appId) {
    increment("stats/" + appId + "/downloads");
    increment("daily/" + dayKey(0) + "/" + appId + "/downloads");
  }

  function setSaves(appId, delta) {
    if (!db) return;
    db.ref("stats/" + appId + "/saves").transaction(function (v) {
      return Math.max(0, (v || 0) + delta);
    }).catch(reportError);
  }

  function bindUserRatings(user) {
    if (ratingRef) { ratingRef.off(); ratingRef = null; }
    ratingCache = {};
    if (db && user && !user.isAnonymous) {
      ratingRef = db.ref("userRatings/" + user.uid);
      ratingRef.on("value", function (snap) { ratingCache = snap.val() || {}; scheduleRefresh(); });
    }
  }

  function myRating(appId) { return Number(ratingCache[appId]) || 0; }

  function tx(path, fn) { return db.ref(path).transaction(fn); }

  // Each signed-in account has exactly one server-side rating per app.
  function rate(appId, n) {
    if (!db || !uid || !isMember()) return Promise.resolve(false);
    var path = "userRatings/" + uid + "/" + appId, old = 0;
    return db.ref(path).transaction(function (v) { old = Number(v) || 0; return n; }).then(function (result) {
      if (!result.committed) return false;
      old = Number(old) || 0;
      ratingCache[appId] = n;
      if (old === n) return true;
      var base = "stats/" + appId + "/", ops = [
        tx(base + "ratingSum", function (v) { return Math.max(0, (v || 0) + n - old); })
      ];
      if (!old) ops.push(tx(base + "ratingCount", function (v) { return (v || 0) + 1; }));
      if (old) ops.push(tx(base + "dist/s" + old, function (v) { return Math.max(0, (v || 0) - 1); }));
      ops.push(tx(base + "dist/s" + n, function (v) { return (v || 0) + 1; }));
      return Promise.all(ops).then(function () { return true; });
    }).catch(function (e) { reportError(e); return false; });
  }

  function unrate(appId) {
    if (!db || !uid || !isMember()) return Promise.resolve(true);
    var path = "userRatings/" + uid + "/" + appId, old = 0;
    return db.ref(path).transaction(function (v) { old = Number(v) || 0; return null; }).then(function (result) {
      if (!result.committed || !old) return true;
      delete ratingCache[appId];
      var base = "stats/" + appId + "/";
      return Promise.all([
        tx(base + "ratingSum", function (v) { return Math.max(0, (v || 0) - old); }),
        tx(base + "ratingCount", function (v) { return Math.max(0, (v || 0) - 1); }),
        tx(base + "dist/s" + old, function (v) { return Math.max(0, (v || 0) - 1); })
      ]).then(function () { return true; });
    }).catch(function (e) { reportError(e); return false; });
  }

  // ---------- Reviews: reviews/<appId>/<uid> (ek user = ek review) ----------
  function myReviewId() { return uid || ""; }
  function hasReviewed(appId) { return !!storageGet(KEY.mine + appId); }

  function submitReview(appId, name, stars, text) {
    if (!db) return Promise.reject(new Error("offline"));
    if (!uid) return Promise.reject(new Error("nouid"));
    if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) return Promise.reject(new Error("member"));
    var payload = {
      stars: stars,
      text: text.slice(0, 300),
      time: firebase.database.ServerValue.TIMESTAMP
    };
    if (name) payload.name = name.slice(0, 40);
    var profile = currentUser();
    if (profile && profile.photoURL) payload.photoURL = profile.photoURL;
    return db.ref("reviews/" + appId + "/" + uid).set(payload).then(function () {
      return rate(appId, stars).then(function (ok) {
        storageSet(KEY.mine + appId, "1");
        return ok ? "ok" : "saved-rating-sync-warning";
      });
    });
  }

  function updateReview(appId, name, stars, text) {
    if (!db || !uid || !auth || !auth.currentUser || auth.currentUser.isAnonymous) return Promise.reject(new Error("member"));
    return db.ref("reviews/" + appId + "/" + uid).update({
      stars: stars,
      text: text.slice(0, 300),
      name: name ? name.slice(0, 40) : null,
      photoURL: (currentUser() && currentUser().photoURL) || null,
      time: firebase.database.ServerValue.TIMESTAMP
    }).then(function () { return rate(appId, stars); }).then(function (ok) { return ok ? "ok" : "saved-rating-sync-warning"; });
  }

  function deleteReview(appId) {
    if (!db || !uid) return Promise.reject(new Error("nouid"));
    return db.ref("reviews/" + appId + "/" + uid).remove().then(function () {
      storageRemove(KEY.mine + appId);
      return unrate(appId);
    });
  }

  function listReviews(appId, cb) {
    if (!db) { cb([]); return function () {}; }
    var ref = db.ref("reviews/" + appId).orderByChild("time").limitToLast(100);
    var handler = function (snap) {
      var list = [];
      snap.forEach(function (c) {
        var v = c.val() || {};
        v.id = c.key;
        list.push(v);
      });
      list.reverse();
      cb(list);
    };
    ref.on("value", handler, function (err) { reportError(err); cb([]); });
    return function () { ref.off("value", handler); };
  }

  // votes: { rid: { uid: 1 | -1 } }
  function listVotes(appId, cb) {
    if (!db) { cb({}); return function () {}; }
    var ref = db.ref("reviewVotes/" + appId);
    var handler = function (snap) { cb(snap.val() || {}); };
    ref.on("value", handler, function () { cb({}); });
    return function () { ref.off("value", handler); };
  }

  function vote(appId, rid, val) {
    if (!db || !uid) return Promise.reject(new Error("nouid"));
    var ref = db.ref("reviewVotes/" + appId + "/" + rid + "/" + uid);
    return (val ? ref.set(val) : ref.remove()).catch(function (e) { reportError(e); throw e; });
  }

  function hasReported(rid) { return !!storageGet(KEY.reported + rid); }
  function report(appId, rid, reason) {
    if (!db || !uid) return Promise.reject(new Error("nouid"));
    if (hasReported(rid)) return Promise.resolve("already");
    var ref = db.ref("reports/" + appId + "/" + rid + "/" + uid);
    return ref.once("value").then(function (snap) {
      if (snap.exists()) { storageSet(KEY.reported + rid, "1"); return "already"; }
      return ref.set({
        reason: reason,
        time: firebase.database.ServerValue.TIMESTAMP
      }).then(function () {
        storageSet(KEY.reported + rid, "1");
        return "ok";
      });
    });
  }

  // ---------- Account / cloud saves ----------
  function checkAccountStatus(userId) {
    if (!db || !userId) return Promise.resolve(false);
    return db.ref("accounts/" + userId + "/status").once("value").then(function(snap){
      var banned = snap.val() === "banned" || snap.val() === false;
      if (banned && auth && auth.currentUser && auth.currentUser.uid === userId) return auth.signOut().then(function(){ throw new Error("This account has been disabled. Contact PleyApp support."); });
      return banned;
    });
  }

  function currentUser() { return auth && auth.currentUser; }
  function isMember() { var u = currentUser(); return !!(u && !u.isAnonymous); }
  function authState(fn) { if (auth) auth.onAuthStateChanged(fn); }
  function requireAuthInstance() {
    if (!auth) return Promise.reject(new Error("Firebase authentication is not configured."));
    return null;
  }
  function signInEmail(email, password) { return requireAuthInstance() || auth.signInWithEmailAndPassword(email, password); }
  function createEmail(email, password, name) {
    return requireAuthInstance() || auth.createUserWithEmailAndPassword(email, password).then(function (cred) {
      return cred.user.updateProfile({ displayName: name || email.split("@")[0] }).then(function () { return cred; });
    });
  }
  function signInGoogle() {
    if (!auth) return requireAuthInstance();
    var provider = new firebase.auth.GoogleAuthProvider();
    return auth.signInWithPopup(provider).catch(function (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") return auth.signInWithRedirect(provider);
      throw err;
    });
  }
  function resetPassword(email) { return requireAuthInstance() || auth.sendPasswordResetEmail(email); }
  function signOut() { return requireAuthInstance() || auth.signOut(); }
  function reauthenticateForDelete(password) {
    var u = currentUser();
    if (!u || u.isAnonymous) return Promise.reject(new Error("no-member"));
    var providers = (u.providerData || []).map(function (p) { return p.providerId; });
    if (providers.indexOf("password") !== -1) {
      if (!password) return Promise.reject(Object.assign(new Error("Enter your password to confirm account deletion."), { code: "app/password-required" }));
      var credential = firebase.auth.EmailAuthProvider.credential(u.email, password);
      return u.reauthenticateWithCredential(credential);
    }
    if (providers.indexOf("google.com") !== -1) {
      return u.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
    }
    return Promise.reject(new Error("Please sign out and sign in again before deleting your account."));
  }
  function deleteAccount() {
    var u = currentUser(); if (!u || u.isAnonymous) return Promise.reject(new Error("no-member"));
    return db.ref("reviews").once("value").then(function (snap) {
      var jobs=[];
      snap.forEach(function (app) {
        var row=app.child(u.uid);
        if(row.exists()){
          var review=row.val()||{}, id=app.key;
          jobs.push(Promise.all([
            db.ref("reviews/"+id+"/"+u.uid).remove()
          ]));
        }
      });
      return Promise.all(jobs);
    }).then(function(){return db.ref("userRatings/"+u.uid).once("value");}).then(function(snap){
      var jobs=[];snap.forEach(function(item){var id=item.key, stars=Number(item.val())||0;var work=[];if(stars){work.push(
        db.ref("stats/"+id+"/ratingSum").transaction(function(v){return Math.max(0,(v||0)-stars);}),
        db.ref("stats/"+id+"/ratingCount").transaction(function(v){return Math.max(0,(v||0)-1);}),
        db.ref("stats/"+id+"/dist/s"+stars).transaction(function(v){return Math.max(0,(v||0)-1);})
      );}work.push(item.ref.remove());jobs.push(Promise.all(work));});return Promise.all(jobs);
    }).then(function(){return db.ref("reviewVotes").once("value");}).then(function(snap){
      var jobs=[];snap.forEach(function(app){app.forEach(function(review){if(review.hasChild(u.uid))jobs.push(db.ref("reviewVotes/"+app.key+"/"+review.key+"/"+u.uid).remove());});});return Promise.all(jobs);
    }).then(function(){return db.ref("accounts/"+u.uid+"/savedApps").once("value");}).then(function(snap){
      var jobs=[];snap.forEach(function(item){jobs.push(db.ref("stats/"+item.key+"/saves").transaction(function(v){return Math.max(0,(v||0)-1);}));});return Promise.all(jobs);
    }).then(function(){return db.ref("accounts/"+u.uid).remove();}).then(function(){return u.delete();});
  }
  function getMyReviews() {
    var u=currentUser(); if(!db||!u||u.isAnonymous)return Promise.resolve([]);
    return db.ref("reviews").once("value").then(function(snap){var rows=[];snap.forEach(function(app){var r=app.child(u.uid);if(r.exists()){var v=r.val()||{};v.appId=app.key;rows.push(v);}});return rows.sort(function(a,b){return (b.time||0)-(a.time||0);});});
  }
  function watchSaved(cb) {
    var u=currentUser(); if (!db || !u || u.isAnonymous) { cb([]); return function(){}; }
    var ref=db.ref("accounts/"+u.uid+"/savedApps"), fn=function(s){ cb(Object.keys(s.val()||{})); };
    ref.on("value",fn); return function(){ref.off("value",fn);};
  }
  function setCloudSaved(appId, saved) {
    var u=currentUser(); if (!db || !u || u.isAnonymous) return Promise.reject(new Error("member"));
    var ref=db.ref("accounts/"+u.uid+"/savedApps/"+appId);
    return ref.once("value").then(function(snap){
      var existed=snap.exists();
      if(saved===existed) return;
      return (saved ? ref.set(firebase.database.ServerValue.TIMESTAMP) : ref.remove()).then(function(){
        return db.ref("stats/"+appId+"/saves").transaction(function(v){return Math.max(0,(v||0)+(saved?1:-1));}).catch(function (e) { console.warn("save counter update:", e.message); });
      });
    });
  }
  function importLocalSaved(ids) {
    var u = currentUser();
    if (!db || !u || u.isAnonymous) return Promise.reject(new Error("member"));
    var unique = Array.from(new Set((ids || []).filter(function (id) {
      return typeof id === "string" && id.length > 0 && !/[.#$\[\]\/]/.test(id);
    })));
    return Promise.all(unique.map(function (id) {
      var ref = db.ref("accounts/" + u.uid + "/savedApps/" + id);
      return ref.once("value").then(function (snap) {
        if (snap.exists()) return false;
        return ref.set(firebase.database.ServerValue.TIMESTAMP).then(function () {
          return db.ref("stats/" + id + "/saves").transaction(function (v) { return Math.max(0, (Number(v) || 0) + 1); }).catch(function (e) { console.warn("save counter update:", e.message); });
        }).then(function () { return true; });
      });
    }));
  }

  // ---------- Notifications ----------
  function notifyState() {
    if (!messaging || !("Notification" in window)) return "unsupported";
    return Notification.permission;
  }
  function notifyDismissed() { return !!storageGet(KEY.notifyDismissed); }
  function dismissNotify() { storageSet(KEY.notifyDismissed, "1"); }

  function enablePush() {
    if (!messaging) return Promise.resolve("unsupported");
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") return perm;
      return navigator.serviceWorker.ready.then(function (reg) {
        return messaging.getToken({ vapidKey: VAPID, serviceWorkerRegistration: reg });
      }).then(function (token) {
        if (!token) return "notoken";
        var key = token.replace(/[.#$\[\]\/]/g, "_");
        return db.ref("tokens/" + key).set({
          t: firebase.database.ServerValue.TIMESTAMP,
          ua: navigator.userAgent.slice(0, 120)
        }).then(function () { return "granted"; });
      });
    });
  }

  P.live = {
    init: init,
    onReady: onReady,
    onStatus: onStatus,
    uid: function () { return uid; },
    currentUser: currentUser, isMember: isMember, authState: authState, checkAccountStatus: checkAccountStatus,
    signInEmail: signInEmail, createEmail: createEmail, signInGoogle: signInGoogle,
    resetPassword: resetPassword, signOut: signOut, reauthenticateForDelete: reauthenticateForDelete, deleteAccount: deleteAccount,
    watchSaved: watchSaved, getMyReviews: getMyReviews, setCloudSaved: setCloudSaved, importLocalSaved: importLocalSaved,
    stat: stat,
    trending: trending,
    trackView: trackView,
    trackDownload: trackDownload,
    setSaves: setSaves,
    myRating: myRating,
    rate: rate,
    hasReviewed: hasReviewed,
    myReviewId: myReviewId,
    submitReview: submitReview,
    updateReview: updateReview,
    deleteReview: deleteReview,
    listReviews: listReviews,
    listVotes: listVotes,
    vote: vote,
    hasReported: hasReported,
    report: report,
    notifyState: notifyState,
    notifyDismissed: notifyDismissed,
    dismissNotify: dismissNotify,
    enablePush: enablePush
  };
})();
