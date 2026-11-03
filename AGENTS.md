# Panduan kerja MyLuna

## Sebelum mengubah kode

- Baca `README.md` dan `DEVELOPER_GUIDE.md`, lalu telusuri source modul terkait.
- Jalankan `git status --short`; pertahankan perubahan lokal yang bukan pekerjaanmu.
- Jangan menganggap `AI_PROJECT_HANDOFF.md`, `PROJECT_MODULE_MAP.md`, atau
  `backend/IMPLEMENTATION_STATUS.md` sebagai inventaris implementasi terkini.
- Untuk akses, periksa route mount, auth, RBAC, feature flag, controller,
  serta guard/menu frontend. Menu tersembunyi bukan otorisasi API.

## Pola perubahan

- Backend: route -> middleware -> controller/service -> model -> database.
- Frontend: halaman/komponen -> React Query hook -> API wrapper -> backend.
- Telusuri transaksi, stok, audit, dan event realtime sebelum mengubah workflow.
- Pertahankan UUID produk/varian dan metadata identitas/source order dalam notes.
- Jangan menyimpulkan mapping produk lintas sistem dari kesamaan nama saja.
- Jangan menjalankan script debug/import, migration, seed, koreksi stok, atau
  deployment sebagai bagian otomatis dari onboarding atau pengecekan dokumentasi.
- Jangan menyalin kredensial, token, isi `.env`, atau data pelanggan ke dokumentasi.
- Untuk istilah bisnis, baca `BUSINESS_TERMS.md` dan cocokkan dengan konstanta UI
  aktual; laporkan perbedaan, jangan mengganti label bisnis diam-diam.

## Verifikasi dan penyerahan

- Gunakan perintah dalam `DEVELOPER_GUIDE.md` sesuai jenis perubahan.
- Uji database hanya dengan target terisolasi yang sudah dipastikan.
- Laporkan perintah, hasil, dan bagian yang belum diuji; jangan mengklaim produksi
  sehat hanya dari unit test atau catatan sesi sebelumnya.
- Perbarui panduan ketika route, role, workflow, setup, atau kontrak berubah.
- Untuk perubahan dokumentasi saja, cek path/link dan diff; build aplikasi bukan
  bukti kebenaran isi dokumentasi.
