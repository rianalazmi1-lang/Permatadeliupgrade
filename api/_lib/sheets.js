import { google } from 'googleapis';
import {
  SHEETS,
  ID_PREFIX,
  DEFAULT_REFERENSI_PILIHAN,
  DEFAULT_PENGATURAN,
  VERIFIED_SEED_WILAYAH,
} from './schema.js';

let cachedSheetsClient = null;
let cachedAuthEmail = null;

// Cache baca per-sheet (TTL 20 detik) untuk mencegah Quota Exceeded (60 req/menit)
const ROW_CACHE = new Map();
const CACHE_TTL_MS = 20000;

export function invalidateSheetCache(sheetName = null) {
  if (sheetName) {
    ROW_CACHE.delete(sheetName);
  } else {
    ROW_CACHE.clear();
  }
}

function getCredentials() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;

  if (!email || !rawKey || !spreadsheetId) {
    const missing = [];
    if (!email) missing.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
    if (!rawKey) missing.push('GOOGLE_PRIVATE_KEY');
    if (!spreadsheetId) missing.push('GOOGLE_SPREADSHEET_ID');
    const err = new Error(`Konfigurasi Google Sheets belum lengkap: ${missing.join(', ')}`);
    err.statusCode = 500;
    err.code = 'CONFIG_MISSING';
    throw err;
  }

  // Vercel sering menyimpan \n sebagai literal "\\n"
  const privateKey = rawKey.replace(/\\n/g, '\n');
  return { email, privateKey, spreadsheetId };
}

export function getSheetsClient() {
  const { email, privateKey, spreadsheetId } = getCredentials();

  if (!cachedSheetsClient || cachedAuthEmail !== email) {
    const auth = new google.auth.JWT({
      email,
      key: privateKey,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    cachedSheetsClient = google.sheets({ version: 'v4', auth });
    cachedAuthEmail = email;
  }

  return { sheets: cachedSheetsClient, spreadsheetId };
}

function colIndexToLetter(index) {
  let letter = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

export function generateId(sheetName) {
  const prefix = ID_PREFIX[sheetName] || 'ID';
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const ms = String(now.getTime()).slice(-4);
  return `${prefix}-${y}${m}${d}-${ms}${rand}`;
}

export function nowISO() {
  return new Date().toISOString();
}

function serialToIsoDate(serialStr) {
  const num = Number(serialStr);
  if (!Number.isInteger(num) || num < 10000 || num > 80000) return serialStr;
  const ms = Date.UTC(1899, 11, 30) + num * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function parseSheetValues(sheetName, values) {
  const headers = SHEETS[sheetName];
  if (!values || values.length <= 1) {
    return [];
  }

  const actualHeaders = values[0];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const rowValues = values[i];
    if (!rowValues || rowValues.every((v) => v === '' || v === null || v === undefined)) {
      continue;
    }
    const obj = { _rowNumber: i + 1 };
    headers.forEach((h, idx) => {
      const colPos = actualHeaders.indexOf(h);
      const raw = colPos >= 0 ? rowValues[colPos] : rowValues[idx];
      let val = raw !== undefined && raw !== null ? String(raw) : '';
      if (val && /tanggal|tgl/i.test(h) && /^\d{5}$/.test(val.trim())) {
        val = serialToIsoDate(val.trim());
      }
      obj[h] = val;
    });
    rows.push(obj);
  }
  return rows;
}

/**
 * Mengambil seluruh baris pada suatu sheet sebagai array of objects (dengan cache 20 detik).
 */
export async function getAllRows(sheetName, forceRefresh = false) {
  const headers = SHEETS[sheetName];
  if (!headers) {
    throw new Error(`Sheet tidak dikenal: ${sheetName}`);
  }

  if (!forceRefresh) {
    const cached = ROW_CACHE.get(sheetName);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const { sheets, spreadsheetId } = getSheetsClient();
  const lastCol = colIndexToLetter(headers.length - 1);
  const range = `${sheetName}!A1:${lastCol}`;

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      valueRenderOption: 'FORMATTED_VALUE',
    });

    const rows = parseSheetValues(sheetName, res.data.values || []);
    ROW_CACHE.set(sheetName, { ts: Date.now(), data: rows });
    return rows;
  } catch (err) {
    if (err.code === 'CONFIG_MISSING') throw err;
    const wrapped = new Error(`Gagal membaca sheet ${sheetName}: ${err.message}`);
    wrapped.statusCode = 502;
    wrapped.code = 'SHEETS_READ_ERROR';
    throw wrapped;
  }
}

/**
 * Mengambil banyak sheet sekaligus dalam 1 permintaan batchGet (hemat kuota API).
 */
export async function getAllRowsBatch(sheetNames) {
  const now = Date.now();
  const result = {};
  const missing = [];

  for (const name of sheetNames) {
    const cached = ROW_CACHE.get(name);
    if (cached && now - cached.ts < CACHE_TTL_MS) {
      result[name] = cached.data;
    } else {
      missing.push(name);
    }
  }

  if (missing.length === 0) return result;

  const { sheets, spreadsheetId } = getSheetsClient();
  const ranges = missing.map((name) => {
    const headers = SHEETS[name];
    return `${name}!A1:${colIndexToLetter(headers.length - 1)}`;
  });

  try {
    const res = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges,
      valueRenderOption: 'FORMATTED_VALUE',
    });

    const valueRanges = res.data.valueRanges || [];
    missing.forEach((name, idx) => {
      const rows = parseSheetValues(name, valueRanges[idx]?.values || []);
      ROW_CACHE.set(name, { ts: Date.now(), data: rows });
      result[name] = rows;
    });
    return result;
  } catch (err) {
    if (err.code === 'CONFIG_MISSING') throw err;
    const wrapped = new Error(`Gagal membaca batch sheet: ${err.message}`);
    wrapped.statusCode = 502;
    wrapped.code = 'SHEETS_READ_ERROR';
    throw wrapped;
  }
}

export async function appendRow(sheetName, dataObj) {
  const headers = SHEETS[sheetName];
  if (!headers) throw new Error(`Sheet tidak dikenal: ${sheetName}`);

  const { sheets, spreadsheetId } = getSheetsClient();
  const rowValues = headers.map((h) => {
    const val = dataObj[h];
    return val === undefined || val === null ? '' : String(val);
  });

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `${sheetName}!A1`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [rowValues] },
    });
    invalidateSheetCache(sheetName);
    return dataObj;
  } catch (err) {
    const wrapped = new Error(`Gagal menyimpan ke sheet ${sheetName}: ${err.message}`);
    wrapped.statusCode = 502;
    wrapped.code = 'SHEETS_WRITE_ERROR';
    throw wrapped;
  }
}

export async function appendRowsBulk(sheetName, dataObjects) {
  if (!dataObjects || dataObjects.length === 0) return 0;
  const headers = SHEETS[sheetName];
  if (!headers) throw new Error(`Sheet tidak dikenal: ${sheetName}`);

  const { sheets, spreadsheetId } = getSheetsClient();
  const values = dataObjects.map((obj) =>
    headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : String(obj[h])))
  );

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values },
  });
  invalidateSheetCache(sheetName);
  return values.length;
}

export async function updateRowById(sheetName, idField, idValue, updates) {
  const headers = SHEETS[sheetName];
  if (!headers) throw new Error(`Sheet tidak dikenal: ${sheetName}`);

  const rows = await getAllRows(sheetName);
  const target = rows.find((r) => r[idField] === idValue);
  if (!target) {
    const err = new Error(`Data dengan ${idField}=${idValue} tidak ditemukan`);
    err.statusCode = 404;
    throw err;
  }

  const merged = { ...target, ...updates };
  const rowValues = headers.map((h) =>
    merged[h] === undefined || merged[h] === null ? '' : String(merged[h])
  );

  const { sheets, spreadsheetId } = getSheetsClient();
  const lastCol = colIndexToLetter(headers.length - 1);
  const range = `${sheetName}!A${target._rowNumber}:${lastCol}${target._rowNumber}`;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [rowValues] },
  });

  invalidateSheetCache(sheetName);
  return merged;
}

export async function deleteRowById(sheetName, idField, idValue) {
  const headers = SHEETS[sheetName];
  if (!headers) throw new Error(`Sheet tidak dikenal: ${sheetName}`);

  const rows = await getAllRows(sheetName);
  const target = rows.find((r) => r[idField] === idValue);
  if (!target) {
    const err = new Error(`Data dengan ${idField}=${idValue} tidak ditemukan`);
    err.statusCode = 404;
    throw err;
  }

  const { sheets, spreadsheetId } = getSheetsClient();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const sheetMeta = meta.data.sheets.find((s) => s.properties.title === sheetName);
  if (!sheetMeta) {
    throw new Error(`Sheet ${sheetName} tidak ditemukan di spreadsheet`);
  }

  const rowIndex0 = target._rowNumber - 1;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetMeta.properties.sheetId,
              dimension: 'ROWS',
              startIndex: rowIndex0,
              endIndex: rowIndex0 + 1,
            },
          },
        },
      ],
    },
  });

  invalidateSheetCache(sheetName);
  return target;
}

/**
 * Memastikan seluruh 16 sheet beserta header kolom dan data referensi dasar tersedia.
 */
export async function ensureSpreadsheetStructure() {
  const { sheets, spreadsheetId } = getSheetsClient();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const existingTitles = new Set(meta.data.sheets.map((s) => s.properties.title));

  const missingSheets = Object.keys(SHEETS).filter((name) => !existingTitles.has(name));
  if (missingSheets.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: missingSheets.map((title) => ({
          addSheet: { properties: { title } },
        })),
      },
    });
  }

  const report = { createdSheets: missingSheets, initializedHeaders: [] };
  const sheetEntries = Object.entries(SHEETS);
  const headerRanges = sheetEntries.map(
    ([sheetName, headers]) => `${sheetName}!A1:${colIndexToLetter(headers.length - 1)}1`
  );

  // Gunakan 1 kali batchGet untuk membaca seluruh header sekaligus (hemat kuota API)
  const headerBatch = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: headerRanges,
  });

  const valueRanges = headerBatch.data.valueRanges || [];
  const headerUpdates = [];

  sheetEntries.forEach(([sheetName, headers], idx) => {
    const firstRow = (valueRanges[idx]?.values && valueRanges[idx].values[0]) || [];
    const needsHeaderUpdate =
      firstRow.length === 0 || headers.some((h) => !firstRow.includes(h));
    if (needsHeaderUpdate) {
      headerUpdates.push({
        range: `${sheetName}!A1:${colIndexToLetter(headers.length - 1)}1`,
        values: [headers],
      });
      report.initializedHeaders.push(sheetName);
    }
  });

  if (headerUpdates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: headerUpdates,
      },
    });
    invalidateSheetCache();
  }

  // Seed Referensi_Pilihan jika masih kosong
  const pilihanRows = await getAllRows('Referensi_Pilihan');
  if (pilihanRows.length === 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Referensi_Pilihan!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: DEFAULT_REFERENSI_PILIHAN },
    });
    report.seededPilihan = DEFAULT_REFERENSI_PILIHAN.length;
  }

  // Seed Pengaturan jika masih kosong
  const pengaturanRows = await getAllRows('Pengaturan');
  if (pengaturanRows.length === 0) {
    const now = nowISO();
    const rows = DEFAULT_PENGATURAN.map((r) => [r[0], r[1], r[2], now, r[4]]);
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Pengaturan!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: rows },
    });
    report.seededPengaturan = rows.length;
  }

  // Seed Referensi_Wilayah (22 Kecamatan, 34 Puskesmas, 10 Desa SK Dalu Sepuluh) jika masih kosong
  const wilayahRows = await getAllRows('Referensi_Wilayah');
  if (wilayahRows.length === 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Referensi_Wilayah!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: VERIFIED_SEED_WILAYAH },
    });
    report.seededWilayah = VERIFIED_SEED_WILAYAH.length;
  }

  return report;
}

export async function writeActivityLog(user, aksi, modul, idData, ringkasan) {
  try {
    await appendRow('Log_Aktivitas', {
      ID_Log: generateId('Log_Aktivitas'),
      Waktu: nowISO(),
      Email_Pengguna: user?.email || 'SYSTEM',
      Nama_Pengguna: user?.nama || 'System',
      Role: user?.role || 'SYSTEM',
      Aksi: aksi,
      Modul: modul,
      ID_Data: idData || '-',
      Ringkasan: ringkasan || '',
    });
  } catch (e) {
    // Log error should not break main transaction, only log to stderr
    console.error('Gagal menulis Log_Aktivitas:', e.message);
  }
}
