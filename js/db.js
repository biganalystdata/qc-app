/**
 * Penyimpanan lokal berbasis IndexedDB untuk QC App:
 * - crypto_keys : Menyimpan kunci AES-GCM non-extractable untuk Remember Me
 * - kv_store    : Menyimpan kredensial terenkripsi, cache master data, & preview terakhir
 * - offline_queue: Menyimpan antrean form offline (termasuk foto) terikat per user
 */
window.QCDB = (function () {
  const DB_NAME = 'qc_big_plant_db';
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = function (event) {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('crypto_keys')) {
          db.createObjectStore('crypto_keys');
        }
        if (!db.objectStoreNames.contains('kv_store')) {
          db.createObjectStore('kv_store');
        }
        if (!db.objectStoreNames.contains('offline_queue')) {
          const store = db.createObjectStore('offline_queue', { keyPath: 'idInput' });
          store.createIndex('by_user', 'ownerUser', { unique: false });
          store.createIndex('by_created', 'createdAt', { unique: false });
        }
      };

      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function runTx(storeName, mode, callback) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const result = callback(store);
        tx.oncomplete = function () {
          resolve(result && result.result !== undefined ? result.result : result);
        };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error || new Error('Transaksi dibatalkan')); };
      });
    });
  }

  function getKV(key) {
    return runTx('kv_store', 'readonly', function (store) {
      return store.get(key);
    });
  }

  function setKV(key, value) {
    return runTx('kv_store', 'readwrite', function (store) {
      return store.put(value, key);
    });
  }

  function deleteKV(key) {
    return runTx('kv_store', 'readwrite', function (store) {
      return store.delete(key);
    });
  }

  function getKey(keyName) {
    return runTx('crypto_keys', 'readonly', function (store) {
      return store.get(keyName);
    });
  }

  function setKey(keyName, cryptoKey) {
    return runTx('crypto_keys', 'readwrite', function (store) {
      return store.put(cryptoKey, keyName);
    });
  }

  function deleteKey(keyName) {
    return runTx('crypto_keys', 'readwrite', function (store) {
      return store.delete(keyName);
    });
  }

  // --- Antrean Offline (terikat ke user pembuatnya) ---
  function addQueueItem(item) {
    return runTx('offline_queue', 'readwrite', function (store) {
      return store.put(item);
    });
  }

  function removeQueueItem(idInput) {
    return runTx('offline_queue', 'readwrite', function (store) {
      return store.delete(idInput);
    });
  }

  function getQueueByUser(username) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction('offline_queue', 'readonly');
        const store = tx.objectStore('offline_queue');
        const index = store.index('by_user');
        const req = index.getAll(IDBKeyRange.only(String(username || '').toLowerCase()));
        req.onsuccess = function () {
          const items = req.result || [];
          items.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
          resolve(items);
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function countQueueByUser(username) {
    return getQueueByUser(username).then(function (items) {
      return items.length;
    });
  }

  return {
    getKV: getKV,
    setKV: setKV,
    deleteKV: deleteKV,
    getKey: getKey,
    setKey: setKey,
    deleteKey: deleteKey,
    addQueueItem: addQueueItem,
    removeQueueItem: removeQueueItem,
    getQueueByUser: getQueueByUser,
    countQueueByUser: countQueueByUser
  };
})();