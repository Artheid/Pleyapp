/**
 * firebase.js — Realtime Database: stats, daily trending, reviews, votes, reports, push, connection status.
 */
(function () {
  "use strict";
  var P = Pley;

  var firebaseConfig = window.__PLEY_FIREBASE_CONFIG__ || {};

  var VAPID = firebaseConfig.vapidKey || (P.config.push && P.config.push.vapidKey) || "";
  var KEY = {
    rated: "pley.rated.", mine: "pley.myreview.", reported: "pley.reported.",
    notifyDismissed: "pley.notifyDismissed", viewed: "pley.viewed.", dlTime: "pley.dl."
  };

  var db = null, auth = null, messaging = null, uid = null;
  var counts = {}, daily = {}, ratingCache = {}, ratingRef = null;
  var ready = false, readyCbs = [];
  var status = "connecting", statusCbs = [];
  var viewed = {}, lastDownloadAt = {};
  var refreshTimer = null, lastErrToast = 0;

  function t(k) { return P.ui ? P.ui.t(k) : k; }
  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* local storage is optional */ } }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* local storage is optional */ } }
  function sessionGet(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
  function sessionSet(key, value) { try { sessionStorage.setItem(key, value); } catch (e) { /* session storage is optional */ } }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(back) {
    var d = new Date();
    d.setDate(d.getDate() - (back || 0));
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function isSafeKey(id) {
    return typeof id === "string" && id.length > 0 && !/[.#$\[\]\/]/.test(id);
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
    if (P.ui && P.ui.toast) {
      P.ui.toast(/permission/i.test(msg) ? t("errPermission") : t("errSave"));
    }
  }

  function init() {
    if (!window.firebase || !firebase.database || !firebaseConfig.apiKey || !firebaseConfig.databaseURL || !firebaseConfig.projectId) {
      setStatus("offline");
      markReady();
      return;
    }
    if (!firebaseConfig.authDomain && firebaseConfig.projectId) {
      firebaseConfig.authDomain = firebaseConfig.projectId + ".firebaseapp.com";
    }
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    db = firebase.database();

    if (firebase.auth) {
      auth = firebase.auth();
      auth.getRedirectResult().catch(function (err) {
        if (err && err.message && P.ui && P.ui.toast) P.ui.toast(err.message);
      });
      auth.onAuthStateChanged(function (u) {
        uid = u ? u.uid : null;
        bindUserRatings(u);
        if (P.account) P.account.onAuthChanged(u);
        scheduleRefresh();
        if (!u && !/^\/dash\/admin\/?$/i.test(location.pathname)) {
          auth.signInAnonymously().catch(function (err) {
            console.warn("anonymous auth unavailable:", (err && err.message) || err);
          });
        }
      });
    }

    var slowTimer = setTimeout(function () {
      if (status === "connecting" && navigator.onLine !== false) {
        setStatus("slow");
      }
    }, 3500);

    db.ref(".info/connected").on("value", function (snap) {
      if (snap.val() === true) {
        clearTimeout(slowTimer);
        setStatus("live");
      } else if (navigator.onLine === false) {
        clearTimeout(slowTimer);
        setStatus("offline");
      } else if (status === "live") {
        // Brief reconnect grace before marking slow
        clearTimeout(slowTimer);
        slowTimer = setTimeout(function () {
          if (status !== "live" && navigator.onLine !== false) setStatus("slow");
        }, 2500);
      }
    });
    setTimeout(function () {
      if (status === "connecting") {
        console.warn("RTDB connection slow/timed out:", firebaseConfig.databaseURL);
        setStatus(navigator.onLine === false ? "offline" : "slow");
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
    }, function (err) { console.warn("daily listener:", err.message); });

    // Admin-managed catalog and public site metadata (Spark-compatible RTDB).
    db.ref("catalog/apps").on("value", function (snap) {
      var remote = snap.val() || {};
      if (P.setRemoteCatalog) P.setRemoteCatalog(remote);
    }, function (err) { console.warn("catalog listener:", err.message); });
    db.ref("sitePublic").on("value", function (snap) {
      var cfg = snap.val() || {};
      if (P.applyRemoteSiteSettings) P.applyRemoteSiteSettings(cfg);
    }, function (err) { console.warn("site settings listener:", err.message); });
    db.ref("sponsors").on("value", function (snap) { P.sponsors = snap.val() || {}; scheduleRefresh(); }, function (err) { console.warn("sponsors:", err.message); });
    db.ref("notices").on("value", function (snap) { P.notices = snap.val() || {}; scheduleRefresh(); }, function (err) { console.warn("notices:", err.message); });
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
          if (n.title && P.ui) P.ui.toast(n.title);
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
    // Bayesian weighted score (Play Store style): 1 single 5-star rating starts around ~3.5 and climbs realistically with volume.
    var BAYES_WEIGHT = 10;
    var BAYES_PRIOR = 3.4;
    var average = count ? Math.max(0, Math.min(5, (BAYES_WEIGHT * BAYES_PRIOR + sum) / (BAYES_WEIGHT + count))) : null;
    var downloads = Math.max(0, Number(s.downloads) || 0);
    var views = Math.max(downloads, Number(s.views) || 0);
    return {
      views: views,
      downloads: downloads,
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
    db.ref(path).transaction(function (v) { return (Number(v) || 0) + 1; }).catch(function (err) {
      console.warn("counter update:", (err && err.message) || err);
    });
  }
  function trackView(appId) {
    if (!isSafeKey(appId) || !db) return;
    if (viewed[appId] || sessionGet(KEY.viewed + appId)) return;
    viewed[appId] = true;
    sessionSet(KEY.viewed + appId, "1");
    increment("stats/" + appId + "/views");
    increment("daily/" + dayKey(0) + "/" + appId + "/views");
  }
  function trackDownload(appId) {
    if (!isSafeKey(appId) || !db) return;
    var now = Date.now();
    var last = lastDownloadAt[appId] || Number(sessionGet(KEY.dlTime + appId)) || 0;
    if (now - last < 15000) return;
    lastDownloadAt[appId] = now;
    sessionSet(KEY.dlTime + appId, String(now));
    // Ensure direct downloads from Home/Search also count a session view.
    trackView(appId);
    increment("stats/" + appId + "/downloads");
    increment("daily/" + dayKey(0) + "/" + appId + "/downloads");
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
  var ratingQueue = {};

  function serializeRating(appId, task) {
    var prev = ratingQueue[appId] || Promise.resolve();
    var next = prev.then(task, task);
    ratingQueue[appId] = next.catch(function () {});
    return next;
  }

  // Each signed-in account has exactly one server-side rating per app (1..5).
  function rate(appId, n) {
    n = Math.max(1, Math.min(5, Math.round(Number(n) || 0)));
    if (!db || !uid || !isMember() || !isSafeKey(appId)) return Promise.resolve(false);
    return serializeRating(appId, function () {
      var ref = db.ref("userRatings/" + uid + "/" + appId);
      return ref.once("value").then(function (snap) {
        var old = snap.exists() ? Math.max(0, Math.min(5, Math.round(Number(snap.val()) || 0))) : 0;
        if (old === n) { ratingCache[appId] = n; return true; }
        return ref.set(n).then(function () {
          ratingCache[appId] = n;
          var base = "stats/" + appId + "/", ops = [
            tx(base + "ratingSum", function (v) { return Math.max(0, (Number(v) || 0) + n - old); })
          ];
          if (!old) ops.push(tx(base + "ratingCount", function (v) { return (Number(v) || 0) + 1; }));
          if (old) ops.push(tx(base + "dist/s" + old, function (v) { return Math.max(0, (Number(v) || 0) - 1); }));
          ops.push(tx(base + "dist/s" + n, function (v) { return (Number(v) || 0) + 1; }));
          return Promise.all(ops).then(function () { return true; });
        });
      }).catch(function (e) { reportError(e); return false; });
    });
  }

  function unrate(appId) {
    if (!db || !uid || !isMember() || !isSafeKey(appId)) return Promise.resolve(true);
    return serializeRating(appId, function () {
      var ref = db.ref("userRatings/" + uid + "/" + appId);
      return ref.once("value").then(function (snap) {
        var old = snap.exists() ? Math.max(0, Math.min(5, Math.round(Number(snap.val()) || 0))) : 0;
        if (!old) return true;
        return ref.remove().then(function () {
          delete ratingCache[appId];
          var base = "stats/" + appId + "/";
          return Promise.all([
            tx(base + "ratingSum", function (v) { return Math.max(0, (Number(v) || 0) - old); }),
            tx(base + "ratingCount", function (v) { return Math.max(0, (Number(v) || 0) - 1); }),
            tx(base + "dist/s" + old, function (v) { return Math.max(0, (Number(v) || 0) - 1); })
          ]).then(function () { return true; });
        });
      }).catch(function (e) { reportError(e); return false; });
    });
  }

  // ---------- Reviews: reviews/<appId>/<uid> (one review per user) ----------
  function myReviewId() { return uid || ""; }
  function hasReviewed(appId) { return !!storageGet(KEY.mine + appId); }

  function getMyAppReview(appId) {
    if (!db || !uid || !isMember() || !isSafeKey(appId)) return Promise.resolve(null);
    return db.ref("reviews/" + appId + "/" + uid).once("value").then(function (snap) {
      if (!snap.exists()) return null;
      var v = snap.val() || {};
      v.id = uid;
      return v;
    }).catch(function () { return null; });
  }

  function submitReview(appId, name, stars, text) {
    if (!db) return Promise.reject(new Error("offline"));
    if (!uid) return Promise.reject(new Error("nouid"));
    if (!isMember()) return Promise.reject(new Error("member"));
    if (!isSafeKey(appId)) return Promise.reject(new Error("invalid-app"));
    stars = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
    var payload = {
      stars: stars,
      text: String(text || "").slice(0, 300),
      time: firebase.database.ServerValue.TIMESTAMP
    };
    if (name) payload.name = String(name).slice(0, 40);
    var profile = currentUser();
    if (profile && profile.photoURL) payload.photoURL = String(profile.photoURL).slice(0, 500);
    return db.ref("reviews/" + appId + "/" + uid).set(payload).then(function () {
      return db.ref("accounts/" + uid + "/reviewedApps/" + appId).set(true).catch(function () {});
    }).then(function () {
      return rate(appId, stars).then(function (ok) {
        storageSet(KEY.mine + appId, "1");
        return ok ? "ok" : "saved-rating-sync-warning";
      });
    });
  }

  function updateReview(appId, name, stars, text) {
    if (!db || !uid || !isMember() || !isSafeKey(appId)) return Promise.reject(new Error("member"));
    stars = Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));
    return db.ref("reviews/" + appId + "/" + uid).update({
      stars: stars,
      text: String(text || "").slice(0, 300),
      name: name ? String(name).slice(0, 40) : null,
      photoURL: (currentUser() && currentUser().photoURL) ? String(currentUser().photoURL).slice(0, 500) : null,
      time: firebase.database.ServerValue.TIMESTAMP
    }).then(function () {
      return db.ref("accounts/" + uid + "/reviewedApps/" + appId).set(true).catch(function () {});
    }).then(function () { return rate(appId, stars); }).then(function (ok) { return ok ? "ok" : "saved-rating-sync-warning"; });
  }

  function deleteReview(appId) {
    if (!db || !uid || !isSafeKey(appId)) return Promise.reject(new Error("nouid"));
    return db.ref("reviews/" + appId + "/" + uid).remove().then(function () {
      storageRemove(KEY.mine + appId);
      return db.ref("accounts/" + uid + "/reviewedApps/" + appId).remove().catch(function () {});
    }).then(function () {
      return unrate(appId);
    });
  }

  function listReviews(appId, cb) {
    if (!db || !isSafeKey(appId)) { cb([]); return function () {}; }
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
    if (!db || !isSafeKey(appId)) { cb({}); return function () {}; }
    var ref = db.ref("reviewVotes/" + appId);
    var handler = function (snap) { cb(snap.val() || {}); };
    ref.on("value", handler, function () { cb({}); });
    return function () { ref.off("value", handler); };
  }

  function vote(appId, rid, val) {
    if (!db || !uid || !isSafeKey(appId) || !isSafeKey(rid)) return Promise.reject(new Error("nouid"));
    var ref = db.ref("reviewVotes/" + appId + "/" + rid + "/" + uid);
    var job = (val ? ref.set(val === -1 ? -1 : 1) : ref.remove());
    return job.then(function () {
      if (isMember()) {
        var idxRef = db.ref("accounts/" + uid + "/votedReviews/" + appId + "/" + rid);
        return (val ? idxRef.set(true) : idxRef.remove()).catch(function () {});
      }
    }).catch(function (e) { reportError(e); throw e; });
  }

  function hasReported(rid) { return !!storageGet(KEY.reported + rid); }
  function report(appId, rid, reason) {
    if (!db || !uid || !isSafeKey(appId) || !isSafeKey(rid)) return Promise.reject(new Error("nouid"));
    if (hasReported(rid)) return Promise.resolve("already");
    var ref = db.ref("reports/" + appId + "/" + rid + "/" + uid);
    return ref.once("value").then(function (snap) {
      if (snap.exists()) { storageSet(KEY.reported + rid, "1"); return "already"; }
      return ref.set({
        reason: String(reason || "other").slice(0, 40),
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
    return db.ref("accounts/" + userId + "/status").once("value").then(function (snap) {
      var banned = snap.val() === "banned" || snap.val() === false;
      if (banned && auth && auth.currentUser && auth.currentUser.uid === userId) {
        return auth.signOut().then(function () { throw new Error("This account has been disabled. Contact PleyApp support."); });
      }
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

  function knownAppIdsForUser(userId) {
    var ids = (P.apps || []).map(function (a) { return a.id; }).filter(isSafeKey);
    return db.ref("accounts/" + userId + "/reviewedApps").once("value").then(function (snap) {
      var map = {};
      ids.forEach(function (id) { map[id] = true; });
      snap.forEach(function (c) { if (isSafeKey(c.key)) map[c.key] = true; });
      return Object.keys(map);
    }).catch(function () { return ids; });
  }

  function deleteAccount() {
    var u = currentUser();
    if (!u || u.isAnonymous) return Promise.reject(new Error("no-member"));
    return knownAppIdsForUser(u.uid).then(function (appIds) {
      return Promise.all(appIds.map(function (id) {
        storageRemove(KEY.mine + id);
        return db.ref("reviews/" + id + "/" + u.uid).remove().catch(function () {});
      }));
    }).then(function () {
      return db.ref("userRatings/" + u.uid).once("value");
    }).then(function (snap) {
      var jobs = [];
      snap.forEach(function (item) {
        var id = item.key, stars = Math.max(0, Math.min(5, Math.round(Number(item.val()) || 0)));
        var work = [];
        if (stars && isSafeKey(id)) {
          work.push(
            db.ref("stats/" + id + "/ratingSum").transaction(function (v) { return Math.max(0, (v || 0) - stars); }),
            db.ref("stats/" + id + "/ratingCount").transaction(function (v) { return Math.max(0, (v || 0) - 1); }),
            db.ref("stats/" + id + "/dist/s" + stars).transaction(function (v) { return Math.max(0, (v || 0) - 1); })
          );
        }
        work.push(item.ref.remove());
        jobs.push(Promise.all(work));
      });
      return Promise.all(jobs);
    }).then(function () {
      return db.ref("accounts/" + u.uid + "/votedReviews").once("value");
    }).then(function (snap) {
      var jobs = [];
      snap.forEach(function (appNode) {
        appNode.forEach(function (revNode) {
          jobs.push(db.ref("reviewVotes/" + appNode.key + "/" + revNode.key + "/" + u.uid).remove().catch(function () {}));
        });
      });
      return Promise.all(jobs);
    }).then(function () {
      return db.ref("accounts/" + u.uid + "/savedApps").once("value");
    }).then(function (snap) {
      var jobs = [];
      snap.forEach(function (item) {
        if (isSafeKey(item.key)) {
          jobs.push(db.ref("stats/" + item.key + "/saves").transaction(function (v) { return Math.max(0, (v || 0) - 1); }));
        }
      });
      return Promise.all(jobs);
    }).then(function () {
      return db.ref("accounts/" + u.uid).remove();
    }).then(function () {
      return u.delete();
    });
  }

  function getMyReviews() {
    var u = currentUser();
    if (!db || !u || u.isAnonymous) return Promise.resolve([]);
    return knownAppIdsForUser(u.uid).then(function (appIds) {
      return Promise.all(appIds.map(function (id) {
        return db.ref("reviews/" + id + "/" + u.uid).once("value").then(function (snap) {
          if (!snap.exists()) return null;
          var v = snap.val() || {};
          v.appId = id;
          return v;
        }).catch(function () { return null; });
      }));
    }).then(function (rows) {
      return rows.filter(Boolean).sort(function (a, b) { return (b.time || 0) - (a.time || 0); });
    });
  }

  function watchSaved(cb) {
    var u = currentUser(); if (!db || !u || u.isAnonymous) { cb([]); return function () {}; }
    var ref = db.ref("accounts/" + u.uid + "/savedApps"), fn = function (s) { cb(Object.keys(s.val() || {})); };
    ref.on("value", fn); return function () { ref.off("value", fn); };
  }
  function setCloudSaved(appId, saved) {
    var u = currentUser(); if (!db || !u || u.isAnonymous || !isSafeKey(appId)) return Promise.reject(new Error("member"));
    var ref = db.ref("accounts/" + u.uid + "/savedApps/" + appId);
    return ref.once("value").then(function (snap) {
      var existed = snap.exists();
      if (saved === existed) return;
      return (saved ? ref.set(firebase.database.ServerValue.TIMESTAMP) : ref.remove()).then(function () {
        return db.ref("stats/" + appId + "/saves").transaction(function (v) { return Math.max(0, (v || 0) + (saved ? 1 : -1)); }).catch(function (e) { console.warn("save counter update:", e.message); });
      });
    });
  }
  function importLocalSaved(ids) {
    var u = currentUser();
    if (!db || !u || u.isAnonymous) return Promise.reject(new Error("member"));
    var unique = Array.from(new Set((ids || []).filter(isSafeKey)));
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
    if (!VAPID || !messaging || !("Notification" in window)) return "unsupported";
    return Notification.permission;
  }
  function notifyDismissed() { return !!storageGet(KEY.notifyDismissed); }
  function dismissNotify() { storageSet(KEY.notifyDismissed, "1"); }

  function enablePush() {
    if (!VAPID || !messaging) return Promise.resolve("unsupported");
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

  function checkAdminAccess(forceRefresh) {
    var u = currentUser();
    if (!db || !u || u.isAnonymous || u.emailVerified !== true) return Promise.resolve(false);
    var adminList = (P.config && P.config.site && P.config.site.adminEmails) || ["artheidstudio@gmail.com"];
    var verifyToken = typeof u.getIdTokenResult === "function"
      ? u.getIdTokenResult(forceRefresh !== false).then(function (res) {
          var claims = (res && res.claims) || {};
          var emailOk = claims.email_verified === true && claims.email && adminList.indexOf(String(claims.email).toLowerCase()) !== -1;
          if (emailOk) return true;
          return db.ref("admins/" + u.uid).once("value").then(function (snap) {
            return snap.val() === true;
          });
        })
      : Promise.resolve(adminList.indexOf(String(u.email || "").toLowerCase()) !== -1);

    // Confirm server-side Firebase RTDB rules recognize this session as verified admin.
    return verifyToken.then(function (claimOk) {
      if (!claimOk) return false;
      return db.ref("reports/_admin_verify").once("value").then(function () {
        return true;
      }).catch(function () {
        return false;
      });
    }).catch(function () {
      return false;
    });
  }

  function requireAdminWrite() {
    var u = currentUser();
    if (!db || !u || u.isAnonymous || u.emailVerified !== true) {
      return Promise.reject(new Error("Unauthorized: verified studio sign-in required."));
    }
    return null;
  }

  function adminSaveApp(appId, payload) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(appId)) return Promise.reject(new Error("Invalid app ID"));
    return db.ref("catalog/apps/" + appId).set(payload);
  }
  function adminDeleteApp(appId) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(appId)) return Promise.reject(new Error("Invalid app ID"));
    return db.ref("catalog/apps/" + appId).set({ deleted: true, updated: new Date().toISOString().slice(0, 10) });
  }
  function adminSaveSite(cfg) {
    var err = requireAdminWrite();
    if (err) return err;
    return db.ref("sitePublic").update(cfg);
  }
  function adminSaveNotice(id, notice) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(id)) return Promise.reject(new Error("Invalid notice ID"));
    return notice ? db.ref("notices/" + id).set(notice) : db.ref("notices/" + id).remove();
  }
  function adminSaveSponsor(id, sponsor) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(id)) return Promise.reject(new Error("Invalid sponsor ID"));
    return sponsor ? db.ref("sponsors/" + id).set(sponsor) : db.ref("sponsors/" + id).remove();
  }
  function adminReplyReview(appId, rid, text) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(appId) || !isSafeKey(rid)) return Promise.reject(new Error("Invalid key"));
    var clean = String(text || "").trim().slice(0, 300);
    if (!clean) return db.ref("reviews/" + appId + "/" + rid + "/reply").remove();
    return db.ref("reviews/" + appId + "/" + rid + "/reply").set({
      text: clean,
      time: firebase.database.ServerValue.TIMESTAMP
    });
  }
  function adminDeleteReview(appId, rid) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(appId) || !isSafeKey(rid)) return Promise.reject(new Error("Invalid key"));
    return db.ref("reviews/" + appId + "/" + rid).remove();
  }
  function adminListReports(appId) {
    if (!db || !isSafeKey(appId)) return Promise.resolve({});
    return db.ref("reports/" + appId).once("value").then(function (snap) { return snap.val() || {}; }).catch(function () { return {}; });
  }
  function adminClearReports(appId, rid) {
    var err = requireAdminWrite();
    if (err) return err;
    if (!isSafeKey(appId) || !isSafeKey(rid)) return Promise.reject(new Error("Invalid key"));
    return db.ref("reports/" + appId + "/" + rid).remove();
  }
  function dailySummary(daysCount) {
    var n = Math.max(1, Math.min(14, Number(daysCount) || 7));
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var key = dayKey(i);
      var row = daily[key] || {};
      var views = 0, downloads = 0;
      Object.keys(row).forEach(function (appId) {
        views += Math.max(0, Number(row[appId] && row[appId].views) || 0);
        downloads += Math.max(0, Number(row[appId] && row[appId].downloads) || 0);
      });
      out.push({ day: key, label: key.slice(5), views: views, downloads: downloads });
    }
    return out;
  }

  P.live = {
    init: init,
    onReady: onReady,
    onStatus: onStatus,
    uid: function () { return uid; },
    currentUser: currentUser, isMember: isMember, authState: authState, checkAccountStatus: checkAccountStatus,
    checkAdminAccess: checkAdminAccess,
    adminSaveApp: adminSaveApp, adminDeleteApp: adminDeleteApp, adminSaveSite: adminSaveSite,
    adminSaveNotice: adminSaveNotice, adminSaveSponsor: adminSaveSponsor,
    adminReplyReview: adminReplyReview, adminDeleteReview: adminDeleteReview, adminListReports: adminListReports,
    adminClearReports: adminClearReports,
    signInEmail: signInEmail, createEmail: createEmail, signInGoogle: signInGoogle,
    resetPassword: resetPassword, signOut: signOut, reauthenticateForDelete: reauthenticateForDelete, deleteAccount: deleteAccount,
    watchSaved: watchSaved, getMyReviews: getMyReviews, getMyAppReview: getMyAppReview, setCloudSaved: setCloudSaved, importLocalSaved: importLocalSaved,
    stat: stat,
    trending: trending,
    dailySummary: dailySummary,
    trackView: trackView,
    trackDownload: trackDownload,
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
