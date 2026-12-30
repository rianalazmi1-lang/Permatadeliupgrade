import {
  getAllRows,
  appendRow,
  updateRowById,
  deleteRowById,
  generateId,
  nowISO,
  writeActivityLog,
} from './_lib/sheets.js';
import { requireAuth, hashPassword, sendError } from './_lib/auth.js';
import { sanitizeStr } from './_lib/validators.js';

const VALID_ROLES = ['ADMIN_DINKES', 'ADMIN_PUSKESMAS', 'KADER_POSYANDU'];

export default async function handler(req, res) {
  try {
    // Seluruh manajemen pengguna hanya untuk ADMIN_DINKES
    const user = await requireAuth(req, ['ADMIN_DINKES']);

    if (req.method === 'GET') {
      const rows = await getAllRows('Pengguna');
      const safeRows = rows.map((r) => {
        const copy = { ...r, Has_Password: Boolean(r.Password_Hash) };
        delete copy.Password_Hash;
        return copy;
      });
      return res.status(200).json({ ok: true, data: safeRows });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const username = sanitizeStr(body.Username).toLowerCase();
      const password = sanitizeStr(body.Password);
      const email = sanitizeStr(body.Email_Google).toLowerCase();
      const nama = sanitizeStr(body.Nama_Lengkap);
      const role = sanitizeStr(body.Role);

      if (!username && !email) {
        return res.status(400).json({
          ok: false,
          error: 'Minimal salah satu dari Username atau Email Google wajib diisi.',
        });
      }
      if (username && !password) {
        return res.status(400).json({
          ok: false,
          error: 'Password wajib diisi jika membuat akun dengan Username.',
        });
      }
      if (password && password.length < 6) {
        return res.status(400).json({
          ok: false,
          error: 'Password minimal 6 karakter.',
        });
      }
      if (email && !email.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Format Email Google tidak valid.' });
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
      if (email) {
        const dupEmail = existing.find((u) => sanitizeStr(u.Email_Google).toLowerCase() === email);
        if (dupEmail) {
          return res.status(409).json({
            ok: false,
            error: `Email ${email} sudah terdaftar (${dupEmail.ID_Pengguna}).`,
          });
        }
      }
      if (username) {
        const dupUser = existing.find((u) => sanitizeStr(u.Username).toLowerCase() === username);
        if (dupUser) {
          return res.status(409).json({
            ok: false,
            error: `Username "${username}" sudah terdaftar (${dupUser.ID_Pengguna}).`,
          });
        }
      }

      const newUser = {
        ID_Pengguna: generateId('Pengguna'),
        Username: username,
        Password_Hash: password ? hashPassword(password) : '',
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
      await writeActivityLog(user, 'CREATE', 'Pengguna', newUser.ID_Pengguna, `Tambah ${username || email} (${role})`);
      const safeOut = { ...newUser, Has_Password: Boolean(newUser.Password_Hash) };
      delete safeOut.Password_Hash;
      return res.status(201).json({ ok: true, data: safeOut });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = sanitizeStr(body.ID_Pengguna);
      if (!id) return res.status(400).json({ ok: false, error: 'ID_Pengguna wajib disertakan.' });

      const role = sanitizeStr(body.Role);
      if (role && !VALID_ROLES.includes(role)) {
        return res.status(400).json({ ok: false, error: 'Role pengguna tidak valid.' });
      }

      const newPassword = sanitizeStr(body.Password);
      if (newPassword && newPassword.length < 6) {
        return res.status(400).json({ ok: false, error: 'Password minimal 6 karakter.' });
      }

      const updates = {
        Username: sanitizeStr(body.Username).toLowerCase(),
        Email_Google: sanitizeStr(body.Email_Google).toLowerCase(),
        Nama_Lengkap: sanitizeStr(body.Nama_Lengkap),
        Role: role,
        ID_Wilayah_Tugas: sanitizeStr(body.ID_Wilayah_Tugas),
        Kecamatan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Kecamatan),
        Puskesmas: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Puskesmas),
        Desa_Kelurahan: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Desa_Kelurahan),
        Posyandu: role === 'ADMIN_DINKES' ? 'SEMUA' : sanitizeStr(body.Posyandu),
        Status_Aktif: sanitizeStr(body.Status_Aktif) || 'Aktif',
      };
      if (newPassword) {
        updates.Password_Hash = hashPassword(newPassword);
      }

      const updated = await updateRowById('Pengguna', 'ID_Pengguna', id, updates);

      await writeActivityLog(user, 'UPDATE', 'Pengguna', id, `Ubah pengguna ${updated.Username || updated.Email_Google}`);
      const safeOut = { ...updated, Has_Password: Boolean(updated.Password_Hash) };
      delete safeOut.Password_Hash;
      return res.status(200).json({ ok: true, data: safeOut });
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
