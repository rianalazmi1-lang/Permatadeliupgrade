import { getAllRows } from './_lib/sheets.js';
import { requireAuth, isRecordAllowedForUser, sendError } from './_lib/auth.js';
import { sanitizeStr } from './_lib/validators.js';

function inDateRange(dateStr, startDate, endDate) {
  if (!startDate && !endDate) return true;
  const raw = sanitizeStr(dateStr).slice(0, 10);
  if (!raw) return false;
  if (startDate && raw < startDate) return false;
  if (endDate && raw > endDate) return false;
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  }

  try {
    const user = await requireAuth(req);
    const groupBy = sanitizeStr(req.query?.groupBy) || 'puskesmas'; // puskesmas | desa | posyandu
    const kecamatan = sanitizeStr(req.query?.kecamatan).toLowerCase();
    const puskesmas = sanitizeStr(req.query?.puskesmas).toLowerCase();
    const desa = sanitizeStr(req.query?.desa).toLowerCase();
    const posyandu = sanitizeStr(req.query?.posyandu).toLowerCase();
    const startDate = sanitizeStr(req.query?.startDate);
    const endDate = sanitizeStr(req.query?.endDate);

    const [
      keluargaAll,
      anggotaAll,
      bumilAll,
      bufasAll,
      balitaAll,
      remajaAll,
      produktifAll,
      lansiaAll,
      tbcAll,
      kunjunganAll,
      tindakLanjutAll,
    ] = await Promise.all([
      getAllRows('Data_Keluarga'),
      getAllRows('Data_Anggota'),
      getAllRows('Data_Ibu_Hamil'),
      getAllRows('Data_Ibu_Bersalin_Nifas'),
      getAllRows('Data_Bayi_Balita'),
      getAllRows('Data_Remaja'),
      getAllRows('Data_Produktif'),
      getAllRows('Data_Lansia'),
      getAllRows('Data_TBC'),
      getAllRows('Data_Kunjungan'),
      getAllRows('Data_Tindak_Lanjut'),
    ]);

    const filteredKel = keluargaAll.filter((k) => {
      if (!isRecordAllowedForUser(k, user)) return false;
      if (kecamatan && sanitizeStr(k.Kecamatan).toLowerCase() !== kecamatan) return false;
      if (puskesmas && sanitizeStr(k.Puskesmas).toLowerCase() !== puskesmas) return false;
      if (desa && sanitizeStr(k.Desa_Kelurahan).toLowerCase() !== desa) return false;
      if (posyandu && sanitizeStr(k.Posyandu).toLowerCase() !== posyandu) return false;
      return inDateRange(k.Tanggal_Pengumpulan_Data || k.Created_At, startDate, endDate);
    });

    const kelMap = new Map();
    for (const k of filteredKel) {
      kelMap.set(k.ID_Keluarga, k);
    }

    const getGroupKey = (k) => {
      if (groupBy === 'posyandu') {
        return `${k.Puskesmas || '-'} | ${k.Desa_Kelurahan || '-'} | ${k.Posyandu || 'Belum Diisi'}`;
      }
      if (groupBy === 'desa') {
        return `${k.Puskesmas || '-'} | ${k.Desa_Kelurahan || '-'}`;
      }
      return k.Puskesmas || '-';
    };

    const buckets = new Map();
    const ensureBucket = (k) => {
      const key = getGroupKey(k);
      if (!buckets.has(key)) {
        buckets.set(key, {
          Wilayah: key,
          Kecamatan: k.Kecamatan || '-',
          Puskesmas: k.Puskesmas || '-',
          Desa_Kelurahan: groupBy === 'puskesmas' ? 'Semua' : k.Desa_Kelurahan || '-',
          Posyandu: groupBy === 'posyandu' ? k.Posyandu || '-' : 'Semua',
          Jumlah_Keluarga: 0,
          Jumlah_Anggota: 0,
          Ibu_Hamil: 0,
          Ibu_Bersalin_Nifas: 0,
          Bayi_Balita: 0,
          Remaja: 0,
          Usia_Produktif: 0,
          Lansia: 0,
          Data_TBC: 0,
          Kunjungan: 0,
          Tindak_Lanjut: 0,
          Risiko_Hijau: 0,
          Risiko_Kuning: 0,
          Risiko_Merah: 0,
        });
      }
      return buckets.get(key);
    };

    for (const k of filteredKel) {
      const b = ensureBucket(k);
      b.Jumlah_Keluarga++;
      if (k.Kategori_Risiko === 'Merah') b.Risiko_Merah++;
      else if (k.Kategori_Risiko === 'Kuning') b.Risiko_Kuning++;
      else b.Risiko_Hijau++;
    }

    const countInto = (rows, field, dateField = 'Tanggal_Kunjungan') => {
      for (const r of rows) {
        const kel = kelMap.get(r.ID_Keluarga);
        if (!kel) continue;
        if (!inDateRange(r[dateField] || r.Created_At, startDate, endDate)) continue;
        ensureBucket(kel)[field]++;
      }
    };

    countInto(anggotaAll, 'Jumlah_Anggota', 'Created_At');
    countInto(bumilAll, 'Ibu_Hamil');
    countInto(bufasAll, 'Ibu_Bersalin_Nifas');
    countInto(balitaAll, 'Bayi_Balita');
    countInto(remajaAll, 'Remaja');
    countInto(produktifAll, 'Usia_Produktif');
    countInto(lansiaAll, 'Lansia');
    countInto(tbcAll, 'Data_TBC');
    countInto(kunjunganAll, 'Kunjungan');
    countInto(tindakLanjutAll, 'Tindak_Lanjut', 'Tanggal_Tindak_Lanjut');

    return res.status(200).json({
      ok: true,
      groupBy,
      data: Array.from(buckets.values()),
    });
  } catch (err) {
    return sendError(res, err);
  }
}
