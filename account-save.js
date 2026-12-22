(function () {
  var CONFIG = {
    apiKey: "AIzaSyAsGGlwn38cZwq2jjTtgTP0pgW_wzB8R7s",
    authDomain: "games-55555.firebaseapp.com",
    projectId: "games-55555",
    storageBucket: "games-55555.firebasestorage.app",
    messagingSenderId: "977098217661",
    appId: "1:977098217661:web:4b34866410be906fafbfd4",
    measurementId: "G-RG01KQXM5L"
  };

  var SYNC_KEYS = [
    "coinsChaosBest",
    "platforming-progress",
    "spinit-saved-wheels",
    "listify-data",
    "cookieClickerSave",
    "ticTacToeSave",
    "checkersGameSave",
    "chessGameSave",
    "finishLineBest",
    "machinesProgress"
  ];

  var META_KEY = "coolplay-save-meta-v1";
  var MIN_PUSH_INTERVAL = 4000;

  var db = null;
  var currentUser = null;
  var pendingKeys = {};
  var pushTimer = null;
  var lastPushAt = 0;
  var mergePromise = null;

  function isSyncKey(key) {
    return SYNC_KEYS.indexOf(key) !== -1;
  }

  function readMeta() {
    try {
      var raw = localStorage.getItem(META_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function writeMeta(meta) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch (error) {
      console.warn("Could not save sync metadata:", error);
    }
  }

  function get(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function markChanged(key) {
    var meta = readMeta();
    meta[key] = Date.now();
    writeMeta(meta);
    pendingKeys[key] = true;
    schedulePush();
  }

  function set(key, value) {
    try {
      localStorage.setItem(key, value === null || value === undefined ? "" : String(value));
    } catch (error) {
      console.warn("Could not save locally:", error);
    }
    if (isSyncKey(key)) {
      markChanged(key);
    }
  }

  function remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (error) {}
    if (isSyncKey(key)) {
      markChanged(key);
    }
  }

  function getJson(key, fallback) {
    var raw = get(key);
    if (raw === null) {
      return fallback;
    }
    try {
      return JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function setJson(key, value) {
    set(key, JSON.stringify(value));
  }

  function schedulePush() {
    if (!currentUser || !db) {
      return;
    }
    clearTimeout(pushTimer);
    var elapsed = Date.now() - lastPushAt;
    var wait = Math.max(700, MIN_PUSH_INTERVAL - elapsed);
    pushTimer = setTimeout(pushPending, wait);
  }

  function pushKey(key) {
    var value = get(key);
    var meta = readMeta();
    var updatedAt = meta[key];
    if (typeof updatedAt !== "number") {
      updatedAt = Date.now();
      meta[key] = updatedAt;
      writeMeta(meta);
    }
    var payload = { saves: {} };
    payload.saves[key] = { value: value, updatedAt: updatedAt };
    return db.collection("users").doc(currentUser.uid).set(payload, { merge: true });
  }

  function pushPending() {
    if (!currentUser || !db) {
      return Promise.resolve();
    }
    var keys = Object.keys(pendingKeys);
    pendingKeys = {};
    if (!keys.length) {
      return Promise.resolve();
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.resolve();
    }
    lastPushAt = Date.now();
    return (mergePromise || Promise.resolve()).then(function () {
      return keys.reduce(function (chain, key) {
        return chain.then(function () {
          return pushKey(key).catch(function (error) {
            console.warn("Cloud save failed (" + key + "):", error && (error.code || error.message));
          });
        });
      }, Promise.resolve());
    });
  }

  function mergeWithCloud() {
    if (!currentUser || !db) {
      return Promise.resolve(false);
    }
    var chain = db.collection("users").doc(currentUser.uid).get().then(function (doc) {
      var data = doc.exists ? doc.data() : null;
      var cloudSaves = (data && data.saves) || {};
      var meta = readMeta();
      var uploads = [];
      var restored = false;

      SYNC_KEYS.forEach(function (key) {
        var localValue = get(key);
        var localTs = typeof meta[key] === "number" ? meta[key] : 0;
        var entry = cloudSaves[key];

        if (entry && typeof entry === "object") {
          var cloudTs = typeof entry.updatedAt === "number" ? entry.updatedAt : 0;
          var cloudValue = entry.value === undefined ? null : entry.value;

          if (cloudTs > localTs) {
            if (cloudValue === null) {
              if (localValue !== null) {
                localStorage.removeItem(key);
                restored = true;
              }
            } else if (cloudValue !== localValue) {
              localStorage.setItem(key, cloudValue);
              restored = true;
            }
            meta[key] = cloudTs;
          } else if (localTs > cloudTs) {
            uploads.push(key);
          } else if (localValue !== cloudValue) {
            uploads.push(key);
          }
        } else if (localValue !== null) {
          uploads.push(key);
        }
      });

      writeMeta(meta);

      return uploads.reduce(function (promise, key) {
        return promise.then(function () {
          return pushKey(key).catch(function (error) {
            console.warn("Cloud save upload failed (" + key + "):", error && (error.code || error.message));
          });
        });
      }, Promise.resolve()).then(function () {
        return restored;
      });
    }).catch(function (error) {
      console.warn("Cloud save sync failed:", error && (error.code || error.message));
      return false;
    });

    mergePromise = chain;
    chain.then(function () {
      if (mergePromise === chain) {
        mergePromise = null;
      }
    });
    return chain;
  }

  function startSync(user) {
    currentUser = user || null;
    if (!currentUser || !db) {
      return;
    }
    mergeWithCloud().then(function (restored) {
      if (restored) {
        window.location.reload();
      }
    });
  }

  function initFirebase() {
    if (window.location.protocol === "file:") {
      return;
    }
    if (typeof firebase === "undefined" || !firebase.initializeApp) {
      return;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(CONFIG);
      }
    } catch (error) {
      console.warn("Firebase init failed:", error && error.message);
      return;
    }

    if (firebase.firestore) {
      try {
        db = firebase.firestore();
      } catch (error) {
        db = null;
      }
    }

    try {
      firebase.auth().onAuthStateChanged(function (user) {
        startSync(user);
      });
    } catch (error) {
      console.warn("Firebase auth unavailable:", error && error.message);
    }
  }

  window.CoolplaySave = {
    get: get,
    set: set,
    remove: remove,
    getJson: getJson,
    setJson: setJson,
    syncKeys: SYNC_KEYS.slice()
  };
  window.COOLPLAY_FIREBASE_CONFIG = CONFIG;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFirebase, { once: true });
  } else {
    initFirebase();
  }
})();
