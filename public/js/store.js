/**
 * store.js — local browser state (favorites, seen app versions for update alerts).
 */
(function () {
  "use strict";

  var KEYS = {
    favorites: "pley.favorites",
    recent: "pley.recent",
    seenVersions: "pley.seenVersions"
  };
  var RECENT_LIMIT = 10;

  function read(key, fallback) {
    try {
      var value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // storage full or disabled
    }
  }

  var data = {
    favorites: Array.isArray(read(KEYS.favorites, [])) ? read(KEYS.favorites, []) : [],
    recent: Array.isArray(read(KEYS.recent, [])) ? read(KEYS.recent, []) : [],
    seenVersions: (function () {
      var v = read(KEYS.seenVersions, {});
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    })()
  };

  Pley.store = {
    isFavorite: function (id) {
      return data.favorites.indexOf(id) !== -1;
    },

    favorites: function () {
      return data.favorites.slice();
    },

    setCloudFavorites: function (ids) {
      data.favorites = (ids || []).slice();
      write(KEYS.favorites, data.favorites);
    },

    recent: function () {
      return data.recent.slice();
    },

    toggleFavorite: function (id) {
      if (typeof id !== "string" || !id) return;
      if (this.isFavorite(id)) {
        data.favorites = data.favorites.filter(function (x) { return x !== id; });
      } else {
        data.favorites = data.favorites.concat([id]);
        var app = Pley.find ? Pley.find(id) : null;
        if (app && app.version && !data.seenVersions[id]) {
          data.seenVersions[id] = String(app.version);
          write(KEYS.seenVersions, data.seenVersions);
        }
      }
      write(KEYS.favorites, data.favorites);
    },

    markRecent: function (id) {
      data.recent = [id]
        .concat(data.recent.filter(function (x) { return x !== id; }))
        .slice(0, RECENT_LIMIT);
      write(KEYS.recent, data.recent);
    },

    getUpdates: function (apps) {
      var list = [];
      (apps || Pley.apps || []).forEach(function (app) {
        if (!app || !app.id || data.favorites.indexOf(app.id) === -1 || !app.version) return;
        var seen = data.seenVersions[app.id];
        if (!seen) {
          // Initialize baseline for already-saved apps so only subsequent bumps notify
          data.seenVersions[app.id] = String(app.version);
          write(KEYS.seenVersions, data.seenVersions);
        } else if (String(seen) !== String(app.version)) {
          list.push({ app: app, previousVersion: seen, currentVersion: app.version });
        }
      });
      return list;
    },

    markAllUpdatesSeen: function (apps) {
      (apps || Pley.apps || []).forEach(function (app) {
        if (app && app.id && app.version && data.favorites.indexOf(app.id) !== -1) {
          data.seenVersions[app.id] = String(app.version);
        }
      });
      write(KEYS.seenVersions, data.seenVersions);
    }
  };
})();
