import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { SignJWT, jwtVerify } from 'jose';
import {
  getAllRows,
  appendRow,
  updateRowById,
  ensureSpreadsheetStructure,
  generateId,
  nowISO,
  writeActivityLog,
} from './sheets.js';

const COOKIE_NAME = 'permata_deli_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET || 'dev-fallback-secret-ganti-di-vercel-32chars';
  return new TextEncoder().encode(secret);
}

export async function verifyGoogleCredential(idToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const err = new Error('GOOGLE_CLIENT_ID belum dikonfigurasi di environment variables');
    err.statusCode = 500;
    throw err;
  }
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.email_verified) {
    const err = new Error('Email Google tidak terverifikasi');
    err.statusCode = 401;
    throw err;
  }
  return {
    email: payload.email.toLowerCase().trim(),
    name: payload.name || payload.email,
    picture: payload.picture || '',
  };
}

export async function authenticateGoogleUser(idToken) {
  const googleUser = await verifyGoogleCredential(idToken);
  let users;
  try {
    users = await getAllRows('Pengguna');
  } catch (err) {
    if (String(err.message || '').includes('Unable to parse range')) {
      await ensureSpreadsheetStructure();
      users = await getAllRows('Pengguna');
    } else {
      throw err;
    }
  }

  // Bootstrap admin pertama jika sheet Pengguna masih kosong dan INITIAL_ADMIN_EMAIL cocok
  const initialAdmin = (process.env.INITIAL_ADMIN_EMAIL || '').toLowerCase().trim();
  if (users.length === 0 && initialAdmin && googleUser.email === initialAdmin) {
    const newAdmin = {
      ID_Pengguna: generateId('Pengguna'),
      Email_Google: googleUser.email,
      Nama_Lengkap: googleUser.name,
      Role: 'ADMIN_DINKES',
      ID_Wilayah_Tugas: 'ALL',
      Kecamatan: 'SEMUA',
      Puskesmas: 'SEMUA',
      Desa_Kelurahan: 'SEMUA',
      Posyandu: 'SEMUA',
      Status_Aktif: 'Aktif',
      Terakhir_Login: nowISO(),
      Created_At: nowISO(),
    };
    await appendRow('Pengguna', newAdmin);
    users = [newAdmin];
  }

  const userRecord = users.find(
    (u) => (u.Email_Google || '').toLowerCase().trim() === googleUser.email
  );

  if (!userRecord) {
    const err = new Error(
      `Akun Google (${googleUser.email}) belum terdaftar di sistem PERMATA DELI. Hubungi Admin Dinkes untuk pendaftaran.`
    );
    err.statusCode = 403;
    throw err;
  }

  if ((userRecord.Status_Aktif || '').toLowerCase() !== 'aktif') {
    const err = new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin Dinkes.');
    err.statusCode = 403;
    throw err;
  }

  // Update waktu login terakhir (non-blocking error)
  try {
    await updateRowById('Pengguna', 'ID_Pengguna', userRecord.ID_Pengguna, {
      Terakhir_Login: nowISO(),
      Nama_Lengkap: userRecord.Nama_Lengkap || googleUser.name,
    });
  } catch (e) {
    console.error('Gagal update Terakhir_Login:', e.message);
  }

  const sessionUser = {
    id: userRecord.ID_Pengguna,
    email: userRecord.Email_Google,
    nama: userRecord.Nama_Lengkap || googleUser.name,
    picture: googleUser.picture,
    role: userRecord.Role,
    idWilayah: userRecord.ID_Wilayah_Tugas || '',
    kecamatan: userRecord.Kecamatan || '',
    puskesmas: userRecord.Puskesmas || '',
    desa: userRecord.Desa_Kelurahan || '',
    posyandu: userRecord.Posyandu || '',
  };

  await writeActivityLog(sessionUser, 'LOGIN', 'Autentikasi', sessionUser.id, 'Login Google berhasil');
  return sessionUser;
}

export async function authenticateLocalUser(usernameOrEmail, password) {
  const identifier = String(usernameOrEmail || '').toLowerCase().trim();
  const pwd = String(password || '');
  if (!identifier || !pwd) {
    const err = new Error('Username/Email dan Password wajib diisi.');
    err.statusCode = 400;
    throw err;
  }

  let users;
  try {
    users = await getAllRows('Pengguna');
  } catch (err) {
    if (String(err.message || '').includes('Unable to parse range')) {
      await ensureSpreadsheetStructure();
      users = await getAllRows('Pengguna');
    } else {
      throw err;
    }
  }

  // Bootstrap Admin Dinkes pertama jika sheet Pengguna masih kosong
  const initUser = (process.env.INITIAL_ADMIN_USERNAME || 'admin').toLowerCase().trim();
  const initPass = process.env.INITIAL_ADMIN_PASSWORD || '';
  if (users.length === 0 && initPass && identifier === initUser && pwd === initPass) {
    const newAdmin = {
      ID_Pengguna: generateId('Pengguna'),
      Username: initUser,
      Password_Hash: hashPassword(initPass),
      Email_Google: process.env.INITIAL_ADMIN_EMAIL || '',
      Nama_Lengkap: 'Admin Dinkes Deli Serdang',
      Role: 'ADMIN_DINKES',
      ID_Wilayah_Tugas: 'ALL',
      Kecamatan: 'SEMUA',
      Puskesmas: 'SEMUA',
      Desa_Kelurahan: 'SEMUA',
      Posyandu: 'SEMUA',
      Status_Aktif: 'Aktif',
      Terakhir_Login: nowISO(),
      Created_At: nowISO(),
    };
    await appendRow('Pengguna', newAdmin);
    users = [newAdmin];
  }

  const userRecord = users.find(
    (u) =>
      (u.Username || '').toLowerCase().trim() === identifier ||
      (u.Email_Google || '').toLowerCase().trim() === identifier
  );

  if (!userRecord || !userRecord.Password_Hash) {
    const err = new Error('Username atau Password salah.');
    err.statusCode = 401;
    throw err;
  }

  if (!verifyPassword(pwd, userRecord.Password_Hash)) {
    const err = new Error('Username atau Password salah.');
    err.statusCode = 401;
    throw err;
  }

  if ((userRecord.Status_Aktif || '').toLowerCase() !== 'aktif') {
    const err = new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin Dinkes.');
    err.statusCode = 403;
    throw err;
  }

  try {
    await updateRowById('Pengguna', 'ID_Pengguna', userRecord.ID_Pengguna, {
      Terakhir_Login: nowISO(),
    });
  } catch (e) {
    console.error('Gagal update Terakhir_Login:', e.message);
  }

  const sessionUser = {
    id: userRecord.ID_Pengguna,
    email: userRecord.Email_Google || userRecord.Username,
    username: userRecord.Username || '',
    nama: userRecord.Nama_Lengkap || userRecord.Username,
    picture: '',
    role: userRecord.Role,
    idWilayah: userRecord.ID_Wilayah_Tugas || '',
    kecamatan: userRecord.Kecamatan || '',
    puskesmas: userRecord.Puskesmas || '',
    desa: userRecord.Desa_Kelurahan || '',
    posyandu: userRecord.Posyandu || '',
  };

  await writeActivityLog(sessionUser, 'LOGIN', 'Autentikasi', sessionUser.id, 'Login Username/Password berhasil');
  return sessionUser;
}

export async function createSessionToken(user) {
  return new SignJWT({ user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getSessionSecret());
}

export function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=43200',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const result = {};
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  });
  return result;
}

export async function requireAuth(req, allowedRoles = null) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) {
    const err = new Error('Sesi tidak ditemukan. Silakan login dengan akun Google.');
    err.statusCode = 401;
    throw err;
  }

  let payload;
  try {
    const verified = await jwtVerify(token, getSessionSecret());
    payload = verified.payload;
  } catch {
    const err = new Error('Sesi telah berakhir atau tidak valid. Silakan login kembali.');
    err.statusCode = 401;
    throw err;
  }

  const user = payload.user;
  if (!user || !user.role) {
    const err = new Error('Data sesi tidak valid.');
    err.statusCode = 401;
    throw err;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const err = new Error('Anda tidak memiliki hak akses untuk fitur ini.');
    err.statusCode = 403;
    throw err;
  }

  return user;
}

/**
 * Memeriksa apakah pengguna berhak mengakses suatu data keluarga/wilayah.
 * Pembatasan dilakukan di backend sesuai Role:
 * - ADMIN_DINKES: seluruh Deli Serdang
 * - ADMIN_PUSKESMAS: hanya wilayah Puskesmas miliknya
 * - KADER_POSYANDU: hanya wilayah tugasnya (Desa/Posyandu atau Puskesmas jika Posyandu kosong)
 */
export function isRecordAllowedForUser(record, user) {
  if (!user) return false;
  if (user.role === 'ADMIN_DINKES') return true;

  const recPkm = (record.Puskesmas || '').trim().toLowerCase();
  const userPkm = (user.puskesmas || '').trim().toLowerCase();

  if (user.role === 'ADMIN_PUSKESMAS') {
    if (!userPkm) return false;
    return recPkm === userPkm;
  }

  if (user.role === 'KADER_POSYANDU') {
    if (!userPkm || recPkm !== userPkm) return false;
    const userDesa = (user.desa || '').trim().toLowerCase();
    const recDesa = (record.Desa_Kelurahan || '').trim().toLowerCase();
    if (userDesa && userDesa !== 'semua' && recDesa !== userDesa) return false;

    const userPos = (user.posyandu || '').trim().toLowerCase();
    const recPos = (record.Posyandu || '').trim().toLowerCase();
    if (userPos && userPos !== 'semua' && recPos && recPos !== userPos) return false;

    return true;
  }

  return false;
}

export function sendError(res, err) {
  const status = err.statusCode || 500;
  res.status(status).json({
    ok: false,
    error: err.message || 'Terjadi kesalahan pada server',
    code: err.code || 'INTERNAL_ERROR',
  });
}
