# Panduan Konfigurasi Google Cloud API & Google Sheets

## 1. Membuat Google Spreadsheet
1. Buka Google Drive menggunakan akun Google resmi pengelola (Dinkes Deli Serdang).
2. Buat Spreadsheet baru dengan nama persis:
   `DATABASE PERMATA DELI - DINKES DELI SERDANG`
3. Pastikan pengaturan berbagi spreadsheet **TIDAK publik** (*Restricted / Dibatasi*).
4. Salin **Spreadsheet ID** dari URL browser:
   `https://docs.google.com/spreadsheets/d/<GOOGLE_SPREADSHEET_ID>/edit`

## 2. Mengaktifkan Google Sheets API & Membuat Service Account
1. Buka [Google Cloud Console](https://console.cloud.google.com/).
2. Buat Project baru (misal: `permata-deli-dinkes`).
3. Masuk ke **APIs & Services > Library**, cari **Google Sheets API**, lalu klik **Enable**.
4. Masuk ke **APIs & Services > Credentials > Create Credentials > Service Account**.
5. Beri nama (misal `permata-deli-sa`), lalu klik **Done**.
6. Buka Service Account yang baru dibuat > tab **Keys > Add Key > Create new key > JSON**.
7. Dari file JSON yang terunduh, catat:
   - `client_email` → untuk `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `private_key` → untuk `GOOGLE_PRIVATE_KEY`

## 3. Memberikan Akses Spreadsheet ke Service Account
1. Kembali ke Spreadsheet `DATABASE PERMATA DELI - DINKES DELI SERDANG`.
2. Klik **Bagikan (Share)**.
3. Masukkan alamat `client_email` Service Account di atas, pilih hak akses **Editor**, lalu kirim/simpan.

## 4. Membuat Google OAuth Client ID (untuk Google Sign-In)
1. Di Google Cloud Console, buka **APIs & Services > OAuth consent screen**.
2. Pilih **External** (atau Internal jika memakai Google Workspace khusus), isi nama aplikasi `PERMATA DELI` dan email dukungan.
3. Buka **Credentials > Create Credentials > OAuth client ID > Web application**.
4. Pada **Authorized JavaScript origins**, tambahkan:
   - `https://nama-domain-anda.vercel.app`
   - `http://localhost:3000` (jika pengujian lokal)
5. Salin **Client ID** → untuk `GOOGLE_CLIENT_ID`.
