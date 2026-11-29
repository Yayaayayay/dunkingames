/*
 * Local stand-in for the YouTube Playables SDK (ytgame.js).
 *
 * The real SDK only works inside YouTube: it waits for answers from the YouTube
 * page that never arrive here (so Pou stayed on a black screen), and it
 * unregisters the service worker at the site root, which removed the site's
 * coi-serviceworker.js and broke other games. This version answers locally.
 */
(function () {
  "use strict";

  var SAVE_KEY = "pou-ytgame-save";
  var resolved = function (value) { return Promise.resolve(value); };
  var noop = function () {};

  var system = {
    isAudioEnabled: function () { return true; },
    onAudioEnabledChange: function () { return noop; }, // returns an unsubscribe function
    getLanguage: function () {
      return resolved((navigator.language || "en").toString());
    },
    onPause: function () { return noop; },
    onResume: function () { return noop; }
  };

  var game = {
    firstFrameReady: noop,
    gameReady: noop,
    loadData: function () {
      try { return resolved(localStorage.getItem(SAVE_KEY) || ""); }
      catch (e) { return resolved(""); }
    },
    saveData: function (data) {
      try { localStorage.setItem(SAVE_KEY, String(data)); } catch (e) {}
      return resolved();
    }
  };

  var engagement = { sendScore: function () { return resolved(); } };
  var health = { logError: noop, logWarning: noop };
  var ads = { requestInterstitialAd: function () { return resolved(); } };

  // Anything else the game asks for gets a harmless function that resolves.
  function forgiving(obj) {
    return new Proxy(obj, {
      get: function (target, prop) {
        if (prop in target) return target[prop];
        if (typeof prop === "symbol") return undefined;
        return function () { return resolved(); };
      }
    });
  }

  window.ytgame = {
    SDK_VERSION: "local-stub",
    IN_PLAYABLES_ENV: false,
    system: forgiving(system),
    game: forgiving(game),
    engagement: forgiving(engagement),
    health: forgiving(health),
    ads: forgiving(ads)
  };
})();
