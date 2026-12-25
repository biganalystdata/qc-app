/**
 * Modul Form QC Accessories & Data Preview
 */
window.QCAccessoriesModule = (function () {
  let state = {
    ops: { namaQc: [], keterangan: [] },
    source: [],
    selectedPo: '',
    selectedItemObj: null,
    photoBase64: '',
    isSubmitting: false
  };

  let els = {};

  function init() {
    els = {
      form: document.getElementById('qc-accessories-form'),
      tglIncoming: document.getElementById('inp-tgl-incoming'),
      tglCek: document.getElementById('inp-tgl-cek'),
      namaQc: document.getElementById('inp-nama-qc'),
      ddNamaQc: document.getElementById('dd-nama-qc'),
      noSj: document.getElementById('inp-no-sj'),
      noPo: document.getElementById('inp-no-po'),
      ddNoPo: document.getElementById('dd-no-po'),
      item: document.getElementById('inp-item'),
      ddItem: document.getElementById('dd-item'),
      qtyCek: document.getElementById('inp-qty-cek'),
      badgeSatuan: document.getElementById('badge-satuan'),
      c1: document.getElementById('inp-c1'),
      c2: document.getElementById('inp-c2'),
      c3: document.getElementById('inp-c3'),
      keterangan: document.getElementById('inp-keterangan'),
      ddKeterangan: document.getElementById('dd-keterangan'),
      breakMenit: document.getElementById('inp-break'),
      btnCamera: document.getElementById('btn-photo-camera'),
      btnGallery: document.getElementById('btn-photo-gallery'),
      inpCamera: document.getElementById('inp-photo-camera'),
      inpGallery: document.getElementById('inp-photo-gallery'),
      photoBox: document.getElementById('photo-preview-box'),
      photoImg: document.getElementById('photo-preview-img'),
      photoSize: document.getElementById('photo-preview-size'),
      btnPhotoRemove: document.getElementById('btn-photo-remove'),
      waktuMulai: document.getElementById('inp-waktu-mulai'),
      waktuSelesai: document.getElementById('inp-waktu-selesai'),
      btnReset: document.getElementById('btn-reset'),
      btnSave: document.getElementById('btn-save')
    };

    mountPreviewCards();
    setDefaultDates();
    bindSearchables();
    bindNumericInputs();
    bindTimeInputs();
    bindPhotoInputs();
    bindFormActions();
  }

  function mountPreviewCards() {
    const tpl = document.getElementById('tpl-data-preview');
    const desktopSlot = document.getElementById('preview-desktop-slot');
    const mobileSlot = document.getElementById('preview-mobile-slot');
    desktopSlot.innerHTML = '';
    mobileSlot.innerHTML = '';
    desktopSlot.appendChild(tpl.content.cloneNode(true));
    mobileSlot.appendChild(tpl.content.cloneNode(true));
  }

  function setMasterData(ops, source) {
    state.ops = ops || { namaQc: [], keterangan: [] };
    state.source = Array.isArray(source) ? source : [];
  }

  function renderPreview(preview) {
    const fields = [
      'tanggalIncoming', 'tanggalCek', 'namaQc', 'item',
      'noSuratJalan', 'noPo', 'waktuMulai', 'waktuSelesai'
    ];
    fields.forEach(function (key) {
      const val = (preview && preview[key]) ? preview[key] : '-';
      document.querySelectorAll('[data-pv="' + key + '"]').forEach(function (node) {
        node.textContent = val;
        node.title = val;
      });
    });
  }

  function setDefaultDates() {
    const today = window.QCUI.todayWibIso();
    els.tglIncoming.value = today;
    els.tglCek.value = today;
  }

  /* ---------- Searchable Dropdown (case-insensitive substring) ---------- */
  function setupSearchDropdown(inputEl, dropdownEl, getOptionsFn, onSelectFn) {
    function render(query) {
      const q = String(query || '').trim().toLowerCase();
      const options = getOptionsFn();
      const filtered = q
        ? options.filter(function (o) { return o.label.toLowerCase().indexOf(q) !== -1; })
        : options;

      dropdownEl.innerHTML = '';
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'search-dropdown__empty';
        empty.textContent = 'Data tidak ditemukan';
        dropdownEl.appendChild(empty);
      } else {
        filtered.slice(0, 60).forEach(function (opt) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'search-dropdown__item';
          btn.textContent = opt.label;
          btn.addEventListener('mousedown', function (e) {
            e.preventDefault();
            onSelectFn(opt);
            dropdownEl.classList.add('hidden');
          });
          dropdownEl.appendChild(btn);
        });
      }
      dropdownEl.classList.remove('hidden');
    }

    inputEl.addEventListener('focus', function () {
      if (!inputEl.disabled) render(inputEl.value);
    });
    inputEl.addEventListener('input', function () {
      if (!inputEl.disabled) render(inputEl.value);
    });
    inputEl.addEventListener('blur', function () {
      setTimeout(function () { dropdownEl.classList.add('hidden'); }, 150);
    });
  }

  function bindSearchables() {
    // 1. Nama QC (wajib dari DB_OPS)
    setupSearchDropdown(
      els.namaQc,
      els.ddNamaQc,
      function () {
        return (state.ops.namaQc || []).map(function (v) { return { label: v, value: v }; });
      },
      function (opt) { els.namaQc.value = opt.value; }
    );

    // 2. Keterangan (dari DB_OPS, boleh ketik bebas)
    setupSearchDropdown(
      els.keterangan,
      els.ddKeterangan,
      function () {
        return (state.ops.keterangan || []).map(function (v) { return { label: v, value: v }; });
      },
      function (opt) { els.keterangan.value = opt.value; }
    );

    // 3. No. PO (unik tanpa duplikat dari DB_SOURCE)
    setupSearchDropdown(
      els.noPo,
      els.ddNoPo,
      function () {
        const seen = {};
        const list = [];
        state.source.forEach(function (row) {
          const k = row.noPo.toLowerCase();
          if (!seen[k]) {
            seen[k] = true;
            list.push({ label: row.noPo, value: row.noPo });
          }
        });
        return list;
      },
      function (opt) {
        const changed = state.selectedPo.toLowerCase() !== opt.value.toLowerCase();
        els.noPo.value = opt.value;
        state.selectedPo = opt.value;
        if (changed) clearItemSelection();
        els.item.disabled = false;
        els.item.placeholder = 'Cari Item untuk PO ini...';
      }
    );

    // Bila user mengedit manual No. PO, nonaktifkan & kosongkan Item sampai PO valid terpilih
    els.noPo.addEventListener('input', function () {
      const exactPo = findExactPo(els.noPo.value);
      if (!exactPo) {
        state.selectedPo = '';
        clearItemSelection();
        els.item.disabled = true;
        els.item.placeholder = 'Pilih No. PO dulu...';
      } else if (exactPo.toLowerCase() !== state.selectedPo.toLowerCase()) {
        state.selectedPo = exactPo;
        clearItemSelection();
        els.item.disabled = false;
        els.item.placeholder = 'Cari Item untuk PO ini...';
      }
    });

    // 4. Item (hanya milik No. PO terpilih, tanpa duplikat)
    setupSearchDropdown(
      els.item,
      els.ddItem,
      function () {
        if (!state.selectedPo) return [];
        const poLow = state.selectedPo.toLowerCase();
        const seen = {};
        const list = [];
        state.source.forEach(function (row) {
          if (row.noPo.toLowerCase() === poLow) {
            const key = row.item.toLowerCase();
            if (!seen[key]) {
              seen[key] = true;
              list.push({ label: row.item, value: row.item, raw: row });
            }
          }
        });
        return list;
      },
      function (opt) {
        els.item.value = opt.value;
        state.selectedItemObj = opt.raw;
        updateSatuanBadge(opt.raw ? opt.raw.satuan : '');
      }
    );

    els.item.addEventListener('input', function () {
      const found = findExactSourceRow(state.selectedPo, els.item.value);
      state.selectedItemObj = found;
      updateSatuanBadge(found ? found.satuan : '');
    });
  }

  function findExactPo(val) {
    const low = String(val || '').trim().toLowerCase();
    if (!low) return '';
    const row = state.source.find(function (r) { return r.noPo.toLowerCase() === low; });
    return row ? row.noPo : '';
  }

  function findExactSourceRow(po, item) {
    const p = String(po || '').trim().toLowerCase();
    const it = String(item || '').trim().toLowerCase();
    if (!p || !it) return null;
    return state.source.find(function (r) {
      return r.noPo.toLowerCase() === p && r.item.toLowerCase() === it;
    }) || null;
  }

  function clearItemSelection() {
    els.item.value = '';
    state.selectedItemObj = null;
    updateSatuanBadge('');
  }

  function updateSatuanBadge(satuan) {
    if (satuan) {
      els.badgeSatuan.textContent = satuan;
      els.badgeSatuan.classList.remove('hidden');
    } else {
      els.badgeSatuan.textContent = '-';
      els.badgeSatuan.classList.add('hidden');
    }
  }

  /* ---------- Input Angka Desimal (koma -> titik, maks 2 desimal) & Integer ---------- */
  function bindNumericInputs() {
    [els.qtyCek, els.c1, els.c2, els.c3].forEach(function (input) {
      input.addEventListener('input', function () {
        let v = input.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
        const parts = v.split('.');
        if (parts.length > 2) {
          v = parts[0] + '.' + parts.slice(1).join('');
        }
        if (parts.length === 2 && parts[1].length > 2) {
          v = parts[0] + '.' + parts[1].substring(0, 2);
        }
        input.value = v;
      });
    });

    els.breakMenit.addEventListener('input', function () {
      els.breakMenit.value = els.breakMenit.value.replace(/[^0-9]/g, '');
    });
  }

  /* ---------- Input Waktu 24 Jam Bermasker Sendiri (tanpa AM/PM) ---------- */
  function bindTimeInputs() {
    [els.waktuMulai, els.waktuSelesai].forEach(function (input) {
      input.addEventListener('input', function () {
        // Terima titik (15.30) maupun titik dua (15:30)
        let v = input.value.replace(/\./g, ':').replace(/[^0-9:]/g, '');
        // Otomatis sisipkan ":" bila mengetik 4 angka langsung seperti 1530
        if (/^\d{4}$/.test(v)) {
          v = v.substring(0, 2) + ':' + v.substring(2, 4);
        }
        input.value = v.substring(0, 5);
      });

      input.addEventListener('blur', function () {
        const normalized = normalizeTime24(input.value);
        if (normalized.ok) {
          input.value = normalized.formatted;
        }
      });
    });
  }

  function normalizeTime24(raw) {
    const s = String(raw || '').trim().replace('.', ':');
    const m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return { ok: false };
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return { ok: false };
    const formatted = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    return { ok: true, formatted: formatted, totalMinutes: hh * 60 + mm };
  }

  /* ---------- Foto Kamera & Galeri Terpisah ---------- */
  function bindPhotoInputs() {
    els.btnCamera.addEventListener('click', function () { els.inpCamera.click(); });
    els.btnGallery.addEventListener('click', function () { els.inpGallery.click(); });

    async function handleFileChange(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;

      try {
        window.QCUI.toast('Memproses & mengompres foto...', 'info', { duration: 1800 });
        const result = await window.QCPhoto.processFile(file);
        state.photoBase64 = result.base64;
        els.photoImg.src = result.base64;
        els.photoSize.textContent = result.sizeKb + ' KB (' + result.width + '×' + result.height + 'px)';
        els.photoBox.classList.remove('hidden');
      } catch (err) {
        window.QCUI.toast(err.message || 'Gagal memproses foto.', 'error');
      }
    }

    els.inpCamera.addEventListener('change', handleFileChange);
    els.inpGallery.addEventListener('change', handleFileChange);
    els.btnPhotoRemove.addEventListener('click', clearPhoto);
  }

  function clearPhoto() {
    state.photoBase64 = '';
    els.photoImg.removeAttribute('src');
    els.photoBox.classList.add('hidden');
  }

  /* ---------- Validasi, Reset, & Save ---------- */
  function bindFormActions() {
    els.btnReset.addEventListener('click', async function () {
      const ok = await window.QCUI.confirmDialog(
        'Reset Form?',
        'Semua isian pada Form QC Accessories akan dikosongkan.',
        'Ya, Reset'
      );
      if (ok) {
        resetForm();
        window.QCUI.toast('Form telah dikosongkan.', 'info');
      }
    });

    els.form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.isSubmitting) return;

      const validated = validateAndBuildPayload();
      if (!validated.ok) {
        window.QCUI.toast(validated.message, 'error');
        return;
      }

      const session = window.QCAuth.getSession();
      if (!session) {
        window.QCUI.toast('Sesi berakhir. Silakan login kembali.', 'warning');
        if (window.QCApp) window.QCApp.showLoginView();
        return;
      }

      state.isSubmitting = true;
      els.btnSave.disabled = true;
      els.btnSave.textContent = 'Menyimpan...';

      const payload = validated.payload;

      try {
        if (!navigator.onLine) {
          await saveOfflineFallback(payload, session.user.username);
          return;
        }

        const res = await window.QCApi.call('saveAccessories', payload, session.token);

        if (res.ok) {
          window.QCAuth.touchSession();
          window.QCUI.toast(res.duplicate ? 'Data sudah tersimpan sebelumnya.' : 'Data berhasil disimpan!', 'success');
          if (res.lastPreview) {
            renderPreview(res.lastPreview);
            await window.QCDB.setKV('last_preview_' + session.user.username.toLowerCase(), res.lastPreview);
          }
          resetForm();
          // Tampilkan tombol Add to Home Screen setelah Save pertama yang berhasil
          if (window.QCPwa) window.QCPwa.notifyFirstSaveSuccess();
          return;
        }

        // Jika sesi kadaluarsa saat mengirim: simpan ke antrean milik user agar tidak hilang!
        if (res.code === 'UNAUTHORIZED' || res.code === 'SESSION_EXPIRED') {
          if (window.QCSync) {
            await window.QCSync.enqueue(payload, session.user.username);
          }
          window.QCAuth.clearSession();
          window.QCUI.toast('Sesi habis. Data disimpan di antrean dan akan dikirim setelah Anda login lagi.', 'warning', { duration: 5000 });
          if (window.QCApp) window.QCApp.showLoginView();
          return;
        }

        // Error validasi bisnis (misal DB_SOURCE satuan beda) -> jangan masuk antrean, tampilkan pesan
        window.QCUI.toast(res.message || 'Gagal menyimpan data.', 'error', { duration: 5000 });
      } catch (err) {
        // Error jaringan / timeout / gagal upload foto sementara -> simpan ke antrean offline
        await saveOfflineFallback(payload, session.user.username);
      } finally {
        state.isSubmitting = false;
        els.btnSave.disabled = false;
        els.btnSave.textContent = 'Save';
      }
    });
  }

  async function saveOfflineFallback(payload, username) {
    if (window.QCSync) {
      await window.QCSync.enqueue(payload, username);
    }
    window.QCUI.toast('Tersimpan offline. Data akan dikirim otomatis saat koneksi kembali.', 'warning', { duration: 4200 });
    resetForm();
  }

  function validateAndBuildPayload() {
    const tanggalIncoming = els.tglIncoming.value.trim();
    const tanggalCek = els.tglCek.value.trim();
    const namaQc = els.namaQc.value.trim();
    const noSuratJalan = els.noSj.value.trim();
    const noPo = els.noPo.value.trim();
    const item = els.item.value.trim();
    const qtyCekStr = els.qtyCek.value.trim().replace(',', '.');
    const c1Str = els.c1.value.trim().replace(',', '.');
    const c2Str = els.c2.value.trim().replace(',', '.');
    const c3Str = els.c3.value.trim().replace(',', '.');
    const keterangan = els.keterangan.value.trim();
    const breakStr = els.breakMenit.value.trim();

    if (!tanggalIncoming) return { ok: false, message: 'Tanggal Incoming wajib diisi.' };
    if (!tanggalCek) return { ok: false, message: 'Tanggal Cek wajib diisi.' };

    const validQc = (state.ops.namaQc || []).find(function (q) {
      return q.toLowerCase() === namaQc.toLowerCase();
    });
    if (!validQc) return { ok: false, message: 'Nama QC wajib dipilih dari daftar.' };

    if (!noSuratJalan) return { ok: false, message: 'No. Surat Jalan wajib diisi.' };

    const sourceRow = findExactSourceRow(noPo, item);
    if (!sourceRow) return { ok: false, message: 'No. PO dan Item wajib dipilih dari daftar.' };
    if (sourceRow.satuanConflict) {
      return { ok: false, message: 'Satuan untuk PO dan Item ini berbeda di DB_SOURCE. Perbaiki DB_SOURCE dulu.' };
    }

    if (!qtyCekStr || !/^\d+(\.\d{1,2})?$/.test(qtyCekStr)) {
      return { ok: false, message: 'Qty Cek wajib diisi angka (maksimal 2 angka desimal).' };
    }

    const optDecs = [
      { val: c1Str, label: 'C1' },
      { val: c2Str, label: 'C2' },
      { val: c3Str, label: 'C3' }
    ];
    for (let i = 0; i < optDecs.length; i++) {
      if (optDecs[i].val && !/^\d+(\.\d{1,2})?$/.test(optDecs[i].val)) {
        return { ok: false, message: optDecs[i].label + ' harus berupa angka (maksimal 2 angka desimal).' };
      }
    }

    if (breakStr && !/^\d+$/.test(breakStr)) {
      return { ok: false, message: 'Break (menit) harus bilangan bulat.' };
    }

    const mulai = normalizeTime24(els.waktuMulai.value);
    if (!mulai.ok) return { ok: false, message: 'Waktu Mulai tidak valid. Gunakan format 24 jam 00:00–23:59.' };

    const selesai = normalizeTime24(els.waktuSelesai.value);
    if (!selesai.ok) return { ok: false, message: 'Waktu Selesai tidak valid. Gunakan format 24 jam 00:00–23:59.' };

    let durasi = selesai.totalMinutes - mulai.totalMinutes;
    if (durasi < 0) durasi += 1440;
    const breakVal = breakStr ? parseInt(breakStr, 10) : 0;
    if (breakVal > durasi) {
      return { ok: false, message: 'Break (' + breakVal + ' menit) melebihi durasi (' + durasi + ' menit).' };
    }

    els.waktuMulai.value = mulai.formatted;
    els.waktuSelesai.value = selesai.formatted;

    return {
      ok: true,
      payload: {
        idInput: window.QCUI.generateUuid(),
        tanggalIncoming: tanggalIncoming,
        tanggalCek: tanggalCek,
        namaQc: validQc,
        noSuratJalan: noSuratJalan,
        noPo: sourceRow.noPo,
        item: sourceRow.item,
        qtyCek: Number(qtyCekStr),
        c1: c1Str ? Number(c1Str) : '',
        c2: c2Str ? Number(c2Str) : '',
        c3: c3Str ? Number(c3Str) : '',
        keterangan: keterangan,
        breakMenit: breakStr ? parseInt(breakStr, 10) : '',
        waktuMulai: mulai.formatted,
        waktuSelesai: selesai.formatted,
        photoBase64: state.photoBase64 || ''
      }
    };
  }

  function resetForm() {
    els.form.reset();
    setDefaultDates();
    state.selectedPo = '';
    clearItemSelection();
    els.item.disabled = true;
    els.item.placeholder = 'Pilih No. PO dulu...';
    clearPhoto();
  }

  return {
    init: init,
    setMasterData: setMasterData,
    renderPreview: renderPreview,
    resetForm: resetForm
  };
})();