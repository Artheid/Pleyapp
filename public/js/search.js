/**
 * search.js — full-screen search with live results and recent searches.
 */
(function () {
  "use strict";

  var P = Pley;
  var ui = P.ui;
  var RKEY = "pley.recentSearch";

  function recents() {
    try {
      var value = JSON.parse(localStorage.getItem(RKEY) || "[]");
      return Array.isArray(value) ? value.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (e) { return []; }
  }
  function saveRecents(list) {
    try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 6))); } catch (e) {}
  }
  function remember() {
    var q = (P.state.searchQuery || "").trim();
    if (q.length < 2) return;
    var list = recents().filter(function (x) { return x !== q; });
    list.unshift(q);
    saveRecents(list);
  }
  function clearRecents() { saveRecents([]); render(); }
  function useRecent(q) {
    P.state.searchQuery = q;
    document.getElementById("search-input").value = q;
    render();
  }

  function isOpen() {
    return document.getElementById("search").classList.contains("is-open");
  }

  function open() {
    document.getElementById("search").classList.add("is-open");
    ui.lockScroll(true);
    render();
    setTimeout(function () { document.getElementById("search-input").focus(); }, 150);
  }

  function close() {
    document.getElementById("search").classList.remove("is-open");
    if (!P.state.openId) ui.lockScroll(false);
  }

  function matches(app, query, category) {
    if (category !== "All" && app.category !== category) return false;
    if (!query) return true;
    var text = [app.name, app.developer, app.category, app.shortDescription, app.description, (app.tags || []).join(" ")]
      .filter(Boolean).join(" ").toLowerCase();
    return text.indexOf(query) !== -1;
  }

  function recentHtml() {
    var list = recents();
    if (P.state.searchQuery || !list.length) return "";
    return '<div class="recent"><div class="recent__head"><b>' + ui.esc(ui.t("recentSearches")) + '</b>' +
      '<button data-action="search-recent-clear">' + ui.esc(ui.t("clear")) + '</button></div>' +
      '<div class="recent__list">' + list.map(function (q) {
        return '<button class="chip" data-action="search-recent" data-value="' + ui.esc(q) + '">' + ui.esc(q) + '</button>';
      }).join("") + '</div></div>';
  }

  function render() {
    var state = P.state;
    var query = state.searchQuery;
    var results = P.apps.filter(function (app) {
      return matches(app, query, state.searchCategory);
    });

    var categories = P.home && P.home.categories ? P.home.categories(P.apps) : P.config.categories;
    document.getElementById("search-chips").innerHTML = categories.map(function (c) {
      var on = c === state.searchCategory ? " is-on" : "";
      return '<button class="chip' + on + '" data-action="search-category" data-value="' + ui.esc(c) + '">' + ui.esc(c) + '</button>';
    }).join("");

    document.getElementById("search-results").innerHTML = recentHtml() + (results.length
      ? ui.appListHtml(results)
      : ui.emptyState(query ? ui.t("searchNoMatch", { q: query }) : ui.t("searchHint")));
  }

  P.search = {
    open: open, close: close, render: render, isOpen: isOpen,
    remember: remember, clearRecents: clearRecents, useRecent: useRecent
  };
})();
