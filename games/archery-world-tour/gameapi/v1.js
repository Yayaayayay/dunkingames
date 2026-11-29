/*
 * Local stand-in for the Famobi game API (gameapi/v1.js).
 *
 * The real loader only fetches Famobi's API when the page URL carries Famobi
 * account parameters (fg_domain, fg_uid, fg_pid). Without them nothing ran the
 * scripts listed in window.famobi_gameJS, so the game stayed on a black canvas.
 *
 * This file provides the parts of the API the game uses, then loads
 * famobi_gameJS in order (strings are script files, functions are called).
 * The game's code lives inside TweenMax.min.js; app.js, Howler.min.js and
 * VisibilityManager.js are intentionally empty on Famobi's side.
 */
(function () {
  "use strict";

  var SAVE_PREFIX = "archery-world-tour:";
  var resolved = function () { return Promise.resolve(); };
  var noop = function () {};

  // Storage wrapper so this game's saves can't collide with other games on the site.
  function prefixedStorage(store) {
    return {
      getItem: function (k) { try { return store.getItem(SAVE_PREFIX + k); } catch (e) { return null; } },
      setItem: function (k, v) { try { store.setItem(SAVE_PREFIX + k, String(v)); } catch (e) {} },
      removeItem: function (k) { try { store.removeItem(SAVE_PREFIX + k); } catch (e) {} },
      clear: function () {
        try {
          Object.keys(store).forEach(function (k) { if (k.indexOf(SAVE_PREFIX) === 0) store.removeItem(k); });
        } catch (e) {}
      }
    };
  }

  // Features the game can ask about. "standalone" hides the app-store cross-promo button.
  var FEATURES = { standalone: true };
  var requestHandlers = {};
  var TRANSPARENT_PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

  window.famobi = {
    hasFeature: function (name) { return !!FEATURES[name]; },
    getFeatureProperties: function () { return {}; },
    onRequest: function (name, cb) { requestHandlers[name] = cb; },
    gameReady: noop,
    playerReady: noop,
    setPreloadProgress: noop,
    getVolume: function () { return 1; },
    getAppLink: function () { return ""; },
    moreGamesLink: noop,
    getBrandingButtonImage: function () { return TRANSPARENT_PNG; },
    localStorage: prefixedStorage(window.localStorage),
    sessionStorage: prefixedStorage(window.sessionStorage),
    paused: false,
    gameStarted: true
  };

  var analytics = {
    trackEvent: resolved,
    trackScreen: resolved,
    trackStats: resolved
  };
  ["EVENT_CUSTOM", "EVENT_LEVELFAIL", "EVENT_LEVELRESTART", "EVENT_LEVELSCORE", "EVENT_LEVELSTART",
   "EVENT_LEVELSUCCESS", "EVENT_LIVESCORE", "EVENT_TUTORIALCOMPLETED", "EVENT_VOLUMECHANGE",
   "SCREEN_CREDITS", "SCREEN_GAMERESULT", "SCREEN_HOME", "SCREEN_LEVELINTRO", "SCREEN_LEVELRESULT",
   "SCREEN_LEVELSELECT", "SCREEN_PAUSE"].forEach(function (k) { analytics[k] = k; });
  window.famobi_analytics = analytics;

  // Famobi's window-size helper; the game uses it instead of window.innerWidth/innerHeight.
  window.fenster = {
    get innerWidth() { return window.innerWidth; },
    get innerHeight() { return window.innerHeight; },
    subscribeToOffsetUpdates: noop
  };

  // Run window.famobi_gameJS in order: load each script, then call any functions.
  function runQueue(queue, i) {
    if (!queue || i >= queue.length) return;
    var item = queue[i];
    if (typeof item === "function") {
      try { item(); } catch (e) { console.error(e); }
      runQueue(queue, i + 1);
      return;
    }
    var s = document.createElement("script");
    s.src = item;
    s.onload = s.onerror = function () { runQueue(queue, i + 1); };
    document.head.appendChild(s);
  }

  function start() { runQueue(window.famobi_gameJS, 0); }
  if (window.famobi_gameJS) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
