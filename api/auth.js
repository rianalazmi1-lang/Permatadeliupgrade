import {
  authenticateGoogleUser,
  authenticateLocalUser,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  sendError,
} from './_lib/auth.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      try {
        const user = await requireAuth(req);
        return res.status(200).json({ ok: true, authenticated: true, user });
      } catch {
        return res.status(200).json({ ok: true, authenticated: false, user: null });
      }
    }

    if (req.method === 'POST') {
      const { username, password } = req.body || {};
      if (!username || !password) {
        return res.status(400).json({
          ok: false,
          error: 'Username dan Password wajib diisi.',
        });
      }
      const user = await authenticateLocalUser(username, password);
      const token = await createSessionToken(user);
      setSessionCookie(res, token);
      return res.status(200).json({ ok: true, user });
    }

    if (req.method === 'DELETE') {
      clearSessionCookie(res);
      return res.status(200).json({ ok: true, message: 'Berhasil keluar.' });
    }

    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  } catch (err) {
    return sendError(res, err);
  }
}
