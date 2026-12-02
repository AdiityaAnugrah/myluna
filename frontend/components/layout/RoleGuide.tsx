'use client';

import { useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthStore } from '@/lib/stores/auth';

const guides: Record<string, { intro: string; steps: string[] }> = {
  USER: { intro: 'Panduan operasional untuk User', steps: ['Mulai dari Dasbor untuk melihat ringkasan dan notifikasi pekerjaan yang perlu ditindaklanjuti.', 'Gunakan menu Sistem Display untuk melihat atau mengirim permintaan display; isi data sesuai kondisi barang dan periksa kembali sebelum dikirim.', 'Pada Komplen, buat laporan dengan memilih transaksi terkait, jelaskan masalah secara spesifik, dan lampirkan foto/bukti yang diminta.', 'Pantau status Komplen. Jika Pusat meminta tindak lanjut atau konfirmasi, buka detail laporan dan kirim respons melalui aksi yang tersedia.', 'Pada Pelunasan, periksa transaksi dan nominal yang ditampilkan sebelum melakukan konfirmasi atau mengirim bukti.', 'Gunakan menu Pengaturan untuk preferensi tampilan. Perubahan preferensi tidak mengubah data transaksi.', 'Jika data transaksi tidak sesuai, jangan membuat laporan duplikat; catat nomor transaksi/komplen dan hubungi Pusat atau Admin.'] },
  ADMIN_ORDER: { intro: 'Panduan memproses pesanan dan koordinasi operasional', steps: ['Mulai dari Dasbor dan badge notifikasi untuk melihat pekerjaan tertunda.', 'Buka Proses Penjualan untuk memeriksa pesanan yang perlu diproses; cocokkan item, varian, jumlah, dan catatan pesanan.', 'Sebelum menyimpan aksi, pastikan barang dan rincian pesanan benar. Ikuti tombol/status yang tersedia di halaman—jangan mengulang aksi jika status sudah berubah.', 'Buka Komplen untuk membaca laporan user, bukti, dan riwayat tindak lanjut. Berikan respons sesuai informasi faktual pada transaksi.', 'Gunakan Pinjam Barang untuk mencatat peminjaman/pengembalian jika menu tersedia bagi akun Anda; periksa barang, jumlah, dan status sebelum menyimpan.', 'Periksa Pelunasan untuk pekerjaan yang menjadi akses role Anda; cocokkan nomor transaksi, nominal, serta bukti sebelum konfirmasi.', 'Setelah tindakan, kembali ke daftar dan pastikan status terbaru tampil. Jika data sumber keliru atau aksi tidak tersedia, eskalasikan ke Admin/Pusat.'] },
  TCP: { intro: 'Panduan kerja Pusat: tinjau dan tindak lanjuti permintaan user', steps: ['Mulai dari Dasbor; gunakan badge notifikasi untuk menemukan Komplen dan pekerjaan yang menunggu tinjauan.', 'Buka Komplen dan pilih laporan. Cocokkan nomor komplen, transaksi, alasan, foto, serta riwayat agar tidak menilai laporan yang salah.', 'Tulis atau pilih keputusan hanya berdasarkan pemeriksaan bukti dan aturan operasional. Jika perlu bukti tambahan, gunakan tindak lanjut yang tersedia dan jelaskan apa yang perlu dikirim user.', 'Untuk penggantian/komponen, periksa rincian barang dan pengiriman. Isi bukti, jasa, biaya, atau jumlah hanya melalui field yang disediakan dan sesuai fakta.', 'Gunakan aksi cetak untuk menghasilkan dokumen bila dibutuhkan; tindakan cetak sendiri tidak menggantikan pemeriksaan atau konfirmasi yang diwajibkan di halaman.', 'Untuk status yang menunggu tindakan user, biarkan user mengirim konfirmasi melalui akunnya; pantau pembaruan status tanpa mengonfirmasi atas nama user.', 'Setelah tindakan, periksa status, catatan, dan dokumen pada detail laporan. Jika transaksi terkait perlu dikoreksi, koordinasikan dengan Admin.', 'Gunakan menu Pinjam Barang atau Sistem Display hanya untuk permintaan yang terlihat pada akun; cek identitas item dan jumlah sebelum memberi tindak lanjut.'] },
  ADMIN: { intro: 'Panduan pengawasan operasional dan pengelolaan data', steps: ['Mulai dari Dasbor untuk membaca ringkasan; gunakan Analisa dan laporan sesuai kebutuhan pemantauan.', 'Pantau Penjualan dan Proses Penjualan. Tinjau status tertunda dan pastikan tim menindaklanjuti transaksi melalui alur yang tersedia.', 'Di Komplen, tinjau eskalasi, kelengkapan bukti, dan riwayat keputusan. Hindari membuat keputusan di luar kewenangan yang tampil pada akun.', 'Gunakan Data Master, Kategori, Stok, Supplier, dan Pengajuan Stok untuk pekerjaan inventaris/pengadaan yang diizinkan; verifikasi identitas dan jumlah sebelum menyimpan.', 'Periksa Ringkasan Keuangan, Pelunasan, dan Laporan Global untuk mencocokkan angka dan status; buka detail sumber bila ada selisih.', 'Kelola pengaturan operasional seperti Platform, Jasa Pengiriman, Persetujuan, atau Pengaturan hanya jika menu dan aksi tersedia bagi role Anda.', 'Gunakan Riwayat Aktivitas untuk menelusuri perubahan. Catat referensi transaksi saat meminta koreksi, bukan mengulang transaksi.', 'Sebelum meninggalkan pekerjaan, pastikan status akhir pada halaman sesuai tindakan yang sudah dilakukan.'] },
  SUPER_ADMIN: { intro: 'Panduan administrasi menyeluruh dan pengawasan sistem', steps: ['Tinjau Dasbor dan Analisa untuk melihat kondisi operasional; gunakan laporan keuangan untuk validasi, bukan menggantikan pemeriksaan transaksi sumber.', 'Kelola pengguna melalui menu Pengguna: verifikasi akun yang dipilih, tetapkan role sesuai kebutuhan kerja, lalu periksa kembali akses/menu setelah perubahan.', 'Atur Platform, Jasa Pengiriman, Pengaturan, dan Persetujuan melalui form yang sesuai. Periksa dampak pilihan sebelum menyimpan konfigurasi.', 'Pantau Penjualan, Pengajuan Stok, Stok, Pelunasan, dan Komplen melalui daftar serta detail sumber. Gunakan aksi sesuai status, hindari perubahan langsung tanpa konteks.', 'Gunakan Riwayat Aktivitas untuk memeriksa siapa melakukan perubahan dan kapan; simpan nomor referensi saat menindaklanjuti anomali.', 'Untuk Komplen, pastikan catatan, bukti, dan status konsisten; koordinasikan keputusan dengan pihak yang bertanggung jawab pada proses.', 'Jika akun berada dalam mode testing, verifikasi indikator testing terlebih dahulu dan jangan menganggap data simulasi sebagai data produksi.', 'Akhiri sesi dengan memastikan perubahan penting tersimpan dan akses akun tidak ditinggalkan terbuka.'] },
  DEV: { intro: 'Panduan Developer untuk kontrol fitur dan pemeriksaan teknis', steps: ['Pastikan identitas lingkungan dan indikator mode terlebih dahulu sebelum menjalankan pengujian.', 'Gunakan Dev Control untuk memeriksa konfigurasi feature flag; pahami dampak role/fitur sebelum mengubah status.', 'Untuk mereproduksi masalah, catat halaman, role uji, langkah, waktu, serta hasil yang diharapkan dan aktual; gunakan data uji yang ditandai.', 'Uji UI untuk role yang relevan dan pastikan menu/aksi mengikuti feature flag serta izin yang sudah ada.', 'Periksa Riwayat Aktivitas dan log untuk menghubungkan tindakan dengan hasil; jangan gunakan akun operasional untuk uji destruktif.', 'Validasi perubahan frontend/backend melalui tes yang relevan dan periksa hasil build sebelum rilis.', 'Setelah deploy, pastikan commit aktif, proses layanan online, halaman memuat aset baru, dan lakukan hard refresh pada browser uji.', 'Jangan ubah data produksi untuk sekadar membuktikan tampilan; gunakan fixture atau lingkungan pengujian.'] },
};

const menuDescriptions: Record<string, { name: string; detail: string }[]> = {
  USER: [
    { name: 'Dasbor', detail: 'Ringkasan aktivitas dan notifikasi yang perlu diperhatikan. Gunakan sebagai titik awal, lalu buka menu terkait untuk melihat rincian.' },
    { name: 'Sistem Display', detail: 'Melihat atau mengajukan kebutuhan display. Periksa barang, jumlah, dan status permintaan pada detailnya.' },
    { name: 'Komplen', detail: 'Membuat dan memantau laporan masalah transaksi. Pilih transaksi yang tepat, jelaskan kendala, lampirkan bukti, lalu pantau respons dan status.' },
    { name: 'Pelunasan', detail: 'Melihat informasi pelunasan yang ditampilkan bagi akun Anda. Cocokkan transaksi dan nominal sebelum mengirim konfirmasi atau bukti.' },
    { name: 'Pengaturan', detail: 'Mengatur preferensi akun seperti tema atau ukuran tampilan; bukan tempat mengubah transaksi.' },
  ],
  ADMIN_ORDER: [
    { name: 'Dasbor', detail: 'Ringkasan dan notifikasi pekerjaan operasional yang tertunda.' },
    { name: 'Proses Penjualan', detail: 'Daftar pesanan yang membutuhkan tindak lanjut. Buka detail, cocokkan item, varian, jumlah, dan catatan, lalu gunakan aksi sesuai status.' },
    { name: 'Komplen', detail: 'Melihat laporan user terkait transaksi, membaca bukti dan riwayat, lalu merespons melalui aksi yang disediakan.' },
    { name: 'Pinjam Barang', detail: 'Mencatat dan meninjau peminjaman barang jika menu tersedia. Pastikan barang, peminjam, jumlah, dan status pengembalian tepat.' },
    { name: 'Pelunasan', detail: 'Memeriksa transaksi pelunasan yang dapat diakses role ini; teliti nomor transaksi, nominal, dan bukti.' },
  ],
  TCP: [
    { name: 'Dasbor', detail: 'Ringkasan dan pintasan notifikasi, termasuk pekerjaan Komplen yang menunggu perhatian.' },
    { name: 'Komplen', detail: 'Pusat peninjauan laporan. Buka detail untuk memeriksa nomor laporan/transaksi, kronologi, alasan, foto, dan riwayat sebelum memilih tindak lanjut.' },
    { name: 'Proses Penjualan', detail: 'Melihat proses penjualan yang ditampilkan untuk role Pusat. Gunakan detail dan status sebagai konteks saat membantu penanganan.' },
    { name: 'Pinjam Barang', detail: 'Melihat permintaan dan pencatatan peminjaman yang menjadi akses Pusat; cocokkan item dan statusnya.' },
    { name: 'Pengaturan', detail: 'Preferensi tampilan akun, bukan pengaturan status Komplen atau transaksi.' },
  ],
  ADMIN: [
    { name: 'Dasbor & Analisa', detail: 'Dasbor memberi ringkasan operasional; Analisa menyajikan pemantauan agregat. Telusuri transaksi sumber jika menemukan angka yang perlu diperiksa.' },
    { name: 'Data Master', detail: 'Daftar produk/barang yang menjadi referensi inventaris dan transaksi. Periksa nama, kode, varian, dan detail sebelum melakukan perubahan.' },
    { name: 'Kategori', detail: 'Mengelola pengelompokan produk agar data mudah dicari dan dilaporkan.' },
    { name: 'Stok', detail: 'Memantau jumlah dan pergerakan persediaan per barang/varian. Gunakan riwayat pergerakan untuk menelusuri perubahan; pastikan referensi dan kuantitas sebelum koreksi.' },
    { name: 'Pengajuan Stok & Supplier', detail: 'Pengajuan Stok membantu meninjau kebutuhan/pengadaan; Supplier menyimpan data pemasok. Cocokkan barang, jumlah, pemasok, dan status pengajuan.' },
    { name: 'Penjualan & Proses Penjualan', detail: 'Penjualan untuk melihat catatan transaksi; Proses Penjualan untuk meninjau pekerjaan yang masih berjalan.' },
    { name: 'Komplen', detail: 'Meninjau laporan dan tindak lanjut, bukti, serta status yang berhubungan dengan penjualan.' },
    { name: 'Ringkasan Keuangan, Pelunasan & Laporan', detail: 'Membaca ringkasan keuangan, memantau pelunasan, dan membuka laporan yang tersedia. Verifikasi selisih pada transaksi sumber.' },
    { name: 'Persetujuan & Riwayat Aktivitas', detail: 'Persetujuan menampilkan permintaan yang butuh keputusan; Riwayat Aktivitas membantu menelusuri aksi yang sudah tercatat.' },
  ],
  SUPER_ADMIN: [
    { name: 'Dasbor, Analisa & Laporan', detail: 'Memantau ringkasan lintas area dan menelusuri laporan. Angka agregat adalah petunjuk; buka catatan sumber untuk investigasi.' },
    { name: 'Data Master, Kategori & Stok', detail: 'Mengelola referensi produk dan kategori serta memantau persediaan/pergerakannya. Identifikasi barang dan varian secara tepat sebelum perubahan stok.' },
    { name: 'Pengajuan Stok & Supplier', detail: 'Meninjau proses pengadaan serta referensi pemasok, jumlah, status, dan keterkaitan barang.' },
    { name: 'Penjualan & Proses Penjualan', detail: 'Membedakan catatan transaksi dengan antrean proses. Gunakan detail dan riwayat untuk menindaklanjuti kendala.' },
    { name: 'Komplen', detail: 'Memantau penanganan laporan dari bukti awal hingga status terkini, termasuk catatan tindak lanjut dan dokumen.' },
    { name: 'Keuangan', detail: 'Ringkasan Keuangan, Pelunasan, Buku Penjualan/Biaya/Bank, dan Laporan Global menyajikan sudut pandang laporan yang berbeda; telusuri sumber transaksi saat rekonsiliasi.' },
    { name: 'Pengguna & Sistem', detail: 'Pengguna untuk pengelolaan akun/role; Platform, Jasa Pengiriman, Pengaturan, dan Persetujuan untuk konfigurasi atau proses yang tersedia.' },
    { name: 'Riwayat Aktivitas', detail: 'Menelusuri aktivitas yang tercatat, waktu, dan pelaku sebagai konteks pemeriksaan perubahan.' },
  ],
  DEV: [
    { name: 'Dev Control', detail: 'Memeriksa kontrol fitur/feature flag dan ketersediaannya. Pahami role sasaran serta konsekuensi perubahan konfigurasi.' },
    { name: 'Dasbor & menu operasional', detail: 'Membuka halaman yang perlu diuji untuk memverifikasi tampilan dan perilaku per role; gunakan skenario/data uji yang ditandai.' },
    { name: 'Stok', detail: 'Untuk pemeriksaan UI, validasi tampilan jumlah, varian, filter, paginasi, dan riwayat pergerakan dengan data uji; jangan gunakan koreksi stok operasional sebagai tes.' },
    { name: 'Riwayat Aktivitas & log', detail: 'Mencocokkan aksi uji dengan jejak yang tercatat dan log aplikasi saat menelusuri masalah.' },
  ],
};

export function RoleGuide() {
  const [open, setOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const role = user?.isTestingMode ? (user.originalRole || 'SUPER_ADMIN') : user?.role;
  const guide = guides[String(role || '').toUpperCase()] || guides.USER;
  const menus = menuDescriptions[String(role || '').toUpperCase()] || menuDescriptions.USER;

  return <>
    <Button variant="ghost" size="icon" aria-label="Buka panduan sesuai role" title="Panduan" className="h-11 w-11 shrink-0" onClick={() => setOpen(true)}>
      <BookOpen className="h-5 w-5" />
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[min(84dvh,52rem)] overflow-y-auto sm:max-w-4xl lg:max-w-5xl">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>Panduan MyLuna</DialogTitle>
          <DialogDescription>{guide.intro} · {String(role || 'USER').replaceAll('_', ' ')}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Ikuti langkah sesuai pekerjaan dan menu yang tersedia pada akun. Nama menu atau tombol dapat berbeda jika akses fitur akun dibatasi.</p>
        <section className="grid gap-3" aria-label="Penjelasan menu">
          <h3 className="text-sm font-semibold">Fungsi menu untuk role Anda</h3>
          {menus.map((menu) => <article key={menu.name} className="rounded-lg border border-border bg-card p-3">
            <h4 className="text-sm font-semibold text-card-foreground">{menu.name}</h4>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{menu.detail}</p>
          </article>)}
        </section>
        <ol className="grid gap-3">
          {guide.steps.map((step, index) => <li key={step} className="flex gap-3 rounded-lg border border-border bg-card p-3 text-sm leading-6 text-card-foreground">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground" aria-hidden="true"><CheckCircle2 className="h-4 w-4" /></span>
            <span><span className="font-semibold">{index + 1}.</span> {step}</span>
          </li>)}
        </ol>
      </DialogContent>
    </Dialog>
  </>;
}
