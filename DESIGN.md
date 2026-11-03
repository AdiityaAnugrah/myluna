# MyLuna: arah visual aplikasi

Disetujui dalam percakapan: profesional, clean, nyaman dipakai seharian, dengan
identitas warm umber yang dipertahankan. Anti Slop mode DURING.

## Batas perubahan

Redesign mencakup kerangka aplikasi, login, daftar data, halaman detail, form,
tabel, filter, pagination, tab, dialog, pengaturan, dan dashboard untuk role
existing. API, hook, kalkulasi, role guard, urutan menu, tujuan tautan, dan handler
aksi tetap. Tidak ada perubahan backend atau database.

## Design Read

- ENERGY 1: tenang untuk pekerjaan inventaris dan transaksi yang berulang.
- RHYTHM 2: ringkasan singkat di atas, informasi keuangan, lalu detail transaksi.
- MOTION 1: feedback interaksi singkat; tanpa kartu terangkat dan badge berdenyut.
- Fokus utama: judul halaman dan angka ringkasan, bukan dekorasi.
- Identitas: aksen umber, permukaan warm-white, angka tabular, heading kompak.
- Ruang kosong memisahkan kelompok kerja; tabel tetap cukup rapat untuk dipindai.
- Koreksi pengguna: konten halaman memakai seluruh lebar area kerja tanpa gap
  luar kiri/kanan atau batas max-width. Padding vertikal serta padding internal
  kartu, form, dan dialog tetap ada; login dan portal dialog tidak dibuat melebar.

## Keputusan visual dan alasannya

- Off-white untuk latar kerja, putih untuk permukaan informasi; pemisahan melalui
  bidang dan garis, bukan shadow pada setiap kartu.
- Umber existing hanya untuk aksi utama dan penanda lokasi navigasi. Pilihan
  warna pengguna tetap dihormati; tidak mengubah settings atau preset global.
- Warna hijau/merah/amber tetap bersifat semantik, bukan palet dekoratif.
- Inter existing dipertahankan agar label, tabel, dan angka familiar bagi pengguna
  serta tidak menambah font/network dependency untuk redesign.
- Ikon existing dipertahankan sebagai pengenal domain/menu. Tidak membuat logo,
  ilustrasi, avatar, maupun aset baru, dan tidak mengganti pustaka ikon.
- Sidebar memakai bidang aktif yang lembut dan bobot teks; hover tidak menggeser
  baris, agar target klik tidak bergerak dan daftar tetap mudah dipindai.
- Radius sedang pada panel dan lebih kecil pada kontrol. Shadow hanya untuk
  lapisan popover/menu existing yang memang berada di atas konten.
- Header solid dan ringkas. Pencarian serta menu akun tetap pada handler existing.
- Light dan dark memakai struktur identik. Ukuran teks mengikuti setting pengguna.
- Mobile tetap memakai drawer existing, bukan mengganti struktur navigasi.

## Verifikasi

`frontend/app/interface.css` adalah lapisan tampilan bersama untuk seluruh route,
termasuk portal dialog/menu. Aturan dibatasi ke layar; format dokumen cetak tidak
didesain ulang. `workspace.css` mempertahankan rincian navigasi dan dashboard.
Ukuran kontrol minimal 44 px; tabel lebar tetap dapat digeser dalam container,
bukan menyembunyikan kolom atau mengubah data. Warna urgensi/status existing
dipertahankan dan bukan dianggap dekorasi.

Pilihan sembilan warna aksen tetap tersedia. Nilai warna UI disesuaikan agar teks
di atas tombol terbaca pada light/dark; nama pilihan dan penyimpanan preferensi
tetap memakai mekanisme existing. Login diberi heading statis "Masuk ke MyLuna"
untuk identitas halaman; label field, validasi, dan alur login tidak diubah.

Gunakan pembandingan AST yang mengabaikan atribut presentasi untuk memastikan
source logic existing tetap sama. Pratinjau browser memakai API fixture lokal
dengan penanda DATA UJI, bukan transaksi atau statistik produksi. Periksa light,
dark, desktop, mobile, focus keyboard, serta interaksi navigasi/pencarian/akun.
