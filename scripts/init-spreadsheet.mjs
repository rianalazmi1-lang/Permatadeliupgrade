import { ensureSpreadsheetStructure } from '../api/_lib/sheets.js';

async function main() {
  console.log('Memulai inisialisasi 16 sheet PERMATA DELI di Google Sheets...');
  const report = await ensureSpreadsheetStructure();
  console.log('Selesai:', JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('Gagal inisialisasi:', err.message);
  process.exit(1);
});
