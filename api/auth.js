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
      const googleClientId = process.env.GOOGLE_CLIENT_ID || '';
      try {
        const user = await requireAuth(req);
        return res.status(200).json({ ok: true, authenticated: true, user, googleClientId });
      } catch {
        return res.status(200).json({ ok: true, authenticated: false, user: null, googleClientId });
      }
    }

    if (req.method === 'POST') {
      const { credential, username, password } = req.body || {};
      let user = null;

      if (username && password) {
        user = await authenticateLocalUser(username, password);
      } else if (credential) {
        user = await authenticateGoogleUser(credential);
      } else {
        return res.status(400).json({
          ok: false,
          error: 'Masukkan Username & Password atau login menggunakan Google Sign-In.',
        });
      }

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
