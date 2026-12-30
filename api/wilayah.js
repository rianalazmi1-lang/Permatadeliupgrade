import {
  getAllRows,
  appendRow,
  appendRowsBulk,
  updateRowById,
  deleteRowById,
  generateId,
  writeActivityLog,
} from './_lib/sheets.js';
import { requireAuth, isRecordAllowedForUser, sendError } from './_lib/auth.js';
import { sanitizeStr } from './_lib/validators.js';
import { VERIFIED_SEED_WILAYAH } from './_lib/schema.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const user = await requireAuth(req);
      const all = await getAllRows('Referensi_Wilayah');
      const filtered = all.filter((w) => isRecordAllowedForUser(w, user));

      return res.status(200).json({
        ok: true,
        data: filtered,
        total: filtered.length,
      });
    }

    // Semua mutasi Master Wilayah hanya untuk ADMIN_DINKES
    const user = await requireAuth(req, ['ADMIN_DINKES']);

    if (req.method === 'POST') {
      const body = req.body || {};

      // Import massal dari Excel
      if (body.action === 'import') {
        const rows = Array.isArray(body.rows) ? body.rows : [];
        if (rows.length === 0) {
          return res.status(400).json({ ok: false, error: 'Data impor wilayah kosong.' });
        }

        const existing = await getAllRows('Referensi_Wilayah');
        const existingKeys = new Set(
          existing.map(
            (r) =>
              `${sanitizeStr(r.Kecamatan).toLowerCase()}|${sanitizeStr(r.Puskesmas).toLowerCase()}|${sanitizeStr(r.Desa_Kelurahan).toLowerCase()}|${sanitizeStr(r.Posyandu).toLowerCase()}`
          )
        );

        const toInsert = [];
        let skipped = 0;

        for (const item of rows) {
          const kec = sanitizeStr(item.Kecamatan || item.kecamatan);
          const pkm = sanitizeStr(item.Puskesmas || item.puskesmas);
          const desa = sanitizeStr(item.Desa_Kelurahan || item.desa || item['Desa/Kelurahan']);
          const posPrima = sanitizeStr(item.Posyandu_Prima || item.posyandu_prima || '');
          const posyandu = sanitizeStr(item.Posyandu || item.posyandu || '');
          const kab = sanitizeStr(item.Kabupaten || item.kabupaten || 'Deli Serdang');

          if (!kec || !pkm || !desa) {
            skipped++;
            continue;
          }

          const key = `${kec.toLowerCase()}|${pkm.toLowerCase()}|${desa.toLowerCase()}|${posyandu.toLowerCase()}`;
          if (existingKeys.has(key)) {
            skipped++;
            continue;
          }
          existingKeys.add(key);

          toInsert.push({
            ID_Wilayah: generateId('Referensi_Wilayah'),
            Kabupaten: kab,
            Kecamatan: kec,
            Puskesmas: pkm,
            Desa_Kelurahan: desa,
            Posyandu_Prima: posPrima,
            Posyandu: posyandu,
            Status_Aktif: 'Aktif',
          });
        }

        if (toInsert.length > 0) {
          await appendRowsBulk('Referensi_Wilayah', toInsert);
        }

        await writeActivityLog(
          user,
          'IMPORT',
          'Referensi_Wilayah',
          'BULK',
          `Impor ${toInsert.length} wilayah (dilewati/duplikat: ${skipped})`
        );

        return res.status(200).json({
          ok: true,
          inserted: toInsert.length,
          skipped,
          message: `Berhasil mengimpor ${toInsert.length} data wilayah (${skipped} dilewati/duplikat).`,
        });
      }

      // Seed data terverifikasi dari SK UPT Puskesmas Dalu Sepuluh
      if (body.action === 'seed_dalu_sepuluh') {
        const existing = await getAllRows('Referensi_Wilayah');
        const existingKeys = new Set(
          existing.map(
            (r) =>
              `${sanitizeStr(r.Puskesmas).toLowerCase()}|${sanitizeStr(r.Desa_Kelurahan).toLowerCase()}`
          )
        );
        const toInsert = [];
        for (const r of VERIFIED_SEED_WILAYAH) {
          const key = `${r[3].toLowerCase()}|${r[4].toLowerCase()}`;
          if (!existingKeys.has(key)) {
            toInsert.push({
              ID_Wilayah: generateId('Referensi_Wilayah'),
              Kabupaten: r[1],
              Kecamatan: r[2],
              Puskesmas: r[3],
              Desa_Kelurahan: r[4],
              Posyandu_Prima: r[5],
              Posyandu: r[6],
              Status_Aktif: r[7],
            });
          }
        }
        if (toInsert.length > 0) {
          await appendRowsBulk('Referensi_Wilayah', toInsert);
        }
        await writeActivityLog(
          user,
          'SEED',
          'Referensi_Wilayah',
          'DALU_SEPULUH',
          `Memuat ${toInsert.length} desa terverifikasi SK UPT Puskesmas Dalu Sepuluh`
        );
        return res.status(200).json({
          ok: true,
          inserted: toInsert.length,
          message: `Berhasil memuat ${toInsert.length} data wilayah resmi Kab. Deli Serdang (22 Kecamatan, 34 Puskesmas, dan 10 Desa SK Dalu Sepuluh).`,
        });
      }

      // Tambah satu data wilayah
      const kab = sanitizeStr(body.Kabupaten) || 'Deli Serdang';
      const kec = sanitizeStr(body.Kecamatan);
      const pkm = sanitizeStr(body.Puskesmas);
      const desa = sanitizeStr(body.Desa_Kelurahan);
      const posPrima = sanitizeStr(body.Posyandu_Prima);
      const posyandu = sanitizeStr(body.Posyandu);

      if (!kec || !pkm || !desa) {
        return res.status(400).json({
          ok: false,
          error: 'Kecamatan, Puskesmas, dan Desa/Kelurahan wajib diisi.',
        });
      }

      const existing = await getAllRows('Referensi_Wilayah');
      const dup = existing.find(
        (r) =>
          sanitizeStr(r.Kecamatan).toLowerCase() === kec.toLowerCase() &&
          sanitizeStr(r.Puskesmas).toLowerCase() === pkm.toLowerCase() &&
          sanitizeStr(r.Desa_Kelurahan).toLowerCase() === desa.toLowerCase() &&
          sanitizeStr(r.Posyandu).toLowerCase() === posyandu.toLowerCase()
      );
      if (dup) {
        return res.status(409).json({
          ok: false,
          error: `Wilayah tersebut sudah terdaftar (${dup.ID_Wilayah}).`,
        });
      }

      const record = {
        ID_Wilayah: generateId('Referensi_Wilayah'),
        Kabupaten: kab,
        Kecamatan: kec,
        Puskesmas: pkm,
        Desa_Kelurahan: desa,
        Posyandu_Prima: posPrima,
        Posyandu: posyandu,
        Status_Aktif: sanitizeStr(body.Status_Aktif) || 'Aktif',
      };

      await appendRow('Referensi_Wilayah', record);
      await writeActivityLog(user, 'CREATE', 'Referensi_Wilayah', record.ID_Wilayah, `${kec} - ${pkm} - ${desa}`);
      return res.status(201).json({ ok: true, data: record });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = sanitizeStr(body.ID_Wilayah);
      if (!id) return res.status(400).json({ ok: false, error: 'ID_Wilayah wajib disertakan.' });

      const updated = await updateRowById('Referensi_Wilayah', 'ID_Wilayah', id, {
        Kabupaten: sanitizeStr(body.Kabupaten) || 'Deli Serdang',
        Kecamatan: sanitizeStr(body.Kecamatan),
        Puskesmas: sanitizeStr(body.Puskesmas),
        Desa_Kelurahan: sanitizeStr(body.Desa_Kelurahan),
        Posyandu_Prima: sanitizeStr(body.Posyandu_Prima),
        Posyandu: sanitizeStr(body.Posyandu),
        Status_Aktif: sanitizeStr(body.Status_Aktif) || 'Aktif',
      });

      await writeActivityLog(user, 'UPDATE', 'Referensi_Wilayah', id, `${updated.Puskesmas} - ${updated.Desa_Kelurahan}`);
      return res.status(200).json({ ok: true, data: updated });
    }

    if (req.method === 'DELETE') {
      const id = sanitizeStr(req.query?.id || req.body?.ID_Wilayah);
      if (!id) return res.status(400).json({ ok: false, error: 'ID_Wilayah wajib disertakan.' });

      await deleteRowById('Referensi_Wilayah', 'ID_Wilayah', id);
      await writeActivityLog(user, 'DELETE', 'Referensi_Wilayah', id, 'Menghapus data wilayah');
      return res.status(200).json({ ok: true, message: 'Data wilayah berhasil dihapus.' });
    }

    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  } catch (err) {
    return sendError(res, err);
  }
}
