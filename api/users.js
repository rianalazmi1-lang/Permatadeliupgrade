import {
  getAllRows,
  appendRow,
  updateRowById,
  deleteRowById,
  generateId,
  nowISO,
  writeActivityLog,
} from './_lib/sheets.js';
import { requireAuth, sendError } from './_lib/auth.js';
import { sanitizeStr } from './_lib/validators.js';

const VALID_ROLES = ['ADMIN_DINKES', 'ADMIN_PUSKESMAS', 'KADER_POSYANDU'];

export default async function handler(req, res) {
  try {
    // Seluruh manajemen pengguna hanya untuk ADMIN_DINKES
    const user = await requireAuth(req, ['ADMIN_DINKES']);

    if (req.method === 'GET') {
      const rows = await getAllRows('Pengguna');
      return res.status(200).json({ ok: true, data: rows });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const email = sanitizeStr(body.Email_Google).toLowerCase();
      const nama = sanitizeStr(body.Nama_Lengkap);
      const role = sanitizeStr(body.Role);

      if (!email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Email Google yang valid wajib diisi.' });
      }
      if (!nama) {
        return res.status(400).json({ ok: false, error: 'Nama lengkap wajib diisi.' });
      }
      if (!VALID_ROLES.includes(role)) {
        return res.status(400).json({ ok: false, error: 'Role pengguna tidak valid.' });
      }

      if (role === 'ADMIN_PUSKESMAS' && !sanitizeStr(body.Puskesmas)) {
        return res.status(400).json({ ok: false, error: 'Admin Puskesmas wajib memiliki wilayah Puskesmas.' });
      }
      if (role === 'KADER_POSYANDU' && (!sanitizeStr(body.Puskesmas) || !sanitizeStr(body.Desa_Kelurahan))) {
        return res.status(400).json({
          ok: false,
          error: 'Kader Posyandu wajib memiliki wilayah Puskesmas dan Desa/Kelurahan.',
        });
      }

      const existing = await getAllRows('Pengguna');
      const dup = existing.find((u) => sanitizeStr(u.Email_Google).toLowerCase() === email);
      if (dup) {
        return res.status(409).json({
          ok: false,
          error: `Email ${email} sudah terdaftar (${dup.ID_Pengguna}).`,
        });
      }

      const newUser = {
        ID_Pengguna: generateId('Pengguna'),
        Email_Google: email,
        Nama_Lengkap: nama,
        Role: role,
        ID_Wilayah_Tugas: sanitizeStr(body.ID_Wilayah_Tugas) || (role === 'ADMIN_DINKES' ? 'ALL' : ''),
        Kecamatan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Kecamatan),
        Puskesmas: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Puskesmas),
        Desa_Kelurahan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Desa_Kelurahan),
        Posyandu: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Posyandu),
        Status_Aktif: sanitizeStr(body.Status_Aktif) || 'Aktif',
        Terakhir_Login: '',
        Created_At: nowISO(),
      };

      await appendRow('Pengguna', newUser);
      await writeActivityLog(user, 'CREATE', 'Pengguna', newUser.ID_Pengguna, `Tambah ${email} (${role})`);
      return res.status(201).json({ ok: true, data: newUser });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = sanitizeStr(body.ID_Pengguna);
      if (!id) return res.status(400).json({ ok: false, error: 'ID_Pengguna wajib disertakan.' });

      const role = sanitizeStr(body.Role);
      if (role && !VALID_ROLES.includes(role)) {
        return res.status(400).json({ ok: false, error: 'Role pengguna tidak valid.' });
      }

      const updated = await updateRowById('Pengguna', 'ID_Pengguna', id, {
        Email_Google: sanitizeStr(body.Email_Google).toLowerCase(),
        Nama_Lengkap: sanitizeStr(body.Nama_Lengkap),
        Role: role,
        ID_Wilayah_Tugas: sanitizeStr(body.ID_Wilayah_Tugas),
        Kecamatan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Kecamatan),
        Puskesmas: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Puskesmas),
        Desa_Kelurahan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Desa_Kelurahan),
        Posyandu: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Posyandu),
        Status_Aktif: sanitizeStr(body.Status_Aktif) || 'Aktif',
      });

      await writeActivityLog(user, 'UPDATE', 'Pengguna', id, `Ubah pengguna ${updated.Email_Google}`);
      return res.status(200).json({ ok: true, data: updated });
    }

    if (req.method === 'DELETE') {
      const id = sanitizeStr(req.query?.id || req.body?.ID_Pengguna);
      if (!id) return res.status(400).json({ ok: false, error: 'ID_Pengguna wajib disertakan.' });
      if (id === user.id) {
        return res.status(400).json({ ok: false, error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
      }

      await deleteRowById('Pengguna', 'ID_Pengguna', id);
      await writeActivityLog(user, 'DELETE', 'Pengguna', id, 'Hapus pengguna');
      return res.status(200).json({ ok: true, message: 'Pengguna berhasil dihapus.' });
    }

    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  } catch (err) {
    return sendError(res, err);
  }
}
