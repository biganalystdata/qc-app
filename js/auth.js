/**
 * Manajemen Autentikasi, Sesi 7 Hari, & Remember Me Terenkripsi (Web Crypto AES-GCM)
 */
window.QCAuth = (function () {
  const SESSION_STORAGE_KEY = 'qc_app_session_v1';
  const REMEMBER_CRYPTO_KEY_NAME = 'remember_me_aes_key';
  const REMEMBER_DATA_KEY = 'remember_me_payload';
  const DAY_MS = 24 * 60 * 60 * 1000;

  // --- Manajemen Sesi Lokal ---
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const sess = JSON.parse(raw);
      if (!sess || !sess.token || !sess.user || !sess.user.username) return null;
      if (sess.expiresAt && Date.now() > new Date(sess.expiresAt).getTime()) {
        clearSession();
        return null;
      }
      return sess;
    } catch (e) {
      return null;
    }
  }

  function saveSession(token, user, expiresAt) {
    const days = (window.APP_CONFIG && window.APP_CONFIG.SESSION_DAYS) || 7;
    const exp = expiresAt || new Date(Date.now() + days * DAY_MS).toISOString();
    const data = {
      token: token,
      user: {
        username: user.username,
        role: user.role
      },
      expiresAt: exp,
      lastActiveAt: Date.now()
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
    return data;
  }

  function touchSession() {
    const sess = getSession();
    if (!sess) return;
    const days = (window.APP_CONFIG && window.APP_CONFIG.SESSION_DAYS) || 7;
    sess.expiresAt = new Date(Date.now() + days * DAY_MS).toISOString();
    sess.lastActiveAt = Date.now();
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sess));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  }

  // --- Web Crypto AES-GCM untuk Remember Me (Maksimal 3 Hari) ---
  function hasWebCrypto() {
    return !!(window.crypto && window.crypto.subtle);
  }

  async function getOrCreateAesKey() {
    let key = await window.QCDB.getKey(REMEMBER_CRYPTO_KEY_NAME);
    if (key) return key;

    key = await window.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // non-extractable sesuai spesifikasi keamanan
      ['encrypt', 'decrypt']
    );
    await window.QCDB.setKey(REMEMBER_CRYPTO_KEY_NAME, key);
    return key;
  }

  async function saveRememberMe(username, password) {
    if (!hasWebCrypto()) return;
    const key = await getOrCreateAesKey();
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify({
      username: username,
      password: password
    }));
    const ciphertext = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      encoded
    );

    const days = (window.APP_CONFIG && window.APP_CONFIG.REMEMBER_DAYS) || 3;
    await window.QCDB.setKV(REMEMBER_DATA_KEY, {
      iv: Array.from(iv),
      data: Array.from(new Uint8Array(ciphertext)),
      expiresAt: Date.now() + days * DAY_MS
    });
  }

  async function loadRememberMe() {
    if (!hasWebCrypto()) return null;
    try {
      const record = await window.QCDB.getKV(REMEMBER_DATA_KEY);
      if (!record) return null;

      // Hapus otomatis jika sudah lewat 3 hari
      if (!record.expiresAt || Date.now() > record.expiresAt) {
        await clearRememberMe();
        return null;
      }

      const key = await window.QCDB.getKey(REMEMBER_CRYPTO_KEY_NAME);
      if (!key) {
        await clearRememberMe();
        return null;
      }

      const iv = new Uint8Array(record.iv);
      const data = new Uint8Array(record.data);
      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        data
      );
      const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
      return {
        username: parsed.username || '',
        password: parsed.password || ''
      };
    } catch (e) {
      await clearRememberMe();
      return null;
    }
  }

  async function clearRememberMe() {
    await window.QCDB.deleteKV(REMEMBER_DATA_KEY);
    await window.QCDB.deleteKey(REMEMBER_CRYPTO_KEY_NAME);
  }

  // --- Aksi Login, Validasi Sesi, dan Logout ---
  async function login(username, password, rememberChecked) {
    const res = await window.QCApi.call('login', {
      username: username,
      password: password
    });

    if (!res.ok) {
      throw new Error(res.message || 'Login gagal.');
    }

    const session = saveSession(res.token, res.user, res.expiresAt);

    if (rememberChecked) {
      await saveRememberMe(username, password);
    } else {
      await clearRememberMe();
    }

    return session;
  }

  async function logout() {
    const sess = getSession();
    // Cabut token di server jika sedang online (abaikan error jaringan agar user tetap bisa logout)
    if (sess && sess.token && navigator.onLine) {
      try {
        await window.QCApi.call('logout', {}, sess.token);
      } catch (e) {}
    }
    // Hapus sesi lokal, tetapi JANGAN hapus Remember Me sesuai aturan PDF
    clearSession();
  }

  return {
    getSession: getSession,
    saveSession: saveSession,
    touchSession: touchSession,
    clearSession: clearSession,
    saveRememberMe: saveRememberMe,
    loadRememberMe: loadRememberMe,
    clearRememberMe: clearRememberMe,
    login: login,
    logout: logout
  };
})();