# Panduan Developer MyLuna

Ditinjau dari source lokal pada 3 November 2026. HEAD awal: `ca4db59`.
Panduan ini adalah pintu masuk, bukan klaim audit semua kode atau kondisi produksi.

## Urutan memahami project

1. Pahami domain dan batas modul pada tabel di bawah.
2. Telusuri satu alur lengkap: halaman penjualan -> hook -> API -> route ->
   controller -> model -> transaksi stok -> event refresh.
3. Baca middleware akses sebelum menambah tombol atau endpoint.
4. Periksa model, migration, dan schema database target secara terpisah.
5. Baca dokumen identitas sebelum menyentuh integrasi website, varian, atau notes.

## Setup lokal

Jalankan perintah dari root repository kecuali disebutkan lain. Sediakan Node.js,
npm, dan MySQL. Workflow deployment menyebut Node 22.13.0; ini referensi lingkungan,
bukan deklarasi versi minimum karena package tidak menetapkan `engines`.

### 1. Konfigurasi

- Backend memakai `backend/.env`; contoh tersedia di `backend/.env.example`.
  Salin contoh hanya bila file lokal belum ada, bukan menimpa konfigurasi existing.
- Set koneksi MySQL lokal/terisolasi: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, dan `DB_DIALECT=mysql`.
- `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET` masing-masing minimal 32 karakter.
- Gunakan `PORT=4000`, `API_PREFIX=/api/v1`, dan
  `CORS_ORIGIN=http://localhost:3000` untuk susunan lokal di panduan ini.
- Set `frontend/.env.local` dengan
  `NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1`.
- Penting: default `PORT` pada `backend/src/config/env.ts` adalah **3000**, bukan
  4000. Tanpa pengaturan eksplisit backend dapat bentrok dengan frontend.
- Validasi env aplikasi ada di `backend/src/config/env.ts`; Sequelize CLI memakai
  `backend/config/config.js` melalui `backend/.sequelizerc`. Keduanya perlu cocok.

### 2. Dependensi dan database

```powershell
cd backend
npm ci
```

Untuk database lokal baru yang memang disiapkan bagi development, periksa migration
dan seed terlebih dahulu, kemudian jalankan dari folder backend:

```powershell
npm run migrate
npm run seed
```

Migration/seed mengubah database. Jangan menjalankannya pada database existing
tanpa memastikan target dan rencana data. `NODE_ENV=test` saja bukan bukti isolasi:
konfigurasi aplikasi dan CLI memiliki mekanisme pemilihan database berbeda.

### 3. Jalankan dua terminal

Terminal backend dari root:

```powershell
cd backend
npm run dev
```

Terminal frontend dari root:

```powershell
cd frontend
npm ci
npm run dev
```

Buka frontend `http://localhost:3000`. Backend memiliki health endpoint
`http://localhost:4000/health`. Respons health hanya menunjukkan handler HTTP
merespons; bukan pemeriksaan transaksi atau seluruh integrasi.

## Arsitektur dan titik masuk

| Area | File penting |
|---|---|
| Bootstrap HTTP, DB, socket, retry callback | `backend/src/server.ts` |
| Express, CORS, limiter, upload, error handler | `backend/src/app.ts` |
| Mount endpoint dan feature access | `backend/src/routes/index.ts` |
| Model dan association | `backend/src/models/index.ts` |
| Identitas, role, fitur | `backend/src/middlewares/auth.ts`, `backend/src/middlewares/rbac.ts`, `backend/src/middlewares/featureAccess.ts` |
| JWT dan refresh session | `backend/src/services/auth.service.ts` |
| Realtime dan audit | `backend/src/services/socket.service.ts`, `backend/src/services/audit.service.ts` |
| Layout frontend | `frontend/app/layout.tsx`, `frontend/app/(dashboard)/layout.tsx` |
| API dan refresh token | `frontend/lib/api/client.ts` |
| Session dan provider | `frontend/lib/stores/auth.ts`, `frontend/lib/providers.tsx` |
| Menu dan guard | `frontend/components/layout/Sidebar.tsx`, `frontend/components/layout/ProtectedRoute.tsx` |
| Realtime frontend | `frontend/lib/contexts/SocketContext.tsx` |
| Tipe dan label workflow | `frontend/types/index.ts`, `frontend/lib/constants/workflowStatus.ts` |

Request umumnya melewati route, auth/featureAccess/RBAC, controller/service, lalu
Sequelize. Urutan middleware spesifik perlu dibaca per route; tidak semua group
memasang auth di file yang sama. Controller masih memuat banyak logika bisnis.
Frontend menggunakan API wrapper dan React Query untuk data server, Zustand untuk
state client. Event `data:refresh` memicu invalidasi query frontend.

## Peta modul source saat ini

Prefix API normal `/api/v1`; kolom API di bawah menampilkan suffix group.
Controller berada di `backend/src/controllers/`; API wrapper di `frontend/lib/api/`.

| Domain | API group | Controller | API wrapper | Halaman dashboard |
|---|---|---|---|---|
| Produk/varian | `/products`, `/variant-options` | `product.controller.ts`, `VariantOptionController.ts` | `products.ts` | `/products` |
| Kategori/supplier | `/categories`, `/suppliers` | `category.controller.ts`, `supplier.controller.ts` | `products.ts`, `suppliers.ts` | `/categories`, `/suppliers` |
| Pembelian | `/purchases` | `purchase.controller.ts` | `purchases.ts` | `/purchases` |
| Penjualan/pengiriman | `/sales` | `sale.controller.ts` | `sales.ts` | `/sales`, `/sales/process` |
| Stok | `/stock` | `stock.controller.ts` | `stock.ts` | `/stock` |
| Approval | `/change-requests`, `/product-requests`, `/sale-requests` | `changeRequest.controller.ts`, `productRequest.controller.ts`, `saleRequest.controller.ts` | `requests.ts` | `/approvals` |
| Pelunasan | `/settlements` | `settlement.controller.ts` | `settlements.ts` | `/settlements` |
| Buku Bank | `/bank-book` | `bankBook.controller.ts` | `bankBook.ts` | `/bank-book` |
| Finance/laporan | `/financial-summary`, `/finance` | `financial.controller.ts` | `financial.ts` | `/financial-summary`, `/finance` |
| Biaya/pendapatan lain | `/expenses`, `/other-incomes` | `expense.controller.ts`, `otherIncome.controller.ts` | `expense.ts`, `otherIncome.ts` | `/expenses`, komponen settlement |
| Komplen | `/complaints` | `complaint.controller.ts` | `complaints.ts` | `/complaints` |
| Retur | `/returns` | `return.controller.ts` | `returns.ts` | `/returns` |
| Display | `/display` | `display.controller.ts` | `display.ts` | `/display` |
| Pinjam barang | `/inventory-loans` | `inventoryLoan.controller.ts` | `inventoryLoans.ts` | `/inventory-loans` |
| Analitik/wilayah | `/analytics`, `/regions` | `analytics.controller.ts`, `region.controller.ts` | `analytics.ts`, `regions.ts` | `/analytics` |
| User/auth | `/users`, `/auth` | `user.controller.ts`, `auth.controller.ts` | `auth.ts` | `/users`, `/profile`, `/login` di luar dashboard |
| Platform/kurir | `/platforms`, `/shipping-services` | `platform.controller.ts`, `shipping.controller.ts` | `platforms.ts`, `shipping.ts` | `/platforms`, `/shipping` |
| Audit/pencarian | `/audit-logs`, `/search` | `audit.controller.ts`, `search.controller.ts` | `audit.ts`, search lewat komponen | `/activities` |
| Fitur/pengaturan | `/features`, `/system-settings` | `feature.controller.ts`, `systemSetting.controller.ts` | `features.ts`, `systemSettings.ts` | `/dev`, `/settings` |
| Integrasi website | `/integrations` | `webOrderIntegration.controller.ts`, `websiteCatalogue.controller.ts` | alur server ke server | tidak ada halaman wajib |

### Ekspor Excel

- Ekspor tersedia untuk daftar operasional dan laporan: produk, kategori, supplier,
  penjualan, pembelian, pergerakan stok, Komplen, Retur, Display, pinjam barang,
  pelunasan, Buku Bank, pendapatan lain, biaya, platform, jasa pengiriman, pengguna,
  persetujuan, riwayat aktivitas, analitik penjualan, buku penjualan/biaya, dan
  ringkasan/laporan keuangan.
- Workbook konsisten memakai judul dan metadata laporan, header berkontras tinggi,
  zebra rows, lebar kolom yang disesuaikan, filter Excel, freeze header, serta
  format tanggal/angka/Rupiah dan pengaturan cetak sesuai jenis laporan.
- Halaman berpaginasi mengekspor seluruh hasil filter dengan membaca seluruh halaman
  dari API bila endpoint menyediakan metadata paginasi. Pada Display, tab Riwayat
  mengikuti batas 100 pergerakan yang juga digunakan tabel halaman.
- Ekspor memakai endpoint dan akses data yang sama dengan role yang sedang login;
  tombol tidak menambah izin API atau mengubah data operasional.
- Form input, halaman detail tunggal, profil, dan pengaturan sistem tidak memiliki
  daftar laporan tersendiri untuk diekspor. Cetak surat jalan tetap memakai alur
  cetak yang tersedia pada fitur Display.

### Interpretasi angka analitik

- Penjualan bruto memakai `sales.totalAmount` berdasarkan tanggal penjualan; kredit
  retur memakai retur berstatus `DAMAGED` yang diproses dalam periode pilihan.
  Karena itu retur periode ini dapat berasal dari transaksi periode sebelumnya dan
  nilai bersih periode dapat negatif.
- Peringkat produk/varian menghitung kredit berdasarkan subtotal item dan unit
  yang dihapuskan; retur tidak dikembalikan ke stok jual. Produk dan komponen
  ditampilkan sebagai kelompok terpisah.
- Grafik wilayah/platform memasangkan penjualan berdasarkan periode transaksi dan
  retur berdasarkan tanggal proses retur; unit pada tabel wilayah/platform hanya
  unit produk, tidak termasuk komponen.
- Status penjualan adalah status terkini untuk transaksi bertanggal dalam periode;
  batal/ditolak tidak masuk angka penjualan aktif. Stok merupakan snapshot saat ini,
  sedangkan pembelian/unit/nilai tercatat hanya menghitung pembelian selesai.
- Ringkasan “pemasukan lain dikurangi expense” adalah metrik keuangan non-penjualan,
  bukan laba atau omzet.
- Statistik dashboard mengikuti cakupan role: USER dan ADMIN_ORDER hanya melihat
  penjualan yang dibuat akun mereka; role agregat melihat total sesuai aksesnya.
  Omzet dashboard mengurangi kredit retur DAMAGED berdasarkan tanggal proses retur.
- Statistik pelunasan membaca tabel fisik `sales` dan `settlements` dengan nama
  huruf kecil agar sesuai pada MySQL Linux yang peka huruf besar/kecil.

Tiket Retur memiliki model, controller, dan folder halaman, tetapi **tidak ada mount
`/return-tickets` pada `routes/index.ts` saat tinjauan ini**, dan wrapper/hook yang
disebut dokumen lama tidak ada di daftar file saat ini. Kehadiran file bukan bukti
fitur tersambung end-to-end; telusuri pemanggil sebelum memakai atau mengaktifkannya.

## Aturan bisnis yang perlu dijaga

- **Penjualan dan stok:** perubahan sale dapat memengaruhi produk, varian, dan
  `StockMovement`. Periksa create, reject, cancel, edit, dan retur sebagai satu
  rangkaian; hindari pengurangan/pemulihan stok dua kali saat retry.
- **Settlement:** create memeriksa sale `PROCESSED`, mengurangi kredit piutang retur
  yang berlaku, lalu mengizinkan potongan platform opsional sebelum memvalidasi dana
  bersih. Potongan kosong berarti nol; jika diisi, dana bersih tidak boleh melebihi
  total setelah potongan. `grossAmount` tetap menyimpan nilai sebelum potongan
  platform untuk rekonsiliasi gross-net; `deductionAmount`/`deductionType=PLATFORM`
  menyimpan potongan eksplisit. Create mengubah sale menjadi `SETTLED` dalam
  transaksi. Endpoint confirmation request terpisah masih tersedia; jangan
  menyamakan pencatatan order dengan dana sudah diterima.
- **Identitas barang:** pertahankan UUID produk/varian. Baca service
  `productVariantIdentity.service.ts` dan `websiteProductIdentity.service.ts`.
- **Identitas order website:** nomor internal baru memakai namespace `LWEB-`;
  sumber order dan identitas item disimpan pada metadata notes existing. Gunakan
  resolver yang ada, jangan menganggap nomor internal sama dengan nomor pelanggan.
- **Mapping katalog:** referensi eksplisit diperlukan. Dokumen bukti Oktober
  mencatat mapping belum lengkap; itu snapshot historis, bukan inventaris live.
- **Display:** memiliki tabel/movement tersendiri, tetapi source terbaru juga
  memiliki hubungan ke produk utama dan DisplayReturn. Pernyataan lama bahwa modul
  sepenuhnya terpisah perlu diuji per operasi, bukan diterapkan sebagai asumsi umum.
- **Pinjam barang:** model mencakup arah `TO_CENTER`/`FROM_CENTER`, status
  `BORROWED`/`RETURNED`/`CANCELLED`, tanda tangan, dan stok lokasi `CENTER`.
- **Komplen/Retur:** status berkembang setelah dokumen Juli. Cocokkan enum model,
  controller, dan `workflowStatus.ts`. UI memakai label PUSAT pada beberapa status
  yang masih menyebut TCP di kode/dokumen. Perbedaan ini perlu keputusan bisnis,
  bukan penggantian istilah otomatis saat onboarding.
- **Retur Penjualan:** menu berada pada kategori Penjualan. Pengajuan langsung
  wajib memilih alamat `PUSAT` atau `BSB`; pilihan `PUSAT` menyimpan batas konfirmasi
  penerimaan TCP pada 48 jam sejak pengajuan dibuat. TCP mengonfirmasi barang tiba
  melalui aksi penerimaan yang mengubah status ke `ITEM_RECEIVED`; batas waktu
  ditampilkan dan ditandai terlewat, tidak menghalangi pencatatan penerimaan.
  Retur dari Komplen dan website ditetapkan ke PUSAT dengan aturan 48 jam.
  Kebijakan baru: seluruh unit retur tidak layak jual; inspeksi hanya boleh mencatat
  `NOT_GOOD`, penyelesaian mencatat `qtyWrittenOff`, dan produk/varian tidak mendapat
  stok masuk. Rute restock/perbaikan dihapus; data status restock lama tetap dibaca.
  Barang pengganti (jika diproses) tetap mengurangi stok unit pengganti. Sale asal
  tidak dibatalkan; nilai kredit retur dihitung dari subtotal item asal. Jika sale
  belum lunas, kredit mengurangi nilai piutang dan nominal gross settlement
  berikutnya; jika sale sudah lunas, kredit menjadi refund terutang. Pencatatan
  pembayaran refund membuat Expense `OTHER` hanya setelah dana benar-benar dibayar,
  dengan metode, referensi (untuk bank/platform), dan catatan penerimaan (untuk tunai).
  `returnCreditAmount`, `receivableCreditAmount`, `refundDueAmount`, serta status dan
  metadata pembayaran disimpan di `sale_returns`; perubahan skema ada pada migration
  `20261215000002-add-return-credit-and-refund-accounting.ts`. Nilai retur mengurangi
  omzet, kredit piutang mengurangi AR, dan refund tunai yang telah dibayar mengurangi
  dana bersih pada tanggal pembayaran. Penjualan asal tetap utuh untuk histori.

## Akses dan fitur

### Komplen: user aktif, PUSAT pasif (3 November 2026)

- USER hanya melihat/mengelola Komplennya sendiri. ADMIN_ORDER dapat melihat
  semua Komplen, tetapi hanya mengelola kasus yang dibuatnya; ADMIN/SUPER_ADMIN/DEV
  dapat membantu semua kasus. Keputusan, potongan marketplace, pengiriman komponen, pengalihan
  Retur, dan konfirmasi progres bukan lagi kewenangan TCP.
- TCP melihat detail dan menekan Print. `PATCH /complaints/:id/print` mengubah
  `PENDING_TCP_REVIEW` atau `FOLLOW_UP_REQUIRED` menjadi `ACCEPTED_BY_TCP`.
  Status tetap memakai kode lama untuk kompatibilitas database; UI menyebut PUSAT.
- Print hanya mencatat permintaan membuka resi, bukan bukti printer fisik berhasil
  atau barang sudah dikirim. Receipt harus tersedia dan popup harus berhasil
  dibuka sebelum UI meminta transisi. Cetak ulang tidak mereset progres/stok.
- `/claim` dipertahankan sebagai alias idempotent untuk kompatibilitas, tetapi
  tombol Terima/Tangani Lagi sudah dihapus dari UI.
- Pilih Keputusan pada User menjalankan tindakan: kirim komponen memotong stok
  dan membuat expense ongkir; potongan memperbarui/membuat settlement; Retur
  membuat pengajuan; tanpa tindakan langsung menyelesaikan kasus.
- `mark-handled` hanya untuk pengiriman legacy tanpa resolutionType, tidak
  mencatat stok. User baru memakai keputusan pengiriman untuk catatan stok.
- Mutation keputusan memakai lock baris Komplen dan guard status; retry setelah
  aksi berhasil menghasilkan 409 sebelum stok/expense/settlement/Retur dibuat ulang.
- Setelah pengiriman: User konfirmasi barang sampai -> masa konfirmasi -> tutup
  kasus, atau ajukan tindak lanjut. SLA sebelumnya tetap dipakai.
- Tidak ada perubahan schema, migration, atau data historis pada revisi ini.
- Regresi terfokus: dari backend jalankan
  `node node_modules/jest/bin/jest.js --runInBand --coverage=false --silent tests/complaintUserWorkflow.test.ts`.

Role yang muncul pada kode meliputi `SUPER_ADMIN`, `ADMIN`, `USER`, `TCP`,
`TESTING`, `DEV`, dan `ADMIN_ORDER`. Ini bukan matriks izin universal:

- `rolesWithAdminOrder()` menambahkan `ADMIN_ORDER` ketika daftar RBAC memuat USER.
- RBAC memberi bypass DEV; featureAccess juga menangani DEV secara khusus.
- Route Display mengizinkan USER, ADMIN, SUPER_ADMIN, dan DEV; normalisasi RBAC
  juga memberi ADMIN_ORDER akses route USER. ADMIN_ORDER dapat melihat seluruh
  pengajuan/retur Display dan ringkasannya, tetapi kontrol review tetap hanya
  tersedia untuk ADMIN/SUPER_ADMIN; USER tetap melihat data buatannya sendiri.
- Form user mengirim beberapa produk sebagai satu batch `items`; batch disimpan
  transaksional. `GET /display/products` menandai `hasPendingRequest` agar item
  yang masih menunggu review tidak dipilih dan menggagalkan seluruh batch.
- Hanya DEV dapat menghapus pengajuan Display. Untuk APPROVED, backend membatalkan
  delta stok melalui pergerakan koreksi dan menyimpan snapshot/koreksi ke audit log
  dalam transaksi; penghapusan ditolak jika movement asli tidak unik/tidak cocok,
  slot hilang, atau pembalikan melampaui batas stok. PENDING/REJECTED cukup dicatat
  ke audit sebelum dihapus. User dapat mengajukan ulang setelah penghapusan berhasil.
- Feature flag memeriksa enabled/development/allowedRoles, dengan fallback baca
  lintas modul dan fallback aksi tertentu. SUPER_ADMIN bukan bypass universal di
  middleware featureAccess.
- Auth mensimulasikan write TESTING sebelum handler; read tetap perlu lolos
  aturan akses. Normalisasi role pada UI bukan izin backend.
- Periksa filter kepemilikan data pada controller, bukan hanya daftar role.

## Verifikasi perubahan

Jalankan dari folder backend:

```powershell
npm run build
npm run lint
npm test -- --runInBand
```

Untuk typecheck tanpa output build, bila dependensi sudah terpasang:

```powershell
.\node_modules\.bin\tsc.cmd --noEmit
```

Folder `backend/tests` **sudah ada**; pernyataan lama bahwa tes belum tersedia
sudah kedaluwarsa. Jest dikonfigurasi melalui `backend/jest.config.js`.
Periksa konfigurasi suite `websiteMysqlStaging.test.ts` sebelum menjalankan tes
database: suite itu berbeda dari unit test mock dan memerlukan target terisolasi.
Panduan ini tidak menjalankan ulang tes aplikasi dan tidak mengklaim semuanya lulus.

Jalankan dari folder frontend:

```powershell
npm run lint
.\node_modules\.bin\tsc.cmd --noEmit
npm run build
```

Frontend belum mendefinisikan script `test` pada package.json. Untuk perubahan
workflow, tambahkan pengujian yang relevan dan cek UI manual sesuai role, termasuk
loading/error state, mutation, dan refresh data.

## Deployment dan operasi

Workflow `.github/workflows/deploy.yml` memakai `workflow_dispatch`, concurrency,
build, dan restart PM2. Workflow juga memiliki opsi operasi konfigurasi mapping;
baca input sebelum menjalankannya. Migration/seed bukan langkah otomatis deploy
saat tinjauan ini. Panduan onboarding bukan instruksi menjalankan deployment.

Script dalam `backend/scripts`, `backend/src/scripts`, dan file debug/import lain
harus dibaca sebelum dieksekusi. Jangan menggunakan snapshot database, log lokal,
atau dokumen bukti produksi sebagai konfigurasi development tanpa peninjauan.

## Checklist sebelum menyerahkan perubahan

- Telusuri backend dan frontend, termasuk role/feature flag dan kepemilikan data.
- Pertahankan transaksi, identitas, stok, audit, dan sinkronisasi realtime.
- Periksa rollback/migration bila schema berubah; hindari SQL massal tanpa bukti.
- Jalankan verifikasi relevan; tulis hasil aktual dan hal yang belum diuji.
- Perbarui panduan serta kontrak API/workflow yang berubah.
- Periksa diff agar file rahasia, output runtime, dan perubahan pihak lain tetap utuh.

## Prompt serah-terima untuk sesi AI berikutnya

```text
Baca AGENTS.md, README.md, dan DEVELOPER_GUIDE.md terlebih dahulu.
Periksa git status tanpa menimpa perubahan lokal.
Untuk tugas berikut: [tujuan dan kriteria penerimaan], telusuri source aktual
dari UI sampai database, termasuk akses dan dampak stok/finance/integrasi.
Bedakan kondisi kode, catatan historis, dan kondisi runtime yang belum diuji.
Kerjakan perubahan terfokus, verifikasi hasilnya, perbarui dokumentasi terkait,
dan laporkan file berubah, perintah verifikasi, hasil, serta pekerjaan tersisa.
```
