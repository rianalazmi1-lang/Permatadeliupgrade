import {
  getAllRows,
  appendRow,
  updateRowById,
  deleteRowById,
  generateId,
  nowISO,
  writeActivityLog,
} from './_lib/sheets.js';
import { requireAuth, isRecordAllowedForUser, sendError } from './_lib/auth.js';
import {
  sanitizeStr,
  maskNik,
  validateKeluargaInput,
  validateAnggotaInput,
  computeKategoriRisiko,
} from './_lib/validators.js';

const MODULE_ID_FIELD = {
  Data_Keluarga: 'ID_Keluarga',
  Data_Anggota: 'ID_Anggota',
  Data_Ibu_Hamil: 'ID_Pemantauan',
  Data_Ibu_Bersalin_Nifas: 'ID_Pemantauan',
  Data_Bayi_Balita: 'ID_Pemantauan',
  Data_Remaja: 'ID_Pemantauan',
  Data_Produktif: 'ID_Pemantauan',
  Data_Lansia: 'ID_Pemantauan',
  Data_TBC: 'ID_Pemantauan',
  Data_Kunjungan: 'ID_Kunjungan',
  Data_Tindak_Lanjut: 'ID_Tindak_Lanjut',
  Referensi_Pilihan: 'ID_Pilihan',
};

const SASARAN_PREFIX_BY_SHEET = {
  Data_Ibu_Hamil: '1',
  Data_Ibu_Bersalin_Nifas: '2',
  Data_Bayi_Balita: '3',
  Data_Remaja: '4',
  Data_Produktif: '5',
  Data_Lansia: '6',
};

async function syncKeluargaCounts(idKeluarga, actorEmail) {
  if (!idKeluarga) return;
  const [kelRows, angRows] = await Promise.all([
    getAllRows('Data_Keluarga'),
    getAllRows('Data_Anggota'),
  ]);
  const kel = kelRows.find((k) => k.ID_Keluarga === idKeluarga);
  if (!kel) return;

  const members = angRows.filter((a) => a.ID_Anggota && a.ID_Keluarga === idKeluarga);
  const countSasaran = (kode) =>
    members.filter((m) => String(m.Kelompok_Sasaran || '').startsWith(String(kode))).length;

  const updates = {
    Jumlah_Anggota_Total: String(members.length),
    Jumlah_Ibu_Hamil: String(countSasaran('1')),
    Jumlah_Ibu_Bersalin_Nifas: String(countSasaran('2')),
    Jumlah_Bayi_Balita: String(countSasaran('3')),
    Jumlah_Usia_Sekolah_Remaja: String(countSasaran('4')),
    Jumlah_Usia_Produktif: String(countSasaran('5')),
    Jumlah_Lansia: String(countSasaran('6')),
    Updated_By: actorEmail,
    Updated_At: nowISO(),
  };

  const merged = { ...kel, ...updates };
  updates.Kategori_Risiko = computeKategoriRisiko(merged);
  await updateRowById('Data_Keluarga', 'ID_Keluarga', idKeluarga, updates);
}

export default async function handler(req, res) {
  try {
    const user = await requireAuth(req);
    const sheet = sanitizeStr(req.query?.sheet || req.body?.sheet);

    if (!sheet || !MODULE_ID_FIELD[sheet]) {
      return res.status(400).json({ ok: false, error: 'Parameter sheet tidak valid.' });
    }

    const idField = MODULE_ID_FIELD[sheet];

    if (req.method === 'GET') {
      if (sheet === 'Referensi_Pilihan') {
        const rows = await getAllRows('Referensi_Pilihan');
        return res.status(200).json({ ok: true, data: rows });
      }

      const [rows, keluargaRows, anggotaRows] = await Promise.all([
        getAllRows(sheet),
        sheet === 'Data_Keluarga' ? Promise.resolve(null) : getAllRows('Data_Keluarga'),
        sheet === 'Data_Keluarga' || sheet === 'Data_Anggota'
          ? Promise.resolve(null)
          : getAllRows('Data_Anggota'),
      ]);

      if (sheet === 'Data_Keluarga') {
        const singleId = sanitizeStr(req.query?.id);
        const includeRaw = req.query?.includeNik === '1' && Boolean(singleId);
        const allowed = rows
          .filter((r) => isRecordAllowedForUser(r, user))
          .map((r) => {
            const copy = {
              ...r,
              No_KK_Masked: maskNik(r.No_KK),
              NIK_KK_Masked: maskNik(r.NIK_Kepala_Keluarga),
            };
            if (!includeRaw || r.ID_Keluarga !== singleId) {
              delete copy.No_KK;
              delete copy.NIK_Kepala_Keluarga;
            }
            return copy;
          });
        return res.status(200).json({ ok: true, data: allowed, total: allowed.length });
      }

      const allowedKeluargaMap = new Map();
      for (const k of keluargaRows) {
        if (isRecordAllowedForUser(k, user)) {
          allowedKeluargaMap.set(k.ID_Keluarga, k);
        }
      }

      const anggotaMap = new Map();
      if (anggotaRows) {
        for (const a of anggotaRows) {
          anggotaMap.set(a.ID_Anggota, a);
        }
      }

      const singleId = sanitizeStr(req.query?.id);
      const includeRawNik = req.query?.includeNik === '1' && Boolean(singleId);

      const filtered = rows
        .filter((r) => allowedKeluargaMap.has(r.ID_Keluarga))
        .map((r) => {
          const kel = allowedKeluargaMap.get(r.ID_Keluarga);
          const ang = r.ID_Anggota ? anggotaMap.get(r.ID_Anggota) : null;
          const enriched = {
            ...r,
            _Nama_Kepala_Keluarga: kel?.Nama_Kepala_Keluarga || '',
            _Kecamatan: kel?.Kecamatan || '',
            _Puskesmas: kel?.Puskesmas || '',
            _Desa_Kelurahan: kel?.Desa_Kelurahan || '',
            _Posyandu: kel?.Posyandu || '',
            _Nama_Anggota: ang?.Nama_Lengkap || r.Nama_Lengkap || '',
          };
          if (sheet === 'Data_Anggota') {
            enriched.NIK_Masked = maskNik(r.NIK);
            if (!includeRawNik || r.ID_Anggota !== singleId) {
              delete enriched.NIK;
            }
          }
          return enriched;
        });

      // Tampilkan juga anggota keluarga yang masuk kelompok sasaran modul ini meski belum diisi checklist pemantauan
      const sasaranPrefix = SASARAN_PREFIX_BY_SHEET[sheet];
      if (sasaranPrefix && anggotaRows) {
        const monitoredAnggotaIds = new Set(filtered.map((r) => r.ID_Anggota).filter(Boolean));
        for (const ang of anggotaRows) {
          if (!allowedKeluargaMap.has(ang.ID_Keluarga)) continue;
          if (!String(ang.Kelompok_Sasaran || '').startsWith(sasaranPrefix)) continue;
          if (monitoredAnggotaIds.has(ang.ID_Anggota)) continue;

          const kel = allowedKeluargaMap.get(ang.ID_Keluarga);
          filtered.push({
            [idField]: '',
            ID_Keluarga: ang.ID_Keluarga,
            ID_Anggota: ang.ID_Anggota,
            Kunjungan_Ke: 'Belum Dipantau',
            Tanggal_Kunjungan: '-',
            _isVirtualSasaran: true,
            _Nama_Kepala_Keluarga: kel?.Nama_Kepala_Keluarga || '',
            _Kecamatan: kel?.Kecamatan || '',
            _Puskesmas: kel?.Puskesmas || '',
            _Desa_Kelurahan: kel?.Desa_Kelurahan || '',
            _Posyandu: kel?.Posyandu || '',
            _Nama_Anggota: ang.Nama_Lengkap || '',
          });
        }
      }

      return res.status(200).json({ ok: true, data: filtered, total: filtered.length });
    }

    if (sheet === 'Referensi_Pilihan') {
      return res.status(403).json({ ok: false, error: 'Referensi_Pilihan bersifat baca-saja.' });
    }

    if (req.method === 'POST') {
      const payload = { ...(req.body?.data || req.body || {}) };
      delete payload.sheet;

      if (sheet === 'Data_Keluarga') {
        if (!isRecordAllowedForUser(payload, user)) {
          return res.status(403).json({
            ok: false,
            error: 'Anda tidak memiliki hak akses untuk menambahkan keluarga di wilayah tersebut.',
          });
        }
        const existing = await getAllRows('Data_Keluarga');
        const errors = validateKeluargaInput(payload, existing, null);
        if (errors.length > 0) {
          return res.status(400).json({ ok: false, error: errors.join(' ') });
        }

        const now = nowISO();
        const newRecord = {
          ...payload,
          ID_Keluarga: generateId('Data_Keluarga'),
          Provinsi: sanitizeStr(payload.Provinsi) || 'Sumatera Utara',
          Kabupaten_Kota: sanitizeStr(payload.Kabupaten_Kota) || 'Deli Serdang',
          Jumlah_Anggota_Total: sanitizeStr(payload.Jumlah_Anggota_Total) || '0',
          Jumlah_Lansia: sanitizeStr(payload.Jumlah_Lansia) || '0',
          Jumlah_Usia_Produktif: sanitizeStr(payload.Jumlah_Usia_Produktif) || '0',
          Jumlah_Usia_Sekolah_Remaja: sanitizeStr(payload.Jumlah_Usia_Sekolah_Remaja) || '0',
          Jumlah_Bayi_Balita: sanitizeStr(payload.Jumlah_Bayi_Balita) || '0',
          Jumlah_Ibu_Bersalin_Nifas: sanitizeStr(payload.Jumlah_Ibu_Bersalin_Nifas) || '0',
          Jumlah_Ibu_Hamil: sanitizeStr(payload.Jumlah_Ibu_Hamil) || '0',
          Kategori_Risiko: sanitizeStr(payload.Kategori_Risiko) || computeKategoriRisiko(payload),
          Created_By: user.email,
          Created_At: now,
          Updated_By: user.email,
          Updated_At: now,
        };

        await appendRow('Data_Keluarga', newRecord);
        await writeActivityLog(
          user,
          'CREATE',
          'Data_Keluarga',
          newRecord.ID_Keluarga,
          `KK: ${newRecord.Nama_Kepala_Keluarga} (${newRecord.Desa_Kelurahan})`
        );
        return res.status(201).json({ ok: true, data: newRecord });
      }

      // Validasi kewenangan wilayah keluarga untuk modul turunan
      const kelRows = await getAllRows('Data_Keluarga');
      const parentKel = kelRows.find((k) => k.ID_Keluarga === sanitizeStr(payload.ID_Keluarga));
      if (!parentKel) {
        return res.status(400).json({ ok: false, error: 'Data Keluarga tidak ditemukan.' });
      }
      if (!isRecordAllowedForUser(parentKel, user)) {
        return res.status(403).json({
          ok: false,
          error: 'Anda tidak memiliki hak akses untuk mengisi data pada keluarga di luar wilayah tugas Anda.',
        });
      }

      if (sheet === 'Data_Anggota') {
        const existingAnggota = await getAllRows('Data_Anggota');
        const errors = validateAnggotaInput(payload, existingAnggota, null);
        if (errors.length > 0) {
          return res.status(400).json({ ok: false, error: errors.join(' ') });
        }
        const sameFamilyCount = existingAnggota.filter(
          (a) => a.ID_Keluarga === parentKel.ID_Keluarga
        ).length;
        payload.No_Urut = sanitizeStr(payload.No_Urut) || String(sameFamilyCount + 1);
      }

      const now = nowISO();
      const newRecord = {
        ...payload,
        [idField]: generateId(sheet),
        ID_Wilayah: sanitizeStr(payload.ID_Wilayah) || parentKel.ID_Wilayah || '',
        Created_By: user.email,
        Created_At: now,
        Updated_By: user.email,
        Updated_At: now,
      };

      await appendRow(sheet, newRecord);

      if (sheet === 'Data_Anggota') {
        await syncKeluargaCounts(parentKel.ID_Keluarga, user.email);
      }

      await writeActivityLog(
        user,
        'CREATE',
        sheet,
        newRecord[idField],
        `ID_Keluarga: ${parentKel.ID_Keluarga}`
      );
      return res.status(201).json({ ok: true, data: newRecord });
    }

    if (req.method === 'PUT') {
      const payload = { ...(req.body?.data || req.body || {}) };
      delete payload.sheet;
      const idVal = sanitizeStr(payload[idField]);
      if (!idVal) {
        return res.status(400).json({ ok: false, error: `${idField} wajib disertakan.` });
      }

      const rows = await getAllRows(sheet);
      const existing = rows.find((r) => r[idField] === idVal);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Data tidak ditemukan.' });
      }

      if (sheet === 'Data_Keluarga') {
        if (!isRecordAllowedForUser(existing, user) || !isRecordAllowedForUser(payload, user)) {
          return res.status(403).json({ ok: false, error: 'Akses wilayah ditolak.' });
        }
        const errors = validateKeluargaInput(payload, rows, idVal);
        if (errors.length > 0) {
          return res.status(400).json({ ok: false, error: errors.join(' ') });
        }
        payload.Kategori_Risiko = sanitizeStr(payload.Kategori_Risiko) || computeKategoriRisiko({ ...existing, ...payload });
      } else {
        const kelRows = await getAllRows('Data_Keluarga');
        const parentKel = kelRows.find((k) => k.ID_Keluarga === existing.ID_Keluarga);
        if (!parentKel || !isRecordAllowedForUser(parentKel, user)) {
          return res.status(403).json({ ok: false, error: 'Akses wilayah ditolak.' });
        }
        if (sheet === 'Data_Anggota') {
          const errors = validateAnggotaInput({ ...existing, ...payload }, rows, idVal);
          if (errors.length > 0) {
            return res.status(400).json({ ok: false, error: errors.join(' ') });
          }
        }
      }

      const updates = {
        ...payload,
        Updated_By: user.email,
        Updated_At: nowISO(),
      };
      const updated = await updateRowById(sheet, idField, idVal, updates);

      if (sheet === 'Data_Anggota') {
        await syncKeluargaCounts(existing.ID_Keluarga, user.email);
      }

      await writeActivityLog(user, 'UPDATE', sheet, idVal, `Pembaruan data ${sheet}`);
      return res.status(200).json({ ok: true, data: updated });
    }

    if (req.method === 'DELETE') {
      const idVal = sanitizeStr(req.query?.id || req.body?.[idField]);
      if (!idVal) {
        return res.status(400).json({ ok: false, error: `${idField} wajib disertakan.` });
      }

      const rows = await getAllRows(sheet);
      const existing = rows.find((r) => r[idField] === idVal);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Data tidak ditemukan.' });
      }

      if (sheet === 'Data_Keluarga') {
        if (!isRecordAllowedForUser(existing, user)) {
          return res.status(403).json({ ok: false, error: 'Akses wilayah ditolak.' });
        }
      } else {
        const kelRows = await getAllRows('Data_Keluarga');
        const parentKel = kelRows.find((k) => k.ID_Keluarga === existing.ID_Keluarga);
        if (!parentKel || !isRecordAllowedForUser(parentKel, user)) {
          return res.status(403).json({ ok: false, error: 'Akses wilayah ditolak.' });
        }
      }

      await deleteRowById(sheet, idField, idVal);

      if (sheet === 'Data_Anggota') {
        await syncKeluargaCounts(existing.ID_Keluarga, user.email);
      }

      await writeActivityLog(user, 'DELETE', sheet, idVal, `Hapus data ${sheet}`);
      return res.status(200).json({ ok: true, message: 'Data berhasil dihapus.' });
    }

    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  } catch (err) {
    return sendError(res, err);
  }
}
