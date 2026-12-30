import {
  getAllRows,
  appendRow,
  updateRowById,
  ensureSpreadsheetStructure,
  nowISO,
  writeActivityLog,
} from './_lib/sheets.js';
import { requireAuth, isRecordAllowedForUser, sendError } from './_lib/auth.js';
import { sanitizeStr } from './_lib/validators.js';
import { SHEETS } from './_lib/schema.js';

export default async function handler(req, res) {
  try {
    const action = sanitizeStr(req.query?.action || req.body?.action);

    if (req.method === 'GET') {
      if (action === 'logs') {
        const user = await requireAuth(req, ['ADMIN_DINKES', 'ADMIN_PUSKESMAS']);
        const logs = await getAllRows('Log_Aktivitas');
        const sorted = logs.slice().reverse().slice(0, 200);
        const filtered =
          user.role === 'ADMIN_DINKES'
            ? sorted
            : sorted.filter((l) => l.Email_Pengguna === user.email || l.Role === 'KADER_POSYANDU');
        return res.status(200).json({ ok: true, data: filtered });
      }

      if (action === 'backup') {
        const user = await requireAuth(req, ['ADMIN_DINKES']);
        const sheetNames = Object.keys(SHEETS);
        const entries = await Promise.all(
          sheetNames.map(async (name) => [name, await getAllRows(name)])
        );
        const backup = Object.fromEntries(entries);
        await writeActivityLog(user, 'BACKUP', 'Sistem', 'ALL', 'Mengunduh backup seluruh sheet');
        return res.status(200).json({
          ok: true,
          exportedAt: nowISO(),
          sheets: backup,
        });
      }

      // Default GET: Pengaturan
      await requireAuth(req);
      const settings = await getAllRows('Pengaturan');
      return res.status(200).json({ ok: true, data: settings });
    }

    if (req.method === 'POST') {
      const user = await requireAuth(req, ['ADMIN_DINKES']);

      if (action === 'init_sheets') {
        const report = await ensureSpreadsheetStructure();
        await writeActivityLog(user, 'INIT', 'Sistem', 'SPREADSHEET', 'Inisialisasi 16 sheet & header');
        return res.status(200).json({ ok: true, report });
      }

      if (action === 'save_setting') {
        const kunci = sanitizeStr(req.body?.Kunci);
        const nilai = sanitizeStr(req.body?.Nilai);
        const ket = sanitizeStr(req.body?.Keterangan);
        if (!kunci) return res.status(400).json({ ok: false, error: 'Kunci pengaturan wajib diisi.' });

        const rows = await getAllRows('Pengaturan');
        const exists = rows.find((r) => r.Kunci === kunci);
        if (exists) {
          const updated = await updateRowById('Pengaturan', 'Kunci', kunci, {
            Nilai: nilai,
            Keterangan: ket || exists.Keterangan,
            Updated_At: nowISO(),
            Updated_By: user.email,
          });
          return res.status(200).json({ ok: true, data: updated });
        } else {
          const created = {
            Kunci: kunci,
            Nilai: nilai,
            Keterangan: ket,
            Updated_At: nowISO(),
            Updated_By: user.email,
          };
          await appendRow('Pengaturan', created);
          return res.status(201).json({ ok: true, data: created });
        }
      }
    }

    return res.status(405).json({ ok: false, error: 'Aksi atau method tidak valid.' });
  } catch (err) {
    return sendError(res, err);
  }
}
