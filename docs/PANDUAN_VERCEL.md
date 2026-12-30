# Panduan Deployment ke Vercel

## 1. Persiapan Repository
1. Push seluruh folder proyek ini ke GitHub/GitLab/Bitbucket.
2. Pastikan file `.env` tidak ikut ter-commit (sudah diatur di `.gitignore`).

## 2. Import Project di Vercel
1. Login ke [Vercel](https://vercel.com) dan klik **Add New > Project**.
2. Pilih repository `permata-deli`.
3. Framework Preset: **Other** (konfigurasi sudah tersedia di `vercel.json`).
4. Build Command: kosongkan (tidak perlu build step).
5. Output Directory: kosongkan (`vercel.json` mengarahkan static ke `public/` dan serverless ke `api/`).

## 3. Daftar Environment Variables di Vercel
Masuk ke **Project Settings > Environment Variables** dan tambahkan:

| Variabel | Keterangan | Wajib |
|---|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Email service account dari JSON Google Cloud | Ya |
| `GOOGLE_PRIVATE_KEY` | Private key lengkap (`-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n`) | Ya |
| `GOOGLE_SPREADSHEET_ID` | ID Spreadsheet `DATABASE PERMATA DELI - DINKES DELI SERDANG` | Ya |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 Web Client ID untuk Google Sign-In | Ya |
| `SESSION_SECRET` | String acak minimal 32 karakter untuk signing cookie sesi JWT | Ya |
| `INITIAL_ADMIN_EMAIL` | Email Google Admin Dinkes pertama untuk login awal saat sheet `Pengguna` masih kosong | Ya |

> **Penting:** Jangan pernah menaruh `GOOGLE_PRIVATE_KEY` atau `GOOGLE_SERVICE_ACCOUNT_EMAIL` di kode frontend (`public/`). Keduanya hanya dibaca oleh Serverless Functions di `api/`.

## 4. Inisialisasi Database Setelah Deploy
1. Buka URL Vercel Anda (`https://...vercel.app`).
2. Login menggunakan akun Google yang sesuai dengan `INITIAL_ADMIN_EMAIL`.
3. Buka menu **16. Pengaturan**, lalu klik **Inisialisasi 16 Sheet & Header**.
4. Sistem otomatis membuat ke-16 sheet beserta header kolom, `Referensi_Pilihan`, dan `Pengaturan`.
5. Buka menu **14. Master Wilayah** untuk mengimpor data wilayah via Excel atau memuat desa terverifikasi SK UPT Puskesmas Dalu Sepuluh.
