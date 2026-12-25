/**
 * Pemrosesan foto di perangkat: perbaikan orientasi, resize maks 1600px,
 * kompresi JPEG kualitas 0.8 dengan target di bawah 500 KB.
 */
window.QCPhoto = (function () {
  const MAX_SIDE = 1600;
  const TARGET_BYTES = 500 * 1024; // 500 KB

  async function processFile(file) {
    if (!file) throw new Error('File foto tidak ditemukan.');

    let source;
    let width;
    let height;
    let closeBitmap = false;

    // Gunakan createImageBitmap dengan imageOrientation: 'from-image' agar EXIF rotasi otomatis benar (Android & iOS Safari)
    if (typeof window.createImageBitmap === 'function') {
      try {
        source = await window.createImageBitmap(file, { imageOrientation: 'from-image' });
        width = source.width;
        height = source.height;
        closeBitmap = true;
      } catch (e) {
        source = await loadViaImageElement(file);
        width = source.naturalWidth || source.width;
        height = source.naturalHeight || source.height;
      }
    } else {
      source = await loadViaImageElement(file);
      width = source.naturalWidth || source.width;
      height = source.naturalHeight || source.height;
    }

    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(source, 0, 0, targetW, targetH);

      // Mulai dari kualitas 0.8; turunkan bertahap bila masih > 500 KB
      const qualities = [0.8, 0.72, 0.64, 0.56];
      let dataUrl = '';
      let byteSize = 0;

      for (let i = 0; i < qualities.length; i++) {
        dataUrl = canvas.toDataURL('image/jpeg', qualities[i]);
        byteSize = estimateBase64Bytes(dataUrl);
        if (byteSize <= TARGET_BYTES) break;
      }

      return {
        base64: dataUrl,
        sizeKb: Math.round(byteSize / 1024),
        width: targetW,
        height: targetH
      };
    } finally {
      if (closeBitmap && source && typeof source.close === 'function') {
        source.close();
      }
    }
  }

  function loadViaImageElement(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Format foto tidak didukung di browser ini. Coba ambil ulang atau pilih foto JPEG/PNG.'));
      };
      img.src = url;
    });
  }

  function estimateBase64Bytes(dataUrl) {
    const base64 = dataUrl.split(',')[1] || '';
    return Math.floor((base64.length * 3) / 4);
  }

  return {
    processFile: processFile
  };
})();