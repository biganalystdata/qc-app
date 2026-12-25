/**
 * Manajemen Antrean Offline & Sinkronisasi Otomatis (terikat per user)
 */
window.QCSync = (function () {
  let isSyncing = false;
  let stripEl = null;
  let stripTextEl = null;
  let stripBtnEl = null;

  function init() {
    stripEl = document.getElementById('status-strip');
    stripTextEl = document.getElementById('status-strip-text');
    stripBtnEl = document.getElementById('status-strip-sync-btn');

    if (stripBtnEl) {
      stripBtnEl.addEventListener('click', function () {
        processQueue(true);
      });
    }

    // Event online & kembali aktif (penting untuk iOS Safari yang tidak punya Background Sync API)
    window.addEventListener('online', function () {
      window.QCUI.toast('Koneksi kembali online.', 'info', { duration: 2200 });
      updateStatusBanner();
      processQueue();
    });

    window.addEventListener('offline', function () {
      window.QCUI.toast('Anda sedang offline. Input tetap bisa dilakukan dan disimpan di perangkat.', 'warning', { duration: 4000 });
      updateStatusBanner();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        processQueue();
      }
    });

    window.addEventListener('focus', function () {
      if (navigator.onLine) {
        processQueue();
      }
    });

    // Terima pemicu dari Service Worker Background Sync
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', function (event) {
        if (event.data && event.data.type === 'TRIGGER_SYNC') {
          processQueue();
        }
      });
    }

    updateStatusBanner();
  }

  async function enqueue(payload, username) {
    const owner = String(username || '').trim().toLowerCase();
    await window.QCDB.addQueueItem({
      idInput: payload.idInput,
      ownerUser: owner,
      action: 'saveAccessories',
      payload: payload,
      createdAt: Date.now()
    });

    await registerBackgroundSync();
    await updateStatusBanner();
  }

  async function registerBackgroundSync() {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        await reg.sync.register('qc-sync-queue');
      } catch (e) {
        // Fallback otomatis ditangani oleh listener online / visibilitychange
      }
    }
  }

  async function processQueue(manualTrigger) {
    if (isSyncing || !navigator.onLine) {
      await updateStatusBanner();
      return;
    }

    const session = window.QCAuth.getSession();
    if (!session) {
      // Antrean tetap aman di IndexedDB dan akan dikirim setelah user pemiliknya login lagi
      await updateStatusBanner();
      return;
    }

    const queue = await window.QCDB.getQueueByUser(session.user.username);
    if (queue.length === 0) {
      await updateStatusBanner();
      return;
    }

    isSyncing = true;
    await updateStatusBanner(true, queue.length);

    let sentCount = 0;
    let latestPreview = null;

    try {
      for (let i = 0; i < queue.length; i++) {
        if (!navigator.onLine) break;
        const item = queue[i];

        try {
          const res = await window.QCApi.call(item.action || 'saveAccessories', item.payload, session.token);

          if (res.ok) {
            await window.QCDB.removeQueueItem(item.idInput);
            sentCount++;
            if (res.lastPreview) latestPreview = res.lastPreview;
          } else if (res.code === 'UNAUTHORIZED' || res.code === 'SESSION_EXPIRED') {
            // Sesi habis: jangan hapus antrean! Biarkan tetap ada sampai user login kembali
            window.QCAuth.clearSession();
            window.QCUI.toast('Sesi berakhir saat sinkronisasi. Silakan login lagi untuk mengirim ' + (queue.length - sentCount) + ' data menunggu.', 'warning', { duration: 5000 });
            if (window.QCApp) window.QCApp.showLoginView();
            break;
          } else if (res.code === 'VALIDATION_ERROR') {
            // Data ditolak aturan validasi (misal DB_SOURCE satuan beda) -> hapus dari antrean dan beri tahu user
            await window.QCDB.removeQueueItem(item.idInput);
            window.QCUI.toast('1 data antrean ditolak server: ' + (res.message || 'Validasi gagal.'), 'error', { duration: 6000 });
          } else {
            // Error server sementara (misal upload foto gagal / server sibuk) -> hentikan & coba lagi nanti
            break;
          }
        } catch (netErr) {
          // Koneksi putus di tengah jalan -> hentikan & biarkan sisa di antrean
          break;
        }
      }

      if (sentCount > 0) {
        window.QCAuth.touchSession();
        window.QCUI.toast(sentCount + ' data offline berhasil terkirim ke server!', 'success');
        if (latestPreview && window.QCAccessoriesModule) {
          window.QCAccessoriesModule.renderPreview(latestPreview);
          await window.QCDB.setKV('last_preview_' + session.user.username.toLowerCase(), latestPreview);
        }
        if (window.QCPwa) window.QCPwa.notifyFirstSaveSuccess();
      } else if (manualTrigger) {
        window.QCUI.toast('Belum berhasil mengirim antrean. Akan dicoba otomatis saat koneksi stabil.', 'warning');
      }
    } finally {
      isSyncing = false;
      await updateStatusBanner();
    }
  }

  async function updateStatusBanner(syncingNow, customCount) {
    if (!stripEl || !stripTextEl) return;

    const session = window.QCAuth.getSession();
    const pendingCount = customCount !== undefined
      ? customCount
      : (session ? await window.QCDB.countQueueByUser(session.user.username) : 0);

    const offline = !navigator.onLine;

    if (!offline && pendingCount === 0) {
      stripEl.classList.add('hidden');
      return;
    }

    stripEl.classList.remove('hidden', 'status-strip--offline', 'status-strip--syncing');

    if (offline) {
      stripEl.classList.add('status-strip--offline');
      stripTextEl.textContent = pendingCount > 0
        ? 'Mode Offline · ' + pendingCount + ' data menunggu dikirim otomatis'
        : 'Mode Offline · Aplikasi tetap bisa digunakan untuk input data';
      stripBtnEl.classList.add('hidden');
    } else if (syncingNow) {
      stripEl.classList.add('status-strip--syncing');
      stripTextEl.textContent = 'Mengirim ' + pendingCount + ' data menunggu ke server...';
      stripBtnEl.classList.add('hidden');
    } else {
      stripEl.classList.add('status-strip--syncing');
      stripTextEl.textContent = pendingCount + ' data menunggu sinkronisasi';
      stripBtnEl.classList.remove('hidden');
    }
  }

  return {
    init: init,
    enqueue: enqueue,
    processQueue: processQueue,
    updateStatusBanner: updateStatusBanner
  };
})();