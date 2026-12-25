/**
 * Manajemen PWA: Service Worker, Update Toast ("Muat ulang"),
 * dan Tombol "Add to Home Screen" setelah Save pertama berhasil.
 */
window.QCPwa = (function () {
  const FIRST_SAVE_KEY = 'qc_app_first_save_done';
  const INSTALL_DISMISSED_KEY = 'qc_app_install_dismissed';

  let deferredPrompt = null;
  let waitingWorker = null;
  let bannerEl = null;
  let bannerTextEl = null;
  let installBtnEl = null;
  let dismissBtnEl = null;

  function init() {
    bannerEl = document.getElementById('install-banner');
    bannerTextEl = document.getElementById('install-banner-text');
    installBtnEl = document.getElementById('btn-install-pwa');
    dismissBtnEl = document.getElementById('btn-dismiss-install');

    registerServiceWorker();
    bindInstallEvents();
  }

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function isIos() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        if (reg.waiting) {
          showUpdateToast(reg.waiting);
        }

        reg.addEventListener('updatefound', function () {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', function () {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateToast(newWorker);
            }
          });
        });
      }).catch(function () {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }

  function showUpdateToast(worker) {
    waitingWorker = worker;
    window.QCUI.toast('Versi baru QC App tersedia.', 'info', {
      duration: 0,
      actionText: 'Muat ulang',
      onAction: function () {
        if (waitingWorker) {
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        } else {
          window.location.reload();
        }
      }
    });
  }

  function bindInstallEvents() {
    // Tangkap prompt install Android/Desktop, tapi JANGAN tampilkan di awal!
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      maybeShowInstallBanner();
    });

    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      if (bannerEl) bannerEl.classList.add('hidden');
      window.QCUI.toast('QC App berhasil dipasang di layar utama!', 'success');
    });

    if (installBtnEl) {
      installBtnEl.addEventListener('click', async function () {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          deferredPrompt = null;
          if (choice && choice.outcome === 'accepted' && bannerEl) {
            bannerEl.classList.add('hidden');
          }
        } else if (isIos()) {
          window.QCUI.confirmDialog(
            'Pasang di Layar Utama (iPhone/iPad)',
            'Di browser Safari: ketuk ikon Share (kotak dengan panah ke atas) di bawah layar, lalu gulir dan pilih "Add to Home Screen" (Tambahkan ke Layar Utama).',
            'Mengerti'
          );
        }
      });
    }

    if (dismissBtnEl) {
      dismissBtnEl.addEventListener('click', function () {
        localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
        if (bannerEl) bannerEl.classList.add('hidden');
      });
    }
  }

  function notifyFirstSaveSuccess() {
    localStorage.setItem(FIRST_SAVE_KEY, '1');
    maybeShowInstallBanner();
  }

  function maybeShowInstallBanner() {
    if (!bannerEl || isStandalone()) return;
    if (localStorage.getItem(FIRST_SAVE_KEY) !== '1') return;
    if (localStorage.getItem(INSTALL_DISMISSED_KEY) === '1') return;

    if (deferredPrompt) {
      bannerTextEl.textContent = 'Pasang QC App ke layar utama agar bisa dibuka cepat tanpa bilah alamat.';
      installBtnEl.textContent = 'Add to Home Screen';
      bannerEl.classList.remove('hidden');
    } else if (isIos()) {
      bannerTextEl.textContent = 'Di iPhone/iPad: ketuk Share > Add to Home Screen untuk memasang QC App.';
      installBtnEl.textContent = 'Lihat Cara';
      bannerEl.classList.remove('hidden');
    }
  }

  return {
    init: init,
    notifyFirstSaveSuccess: notifyFirstSaveSuccess
  };
})();