'use client';

import { useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthStore } from '@/lib/stores/auth';

const guides: Record<string, { intro: string; steps: string[] }> = {
  USER: { intro: 'Panduan kerja akun User', steps: ['Pilih menu yang dibutuhkan dari navigasi samping.', 'Periksa data dan status sebelum mengirim atau mengonfirmasi.', 'Buka notifikasi untuk melihat tindak lanjut yang memerlukan perhatian.', 'Hubungi Pusat/Admin bila informasi perlu dikoreksi.'] },
  ADMIN_ORDER: { intro: 'Panduan kerja Admin Order', steps: ['Buka penjualan untuk memeriksa pesanan masuk.', 'Validasi rincian pesanan dan ketersediaan barang.', 'Proses pesanan melalui aksi yang tersedia pada halaman.', 'Pantau status transaksi dan tindak lanjut dari daftar terkait.'] },
  TCP: { intro: 'Panduan kerja Pusat', steps: ['Buka menu yang perlu ditinjau, seperti Komplain atau permintaan terkait.', 'Periksa informasi dan bukti yang disertakan user.', 'Gunakan aksi yang tersedia untuk mencetak atau memberi tindak lanjut.', 'Pantau status setelah tindakan tercatat.'] },
  ADMIN: { intro: 'Panduan kerja Admin', steps: ['Pantau ringkasan dan aktivitas operasional.', 'Kelola data melalui menu yang tersedia untuk role Anda.', 'Periksa laporan dan status transaksi secara berkala.', 'Gunakan Pengaturan untuk preferensi akun dan aplikasi.'] },
  SUPER_ADMIN: { intro: 'Panduan kerja Super Admin', steps: ['Pantau kondisi operasional melalui dashboard.', 'Kelola pengguna, role, dan konfigurasi melalui menu Sistem.', 'Tinjau aktivitas untuk membantu audit perubahan.', 'Uji perubahan pada lingkungan yang sesuai sebelum digunakan.'] },
  DEV: { intro: 'Panduan kerja Developer', steps: ['Gunakan menu Developer untuk alat diagnostik dan pengembangan.', 'Periksa mode dan lingkungan aktif sebelum melakukan pengujian.', 'Validasi perubahan tanpa mencampur data uji dengan data operasional.', 'Pantau aktivitas dan log untuk menelusuri hasil pengujian.'] },
};

export function RoleGuide() {
  const [open, setOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const role = user?.isTestingMode ? (user.originalRole || 'SUPER_ADMIN') : user?.role;
  const guide = guides[String(role || '').toUpperCase()] || guides.USER;

  return <>
    <Button variant="ghost" size="icon" aria-label="Buka panduan sesuai role" title="Panduan" className="h-11 w-11 shrink-0" onClick={() => setOpen(true)}>
      <BookOpen className="h-5 w-5" />
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[min(80dvh,42rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>Panduan MyLuna</DialogTitle>
          <DialogDescription>{guide.intro} · {String(role || 'USER').replaceAll('_', ' ')}</DialogDescription>
        </DialogHeader>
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
