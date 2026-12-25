/**
 * Pengendali Utama QC App (QC BIG Plant)
 */
window.QCApp = (function () {
  let activeMenuId = 'accessories';
  let currentMenus = [];

  const els = {};

  async function boot() {
    cacheDom();
    window.QCAccessoriesModule.init();
    bindLoginEvents();
    bindHeaderEvents();

    if (window.QCPwa) window.QCPwa.init();
    if (window.QCSync) window.QCSync.init();

    const session = window.QCAuth.getSession();
    if (session) {
      await enterApp(session);
    } else {
      await showLoginView();
    }
  }

  function cacheDom() {
    els.loginView = document.getElementById('login-view');
    els.appView = document.getElementById('app-view');
    els.loginForm = document.getElementById('login-form');
    els.loginUser = document.getElementById('login-user');
    els.loginPassword = document.getElementById('login-password');
    els.chkShowPass = document.getElementById('chk-show-password');
    els.chkRemember = document.getElementById('chk-remember-me');
    els.btnLogin = document.getElementById('btn-login');
    els.sidebarNav = document.getElementById('sidebar-nav');
    els.bottomBar = document.getElementById('bottom-bar');
    els.btnDashboard = document.getElementById('btn-dashboard');
    els.headerUsername = document.getElementById('header-username');
    els.btnLogout = document.getElementById('btn-logout');
    els.formSkeleton = document.getElementById('form-skeleton');
    els.formEl = document.getElementById('qc-accessories-form');
  }

  function bindLoginEvents() {
    els.chkShowPass.addEventListener('change', function () {
      els.loginPassword.type = els.chkShowPass.checked ? 'text' : 'password';
    });

    // Menghilangkan centang Remember Me langsung menghapus data tersimpan
    els.chkRemember.addEventListener('change', async function () {
      if (!els.chkRemember.checked) {
        await window.QCAuth.clearRememberMe();
      }
    });

    els.loginForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const username = els.loginUser.value.trim();
      const password = els.loginPassword.value;
      if (!username || !password) {
        window.QCUI.toast('User dan Password wajib diisi.', 'error');
        return;
      }

      els.btnLogin.disabled = true;
      els.btnLogin.querySelector('span').textContent = 'Memproses...';

      try {
        const session = await window.QCAuth.login(username, password, els.chkRemember.checked);
        window.QCUI.toast('Login berhasil. Selamat datang, ' + session.user.username + '!', 'success');
        await enterApp(session);
      } catch (err) {
        window.QCUI.toast(err.message || 'Login gagal.', 'error', { duration: 4500 });
      } finally {
        els.btnLogin.disabled = false;
        els.btnLogin.querySelector('span').textContent = 'Login';
      }
    });
  }

  function bindHeaderEvents() {
    els.btnDashboard.addEventListener('click', function (e) {
      const href = els.btnDashboard.getAttribute('href');
      if (!href || href === '#' || href === '[URL_DASHBOARD]') {
        e.preventDefault();
        window.QCUI.toast('Link Dashboard belum diisi di sheet DB_MENU.', 'warning');
      }
    });

    els.btnLogout.addEventListener('click', async function () {
      const ok = await window.QCUI.confirmDialog(
        'Logout dari QC App?',
        'Anda perlu login kembali untuk mengakses aplikasi.',
        'Logout'
      );
      if (!ok) return;

      els.btnLogout.classList.add('is-active');
      await window.QCAuth.logout();
      els.btnLogout.classList.remove('is-active');
      window.QCUI.toast('Anda telah logout.', 'info');
      await showLoginView();
    });
  }

  async function showLoginView() {
    els.appView.classList.add('hidden');
    els.loginView.classList.remove('hidden');

    // Kosong secara default
    els.loginUser.value = '';
    els.loginPassword.value = '';
    els.loginPassword.type = 'password';
    els.chkShowPass.checked = false;
    els.chkRemember.checked = false;

    // Isi otomatis hanya jika Remember Me masih berlaku (<= 3 hari)
    const remembered = await window.QCAuth.loadRememberMe();
    if (remembered && remembered.username) {
      els.loginUser.value = remembered.username;
      els.loginPassword.value = remembered.password;
      els.chkRemember.checked = true;
    }

    if (window.QCSync) window.QCSync.updateStatusBanner();
  }

  async function enterApp(session) {
    els.loginView.classList.add('hidden');
    els.appView.classList.remove('hidden');
    els.headerUsername.textContent = session.user.username;

    // 1. Muat cache master data & preview dari IndexedDB terlebih dahulu (agar tampil < 3 detik)
    const cached = await window.QCDB.getKV('bootstrap_cache');
    const cachedPreview = await window.QCDB.getKV('last_preview_' + session.user.username.toLowerCase());

    if (cached) {
      applyBootstrapData(cached, cachedPreview);
    } else {
      // Tampilkan skeleton screen hanya jika cache pertama kali masih kosong
      toggleSkeleton(true);
    }

    // 2. Segarkan dari server jika sedang online
    if (navigator.onLine) {
      await refreshBootstrapFromServer(session);
      // Kirim otomatis antrean offline milik user ini jika ada
      if (window.QCSync) window.QCSync.processQueue();
    } else {
      toggleSkeleton(false);
    }

    if (window.QCSync) window.QCSync.updateStatusBanner();
  }

  async function refreshBootstrapFromServer(session) {
    try {
      const res = await window.QCApi.call('getBootstrap', {}, session.token);
      if (res.ok) {
        window.QCAuth.touchSession();
        await window.QCDB.setKV('bootstrap_cache', {
          menus: res.menus || [],
          ops: res.ops || { namaQc: [], keterangan: [] },
          source: res.source || []
        });
        if (res.lastPreview) {
          await window.QCDB.setKV('last_preview_' + session.user.username.toLowerCase(), res.lastPreview);
        }
        applyBootstrapData(res, res.lastPreview);
      } else if (res.code === 'UNAUTHORIZED' || res.code === 'SESSION_EXPIRED') {
        window.QCAuth.clearSession();
        window.QCUI.toast(res.message || 'Sesi berakhir. Silakan login kembali.', 'warning');
        await showLoginView();
      }
    } catch (err) {
      // Jika offline/timeout, tetap gunakan data cache tanpa mengganggu pengguna
    } finally {
      toggleSkeleton(false);
    }
  }

  function applyBootstrapData(data, preview) {
    currentMenus = data.menus || [];
    renderMenus(currentMenus);
    window.QCAccessoriesModule.setMasterData(data.ops, data.source);
    window.QCAccessoriesModule.renderPreview(preview || null);
  }

  function toggleSkeleton(show) {
    els.formSkeleton.classList.toggle('hidden', !show);
    els.formEl.classList.toggle('hidden', show);
  }

  /* ---------- Render Menu dari DB_MENU (Sidebar Desktop & Bottom Bar Mobile) ---------- */
  function renderMenus(menus) {
    // Pisahkan tombol Dashboard (masuk header) dari menu navigasi
    const dashMenu = menus.find(function (m) { return m.menuId.toLowerCase() === 'dashboard'; });
    if (dashMenu && dashMenu.url && dashMenu.url !== '[URL_DASHBOARD]') {
      els.btnDashboard.setAttribute('href', dashMenu.url);
    } else {
      els.btnDashboard.setAttribute('href', '#');
    }

    const navMenus = menus.filter(function (m) { return m.menuId.toLowerCase() !== 'dashboard'; });

    // 1. Sidebar Desktop
    els.sidebarNav.innerHTML = '';
    navMenus.forEach(function (menu) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isLocked = menu.status === 'LOCKED';
      const isActive = !isLocked && menu.menuId === activeMenuId;
      btn.className = 'menu-pill' + (isActive ? ' menu-pill--active' : '') + (isLocked ? ' menu-pill--locked' : '');
      btn.innerHTML = '<span></span>' + getMenuIconSvg(isLocked ? 'lock' : menu.icon);
      btn.querySelector('span').textContent = menu.label;
      btn.addEventListener('click', function () { handleMenuClick(menu); });
      els.sidebarNav.appendChild(btn);
    });

    // 2. Bottom Bar HP & Tablet (maks 5 tombol; jika > 5, sisanya di "Lainnya")
    els.bottomBar.innerHTML = '';
    const hasMore = navMenus.length > 5;
    const visibleMenus = hasMore ? navMenus.slice(0, 4) : navMenus;
    const overflowMenus = hasMore ? navMenus.slice(4) : [];

    visibleMenus.forEach(function (menu) {
      const isLocked = menu.status === 'LOCKED';
      const isActive = !isLocked && menu.menuId === activeMenuId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bottom-bar__item' + (isActive ? ' bottom-bar__item--active' : '');
      btn.innerHTML = getMenuIconSvg(isLocked ? 'lock' : menu.icon) + '<span></span>';
      btn.querySelector('span').textContent = menu.label;
      btn.addEventListener('click', function () { handleMenuClick(menu); });
      els.bottomBar.appendChild(btn);
    });

    if (hasMore) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'bottom-bar__item';
      moreBtn.innerHTML = getMenuIconSvg('more') + '<span>Lainnya</span>';
      moreBtn.addEventListener('click', function () { showMoreMenusSheet(overflowMenus); });
      els.bottomBar.appendChild(moreBtn);
    }
  }

  function handleMenuClick(menu) {
    if (menu.status === 'LOCKED') {
      window.QCUI.toast('Menu belum tersedia', 'info');
      return;
    }
    activeMenuId = menu.menuId;
    renderMenus(currentMenus);
  }

  function showMoreMenusSheet(menus) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.innerHTML = '<h3 class="modal-title">Menu Lainnya</h3><div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;"></div>' +
      '<button type="button" class="btn btn--secondary btn--full">Tutup</button>';

    const listWrap = card.querySelector('div');
    menus.forEach(function (menu) {
      const isLocked = menu.status === 'LOCKED';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-pill' + (isLocked ? ' menu-pill--locked' : '');
      btn.innerHTML = '<span></span>' + getMenuIconSvg(isLocked ? 'lock' : menu.icon);
      btn.querySelector('span').textContent = menu.label;
      btn.addEventListener('click', function () {
        close();
        handleMenuClick(menu);
      });
      listWrap.appendChild(btn);
    });

    function close() {
      overlay.classList.remove('modal-overlay--show');
      setTimeout(function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 180);
    }

    card.querySelector('.btn--secondary').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-overlay--show'); });
  }

  function getMenuIconSvg(type) {
    if (type === 'accessories') {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"></path>' +
        '<path d="m3.3 7 8.7 5 8.7-5"></path><path d="M12 22V12"></path></svg>';
    }
    if (type === 'more') {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>';
    }
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
  }

  document.addEventListener('DOMContentLoaded', boot);

  return {
    showLoginView: showLoginView
  };
})();