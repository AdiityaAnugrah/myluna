# MyLuna — Luna Sistem

Sistem operasional Lunarea untuk inventaris, pembelian, penjualan, pengiriman,
penanganan Komplen/Retur, dan keuangan. Repository ini berisi backend dan frontend
MyLuna; integrasi website Lunarea tersedia di backend, bukan berarti kode website
pelanggan berada di repository ini.

## Developer baru mulai di sini

1. Baca [panduan developer](DEVELOPER_GUIDE.md): setup, arsitektur, peta modul,
   aturan bisnis, pengujian, dan checklist perubahan.
2. Baca [panduan kerja repository](AGENTS.md), juga untuk sesi AI berikutnya.
3. Gunakan [handoff lama](AI_PROJECT_HANDOFF.md) dan
   [peta modul lama](PROJECT_MODULE_MAP.md) sebagai konteks historis;
   keduanya memuat rincian yang belum seluruhnya mengikuti kode sekarang.
4. Saat mengerjakan integrasi website, baca
   [identitas produk](PRODUCT_IDENTITY_ROLLOUT.md) dan
   [namespace order](WEBSITE_ORDER_NAMESPACE_ROLLOUT.md).

## Struktur singkat

| Lokasi | Isi |
|---|---|
| `backend/` | Express + TypeScript, Sequelize + MySQL, JWT, Socket.IO |
| `frontend/` | Next.js App Router + React, React Query, Zustand, Tailwind |
| `datawilayah/` | Sumber master wilayah dan informasi sumbernya |
| `database/`, `referensi/` | Berkas pendukung lokal; periksa isi sebelum digunakan |
| `.github/workflows/` | Workflow deployment dan operasi integrasi |
| `logs/` | Output runtime; bukan sumber kebenaran implementasi |

Backend dan frontend memiliki `package.json` serta lifecycle terpisah.
Petunjuk menjalankan keduanya ada di [setup lokal](DEVELOPER_GUIDE.md#setup-lokal).

## Status dokumentasi

Panduan baru ditinjau terhadap source lokal pada **3 November 2026**, dengan
HEAD awal `ca4db59` dan perubahan lokal yang sudah ada. Tanggal ini bukan bukti
bahwa build, seluruh tes, database, atau produksi telah diverifikasi ulang.
Kode, konfigurasi target, dan hasil verifikasi aktual harus dibedakan dari
catatan rilis historis.
