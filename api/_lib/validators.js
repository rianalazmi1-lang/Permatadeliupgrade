/**
 * Validasi kualitas data, pencegahan duplikasi, dan proteksi data pribadi (NIK masking)
 */

export function sanitizeStr(val) {
  if (val === undefined || val === null) return '';
  return String(val).trim();
}

export function maskNik(nik) {
  const s = sanitizeStr(nik);
  if (!s) return '-';
  if (s.length <= 6) return '*'.repeat(s.length);
  return `${s.slice(0, 4)}${'*'.repeat(Math.max(4, s.length - 8))}${s.slice(-4)}`;
}

export function validateNikFormat(nik) {
  const s = sanitizeStr(nik);
  if (!s) return { valid: true, value: '' }; // Boleh kosong untuk bayi baru lahir yang belum punya NIK
  if (!/^\d{16}$/.test(s)) {
    return { valid: false, message: 'NIK harus terdiri dari tepat 16 digit angka.' };
  }
  return { valid: true, value: s };
}

export function validateKeluargaInput(payload, existingRows = [], editingId = null) {
  const errors = [];
  const tgl = sanitizeStr(payload.Tanggal_Pengumpulan_Data);
  const namaKK = sanitizeStr(payload.Nama_Kepala_Keluarga);
  const noKK = sanitizeStr(payload.No_KK);
  const nikKK = sanitizeStr(payload.NIK_Kepala_Keluarga);
  const alamat = sanitizeStr(payload.Alamat);
  const kec = sanitizeStr(payload.Kecamatan);
  const pkm = sanitizeStr(payload.Puskesmas);
  const desa = sanitizeStr(payload.Desa_Kelurahan);

  if (!tgl) errors.push('Tanggal pengumpulan data wajib diisi.');
  if (!namaKK) errors.push('Nama Kepala Keluarga wajib diisi.');
  if (noKK && !/^\d{16}$/.test(noKK)) errors.push('No. KK harus terdiri dari tepat 16 digit angka.');
  if (nikKK && !/^\d{16}$/.test(nikKK)) errors.push('NIK Kepala Keluarga harus terdiri dari tepat 16 digit angka.');
  if (!alamat) errors.push('Alamat wajib diisi.');
  if (!kec) errors.push('Kecamatan wajib dipilih.');
  if (!pkm) errors.push('Puskesmas wajib dipilih.');
  if (!desa) errors.push('Desa / Kelurahan wajib dipilih.');

  // Pencegahan data keluarga ganda berdasarkan No. KK
  if (noKK) {
    const dupKK = existingRows.find(
      (r) => r.ID_Keluarga !== editingId && sanitizeStr(r.No_KK) === noKK
    );
    if (dupKK) {
      errors.push(
        `No. KK sudah terdaftar pada keluarga "${dupKK.Nama_Kepala_Keluarga}" (${dupKK.ID_Keluarga}).`
      );
    }
  }

  // Pencegahan data keluarga ganda berdasarkan NIK Kepala Keluarga
  if (nikKK) {
    const dupNikKK = existingRows.find(
      (r) => r.ID_Keluarga !== editingId && sanitizeStr(r.NIK_Kepala_Keluarga) === nikKK
    );
    if (dupNikKK) {
      errors.push(
        `NIK Kepala Keluarga sudah terdaftar pada keluarga "${dupNikKK.Nama_Kepala_Keluarga}" (${dupNikKK.ID_Keluarga}).`
      );
    }
  }

  // Pencegahan data keluarga ganda (Nama Kepala Keluarga + Desa + Alamat yang sama)
  if (namaKK && desa && alamat) {
    const dup = existingRows.find(
      (r) =>
        r.ID_Keluarga !== editingId &&
        sanitizeStr(r.Nama_Kepala_Keluarga).toLowerCase() === namaKK.toLowerCase() &&
        sanitizeStr(r.Desa_Kelurahan).toLowerCase() === desa.toLowerCase() &&
        sanitizeStr(r.Alamat).toLowerCase() === alamat.toLowerCase()
    );
    if (dup) {
      errors.push(
        `Data keluarga ganda terdeteksi: "${namaKK}" di ${desa} (${alamat}) sudah terdaftar dengan ID ${dup.ID_Keluarga}.`
      );
    }
  }

  return errors;
}

export function validateAnggotaInput(payload, existingRows = [], editingId = null) {
  const errors = [];
  const idKeluarga = sanitizeStr(payload.ID_Keluarga);
  const nama = sanitizeStr(payload.Nama_Lengkap);
  const nikCheck = validateNikFormat(payload.NIK);
  const tglLahir = sanitizeStr(payload.Tanggal_Lahir);
  const jk = sanitizeStr(payload.Jenis_Kelamin);

  if (!idKeluarga) errors.push('ID Keluarga wajib dipilih.');
  if (!nama) errors.push('Nama Lengkap anggota keluarga wajib diisi.');
  if (!nikCheck.valid) errors.push(nikCheck.message);
  if (!tglLahir) errors.push('Tanggal Lahir wajib diisi.');
  if (!jk) errors.push('Jenis Kelamin wajib dipilih.');

  // Pencegahan anggota keluarga ganda berdasarkan NIK
  if (nikCheck.valid && nikCheck.value) {
    const dupNik = existingRows.find(
      (r) => r.ID_Anggota !== editingId && sanitizeStr(r.NIK) === nikCheck.value
    );
    if (dupNik) {
      errors.push(
        `NIK sudah terdaftar pada anggota "${dupNik.Nama_Lengkap}" (ID: ${dupNik.ID_Anggota}).`
      );
    }
  }

  // Pencegahan anggota ganda dalam 1 keluarga (Nama + Tanggal Lahir sama)
  if (idKeluarga && nama && tglLahir) {
    const dupName = existingRows.find(
      (r) =>
        r.ID_Anggota !== editingId &&
        sanitizeStr(r.ID_Keluarga) === idKeluarga &&
        sanitizeStr(r.Nama_Lengkap).toLowerCase() === nama.toLowerCase() &&
        sanitizeStr(r.Tanggal_Lahir) === tglLahir
    );
    if (dupName) {
      errors.push(
        `Anggota keluarga "${nama}" (${tglLahir}) sudah terdaftar dalam keluarga ini (${dupName.ID_Anggota}).`
      );
    }
  }

  return errors;
}

/**
 * Menghitung kategori risiko keluarga sesuai SK INOVASI PERMATA DELI (BAB II):
 * - Merah: ditemukan kasus aktif (TBC, Hipertensi/DM tidak terkontrol, atau anggota dipasung)
 * - Kuning: terdapat sasaran rentan (Ibu Hamil, Lansia, Balita)
 * - Hijau: tidak ditemukan masalah kesehatan primer
 */
export function computeKategoriRisiko(keluarga) {
  if (
    keluarga.Terdiagnosis_TBC === 'Ya' ||
    keluarga.Terdiagnosis_Hipertensi === 'Ya' ||
    keluarga.Terdiagnosis_DM === 'Ya' ||
    keluarga.Anggota_Dipasung === 'Ya'
  ) {
    return 'Merah';
  }
  const hasRentan =
    Number(keluarga.Jumlah_Ibu_Hamil || 0) > 0 ||
    Number(keluarga.Jumlah_Ibu_Bersalin_Nifas || 0) > 0 ||
    Number(keluarga.Jumlah_Bayi_Balita || 0) > 0 ||
    Number(keluarga.Jumlah_Lansia || 0) > 0;
  if (hasRentan) return 'Kuning';
  return 'Hijau';
}
