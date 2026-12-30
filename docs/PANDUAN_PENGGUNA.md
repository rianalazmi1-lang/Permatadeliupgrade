# Panduan Penggunaan Aplikasi PERMATA DELI

## 1. Admin Dinas Kesehatan (`ADMIN_DINKES`)
- **Login:** Masuk menggunakan akun Google yang terdaftar sebagai `ADMIN_DINKES`.
- **Inisialisasi & Pengaturan (Menu 16):** Pastikan 16 sheet telah diinisialisasi, pantau log aktivitas, dan unduh backup JSON secara berkala.
- **Master Wilayah (Menu 14):**
  - Unduh template Excel, isi data resmi Kecamatan, 34 Puskesmas, Desa/Kelurahan, Posyandu Prima, dan Posyandu, lalu klik **Impor Excel**.
  - Tersedia pula tombol **Muat Desa SK Dalu Sepuluh** untuk memuat 10 desa wilayah kerja UPT Puskesmas Dalu Sepuluh sesuai SK Nomor 1903/PDS/IX/2026.
- **Manajemen Pengguna (Menu 15):** Daftarkan email Google Admin Puskesmas dan Kader Posyandu beserta wilayah tugasnya.
- **Dashboard & Rekapitulasi (Menu 1 & 13):** Pantau seluruh kabupaten, filter berdasarkan Kecamatan/Puskesmas/Desa/Posyandu/Periode, dan ekspor laporan Excel/PDF.

## 2. Admin Puskesmas (`ADMIN_PUSKESMAS`)
- **Cakupan Akses:** Hanya dapat melihat dan mengelola data di wilayah Puskesmas kewenangannya (dibatasi di backend).
- **Pemantauan Kader:** Memantau pengisian data keluarga, anggota keluarga, sasaran siklus hidup, kunjungan rumah, serta log aktivitas kader di wilayah kerjanya.
- **Rekapitulasi:** Melihat dan mengekspor rekapitulasi tingkat Puskesmas, Desa/Kelurahan, dan Posyandu dalam format Excel atau PDF.

## 3. Kader Posyandu (`KADER_POSYANDU`)
- **Cakupan Akses:** Hanya dapat melihat dan mengisi data pada Desa/Kelurahan dan Posyandu tugasnya.
- **Alur Pendataan:**
  1. Buka **2. Data Keluarga** → klik **+ Tambah Data**, isi informasi tempat, kepala keluarga, serta pertanyaan kondisi rumah (3a–7c).
  2. Buka **3. Data Anggota Keluarga** → pilih `ID_Keluarga`, lalu isi identitas setiap anggota dan Kelompok Sasaran (1–6). Jumlah anggota pada Data Keluarga otomatis tersinkronisasi.
  3. Isi checklist pemantauan sesuai sasaran pada menu **4–10** (Ibu Hamil, Ibu Bersalin & Nifas, Bayi & Balita, Remaja, Usia Produktif, Lansia, TBC).
  4. Catat ringkasan kunjungan pada **11. Kunjungan & Pemantauan** serta rujukan/intervensi pada **12. Tindak Lanjut**.
