import { getAllRowsBatch } from './_lib/sheets.js';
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
    const kecamatan = sanitizeStr(req.query?.kecamatan).toLowerCase();
    const puskesmas = sanitizeStr(req.query?.puskesmas).toLowerCase();
    const desa = sanitizeStr(req.query?.desa).toLowerCase();
    const posyandu = sanitizeStr(req.query?.posyandu).toLowerCase();
    const startDate = sanitizeStr(req.query?.startDate);
    const endDate = sanitizeStr(req.query?.endDate);

    const batch = await getAllRowsBatch([
      'Data_Keluarga',
      'Data_Anggota',
      'Data_Ibu_Hamil',
      'Data_Ibu_Bersalin_Nifas',
      'Data_Bayi_Balita',
      'Data_Remaja',
      'Data_Produktif',
      'Data_Lansia',
      'Data_TBC',
      'Data_Kunjungan',
      'Data_Tindak_Lanjut',
    ]);
    const keluargaAll = batch.Data_Keluarga;
    const anggotaAll = batch.Data_Anggota;
    const bumilAll = batch.Data_Ibu_Hamil;
    const bufasAll = batch.Data_Ibu_Bersalin_Nifas;
    const balitaAll = batch.Data_Bayi_Balita;
    const remajaAll = batch.Data_Remaja;
    const produktifAll = batch.Data_Produktif;
    const lansiaAll = batch.Data_Lansia;
    const tbcAll = batch.Data_TBC;
    const kunjunganAll = batch.Data_Kunjungan;
    const tindakLanjutAll = batch.Data_Tindak_Lanjut;

    const filteredKeluarga = keluargaAll.filter((k) => {
      if (!isRecordAllowedForUser(k, user)) return false;
      if (kecamatan && sanitizeStr(k.Kecamatan).toLowerCase() !== kecamatan) return false;
      if (puskesmas && sanitizeStr(k.Puskesmas).toLowerCase() !== puskesmas) return false;
      if (desa && sanitizeStr(k.Desa_Kelurahan).toLowerCase() !== desa) return false;
      if (posyandu && sanitizeStr(k.Posyandu).toLowerCase() !== posyandu) return false;
      return true;
    });

    const allowedKelIds = new Set(filteredKeluarga.map((k) => k.ID_Keluarga));

    const keluargaInPeriod = filteredKeluarga.filter((k) =>
      inDateRange(k.Tanggal_Pengumpulan_Data || k.Created_At, startDate, endDate)
    );

    const filterChild = (rows, dateField = 'Tanggal_Kunjungan') =>
      rows.filter(
        (r) =>
          allowedKelIds.has(r.ID_Keluarga) &&
          inDateRange(r[dateField] || r.Created_At, startDate, endDate)
      );

    const anggota = filterChild(anggotaAll, 'Created_At');
    const bumil = filterChild(bumilAll);
    const bufas = filterChild(bufasAll);
    const balita = filterChild(balitaAll);
    const remaja = filterChild(remajaAll);
    const produktif = filterChild(produktifAll);
    const lansia = filterChild(lansiaAll);
    const tbc = filterChild(tbcAll);
    const kunjungan = filterChild(kunjunganAll);
    const tindakLanjut = filterChild(tindakLanjutAll, 'Tanggal_Tindak_Lanjut');

    // Hitung sasaran unik dari Data_Anggota jika form pemantauan belum diisi, atau tampilkan keduanya
    const risiko = { Hijau: 0, Kuning: 0, Merah: 0 };
    const byPuskesmas = {};
    for (const k of keluargaInPeriod) {
      const r = k.Kategori_Risiko || 'Hijau';
      if (risiko[r] !== undefined) risiko[r]++;
      const pkm = k.Puskesmas || 'Tidak Terisi';
      if (!byPuskesmas[pkm]) {
        byPuskesmas[pkm] = { puskesmas: pkm, keluarga: 0, hijau: 0, kuning: 0, merah: 0 };
      }
      byPuskesmas[pkm].keluarga++;
      if (r === 'Hijau') byPuskesmas[pkm].hijau++;
      if (r === 'Kuning') byPuskesmas[pkm].kuning++;
      if (r === 'Merah') byPuskesmas[pkm].merah++;
    }

    return res.status(200).json({
      ok: true,
      totals: {
        keluarga: keluargaInPeriod.length,
        anggota: anggota.length,
        ibuHamil: bumil.length,
        ibuBersalinNifas: bufas.length,
        bayiBalita: balita.length,
        remaja: remaja.length,
        usiaProduktif: produktif.length,
        lansia: lansia.length,
        tbc: tbc.length,
        kunjungan: kunjungan.length,
        tindakLanjut: tindakLanjut.length,
      },
      risiko,
      byPuskesmas: Object.values(byPuskesmas),
    });
  } catch (err) {
    return sendError(res, err);
  }
}
