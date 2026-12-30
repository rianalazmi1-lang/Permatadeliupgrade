import { getSheetsClient } from './_lib/sheets.js';
import { sendError } from './_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan' });
  }

  try {
    const { sheets, spreadsheetId } = getSheetsClient();
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'properties.title,sheets.properties.title',
    });

    return res.status(200).json({
      ok: true,
      spreadsheetTitle: meta.data.properties?.title || '',
      sheetCount: (meta.data.sheets || []).length,
      sheets: (meta.data.sheets || []).map((s) => s.properties.title),
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    });
  } catch (err) {
    return sendError(res, err);
  }
}
