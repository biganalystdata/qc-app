/**
 * Komponen antarmuka bersama: Toast, Modal Konfirmasi, Tanggal WIB, UUID
 */
window.QCUI = (function () {
  let toastContainer = null;

  function ensureToastContainer() {
    if (!toastContainer) {
      toastContainer = document.getElementById('toast-container');
      if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toast-container';
        toastContainer.className = 'toast-container';
        toastContainer.setAttribute('aria-live', 'polite');
        document.body.appendChild(toastContainer);
      }
    }
    return toastContainer;
  }

  /**
   * Menampilkan toast: type = 'success' | 'error' | 'warning' | 'info'
   * options = { duration, actionText, onAction }
   */
  function toast(message, type, options) {
    const container = ensureToastContainer();
    const opts = options || {};
    const duration = opts.duration !== undefined ? opts.duration : 3600;

    const el = document.createElement('div');
    el.className = 'toast toast--' + (type || 'info');

    const textSpan = document.createElement('span');
    textSpan.className = 'toast__text';
    textSpan.textContent = message;
    el.appendChild(textSpan);

    if (opts.actionText && typeof opts.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast__action';
      btn.textContent = opts.actionText;
      btn.addEventListener('click', function () {
        opts.onAction();
        dismiss();
      });
      el.appendChild(btn);
    }

    container.appendChild(el);
    requestAnimationFrame(function () {
      el.classList.add('toast--show');
    });

    function dismiss() {
      el.classList.remove('toast--show');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 250);
    }

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }
    return dismiss;
  }

  /**
   * Modal konfirmasi sederhana (mengembalikan Promise<boolean>)
   */
  function confirmDialog(title, message, confirmLabel) {
    return new Promise(function (resolve) {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true">' +
          '<h3 class="modal-title"></h3>' +
          '<p class="modal-desc"></p>' +
          '<div class="modal-actions">' +
            '<button type="button" class="btn btn--secondary modal-cancel">Batal</button>' +
            '<button type="button" class="btn btn--primary modal-ok"></button>' +
          '</div>' +
        '</div>';

      overlay.querySelector('.modal-title').textContent = title;
      overlay.querySelector('.modal-desc').textContent = message;
      overlay.querySelector('.modal-ok').textContent = confirmLabel || 'Ya, Lanjutkan';

      function close(result) {
        overlay.classList.remove('modal-overlay--show');
        setTimeout(function () {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          resolve(result);
        }, 180);
      }

      overlay.querySelector('.modal-cancel').addEventListener('click', function () { close(false); });
      overlay.querySelector('.modal-ok').addEventListener('click', function () { close(true); });
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false);
      });

      document.body.appendChild(overlay);
      requestAnimationFrame(function () {
        overlay.classList.add('modal-overlay--show');
      });
    });
  }

  /**
   * Mengembalikan tanggal hari ini di zona waktu Asia/Jakarta (WIB) format YYYY-MM-DD
   */
  function todayWibIso() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());

    const map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    return map.year + '-' + map.month + '-' + map.day;
  }

  /**
   * Membuat UUID v4 untuk ID_INPUT anti data ganda
   */
  function generateUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  return {
    toast: toast,
    confirmDialog: confirmDialog,
    todayWibIso: todayWibIso,
    generateUuid: generateUuid
  };
})();