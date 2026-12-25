/**
 * Klien API Google Apps Script untuk QC App
 */
window.QCApi = (function () {
  function isConfigured() {
    const url = (window.APP_CONFIG && window.APP_CONFIG.API_URL) || '';
    return url.indexOf('https://script.google.com/') === 0 && url.indexOf('/exec') !== -1;
  }

  async function call(action, payload, token) {
    if (!isConfigured()) {
      throw new Error('URL API belum diisi di config.js.');
    }

    const controller = new AbortController();
    const timeoutMs = (window.APP_CONFIG && window.APP_CONFIG.REQUEST_TIMEOUT_MS) || 25000;
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);

    try {
      const response = await fetch(window.APP_CONFIG.API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify({
          action: action,
          token: token || '',
          payload: payload || {}
        }),
        redirect: 'follow',
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error('Server merespons status HTTP ' + response.status);
      }

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('Respons server bukan JSON yang valid.');
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        const timeoutErr = new Error('Koneksi ke server terlalu lama (timeout).');
        timeoutErr.isNetworkError = true;
        throw timeoutErr;
      }
      if (!navigator.onLine || err instanceof TypeError) {
        const netErr = new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
        netErr.isNetworkError = true;
        throw netErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    call: call,
    isConfigured: isConfigured
  };
})();