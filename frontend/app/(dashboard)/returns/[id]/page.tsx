'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/stores/auth';
import {
  usePermanentReturnDeleteImpact,
  usePermanentlyDeleteReturn,
  useReceiveReturn,
  useReturn,
  useRefundReturn,
  useReviewReturn,
} from '@/lib/hooks/useReturns';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  getSaleReturnStatusBadgeClass,
  getSaleReturnStatusLabel,
} from '@/lib/constants/workflowStatus';
import { PreviewableImage } from '@/components/ui/previewable-image';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { SaleReturnStatus } from '@/types';
import { isUserLikeRole } from '@/lib/utils/roles';

function statusLabel(status: SaleReturnStatus) {
  return getSaleReturnStatusLabel(status);
}

function statusClass(status: SaleReturnStatus) {
  return getSaleReturnStatusBadgeClass(status);
}

function statusDescription(status: string, isUser: boolean) {
  switch (status) {
    case 'PENDING_REVIEW':
      return isUser
        ? 'Tim sedang memeriksa pengajuan retur Anda.'
        : 'Pengajuan baru masuk dan perlu keputusan review.';
    case 'WAITING_ITEM_RETURN':
      return isUser
        ? 'Pengajuan disetujui. Barang perlu sampai kembali ke tim terlebih dahulu.'
        : 'Retur sudah disetujui dan menunggu barang diterima secara fisik.';
    case 'ITEM_RECEIVED':
      return isUser
        ? 'Barang sudah diterima tim dan sedang diperiksa kondisinya.'
        : 'Barang sudah diterima dan menunggu keputusan inspeksi.';
    case 'REJECTED':
      return isUser
        ? 'Pengajuan retur tidak dapat dilanjutkan.'
        : 'Retur sudah ditolak dan tidak akan diproses lebih lanjut.';
    case 'RESTOCKED':
      return isUser
        ? 'Barang retur dinyatakan layak dan sudah diterima kembali.'
        : 'Barang hasil retur sudah masuk kembali ke stok.';
    case 'DAMAGED':
      return isUser
        ? 'Barang diterima, tetapi dinyatakan tidak layak pakai.'
        : 'Barang retur dinyatakan rusak dan dicatat sebagai dampak kerugian.';
    case 'RESENT':
      return isUser
        ? 'Barang pengganti sudah diproses untuk dikirim ulang.'
        : 'Barang pengganti sudah diproses untuk pengiriman ulang.';
    case 'COMPLETED':
      return isUser ? 'Seluruh proses retur sudah selesai.' : 'Proses retur selesai.';
    default:
      return '';
  }
}

function progressLabel(status: string) {
  switch (status) {
    case 'PENDING_REVIEW':
      return '1 dari 4 langkah selesai';
    case 'WAITING_ITEM_RETURN':
      return '2 dari 4 langkah selesai';
    case 'ITEM_RECEIVED':
      return '3 dari 4 langkah selesai';
    case 'RESTOCKED':
    case 'DAMAGED':
    case 'RESENT':
    case 'COMPLETED':
      return '4 dari 4 langkah selesai';
    case 'REJECTED':
      return 'Proses berhenti di tahap review';
    default:
      return '';
  }
}

export default function ReturnDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const role = user?.isTestingMode ? 'SUPER_ADMIN' : user?.role;
  const canProcess = role === 'TCP' || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'DEV';
  const isUser = isUserLikeRole(role);

  const returnQuery = useReturn(params.id);
  const reviewMutation = useReviewReturn();
  const receiveMutation = useReceiveReturn();
  const refundMutation = useRefundReturn();
  const deleteImpactQuery = usePermanentReturnDeleteImpact(params.id, { enabled: role === 'DEV' });
  const deleteMutation = usePermanentlyDeleteReturn();

  const returnData = returnQuery.data?.data;
  const returnItems = returnData?.items || [];

  const [rejectionReason, setRejectionReason] = useState('');
  const [receivedPhotos, setReceivedPhotos] = useState<File[]>([]);
  const [refundPaymentMethod, setRefundPaymentMethod] = useState<'CASH' | 'BANK' | 'PLATFORM'>('BANK');
  const [refundReference, setRefundReference] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const deleteImpact = deleteImpactQuery.data?.data;
  if (returnQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Memuat detail retur...
      </div>
    );
  }

  if (!returnData) {
    return (
      <div className="space-y-6">
        <Breadcrumbs items={[{ label: 'Retur', href: '/returns' }, { label: 'Detail' }]} />
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Data retur tidak ditemukan.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Retur', href: '/returns' }, { label: returnData.returnNumber }]} />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold">{returnData.returnNumber}</h1>
          <p className="mt-1 text-muted-foreground">
            Pesanan {returnData.sale?.saleNumber || '-'} • {returnData.sale?.customerName || '-'}
          </p>
        </div>
        <Button variant="outline" onClick={() => router.push('/returns')}>
          Kembali
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isUser ? 'Status Retur Anda' : 'Ringkasan Retur'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Status:{' '}
            <Badge variant="outline" className={statusClass(returnData.status)}>
              {statusLabel(returnData.status)}
            </Badge>
          </p>
          <p className="text-muted-foreground">{statusDescription(returnData.status, isUser)}</p>
          <p className="text-xs text-muted-foreground">{progressLabel(returnData.status)}</p>
          <p>Alasan: {returnData.reason}</p>
          <p>Tanggal Pengajuan: {new Date(returnData.requestDate).toLocaleDateString('id-ID')}</p>
          <p>Alamat Retur: <strong>{returnData.returnAddress === 'PUSAT' ? 'Pusat' : returnData.returnAddress === 'BSB' ? 'BSB' : 'Belum ditentukan (retur lama)'}</strong></p>
          {returnData.returnAddress === 'PUSAT' && returnData.arrivalDeadlineAt && (
            <p className={returnData.status === 'WAITING_ITEM_RETURN' && Date.now() > new Date(returnData.arrivalDeadlineAt).getTime() ? 'font-medium text-red-600' : 'text-muted-foreground'}>
              Batas konfirmasi penerimaan oleh TCP: {new Date(returnData.arrivalDeadlineAt).toLocaleString('id-ID')}
              {returnData.status === 'WAITING_ITEM_RETURN' && Date.now() > new Date(returnData.arrivalDeadlineAt).getTime() ? ' • Terlewat' : ''}
            </p>
          )}
          {returnData.rejectionReason && <p>Alasan Ditolak: {returnData.rejectionReason}</p>}
          {returnData.inspectionDecision && !isUser && <p>Keputusan Akhir: {returnData.inspectionDecision}</p>}
          {returnData.inspectionNotes && <p>Catatan Inspeksi: {returnData.inspectionNotes}</p>}
          {returnData.status === 'DAMAGED' && (
            <div className="mt-3 space-y-1 border-t pt-3">
              <p>Nilai kredit retur: <strong>Rp {Number(returnData.returnCreditAmount || 0).toLocaleString('id-ID')}</strong></p>
              <p>Kredit untuk piutang: <strong>Rp {Number(returnData.receivableCreditAmount || 0).toLocaleString('id-ID')}</strong></p>
              <p>Refund yang harus dibayar: <strong>Rp {Number(returnData.refundDueAmount || 0).toLocaleString('id-ID')}</strong></p>
              <p>Status refund: <strong>{returnData.refundStatus === 'REFUNDED' ? 'Sudah dibayar' : returnData.refundStatus === 'PENDING' ? 'Menunggu pembayaran' : 'Tidak ada refund'}</strong></p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Item Retur</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {returnItems.map((item) => (
            <div key={item.id} className="rounded-md border p-3 text-sm">
              <p className="font-medium">{item.product?.name || item.productId}</p>
              <p className="text-muted-foreground">
                Qty jual: {item.qtySold} • Qty retur: {item.qtyRequested}
                {item.variantName ? ` • Varian: ${item.variantName}` : ''}
              </p>
              {returnData.status === 'DAMAGED' && (
                <p className="mt-1 text-muted-foreground">
                  Qty diterima: {item.qtyReceived ?? 0} • Qty dicatat tidak layak jual: {item.qtyWrittenOff ?? 0}
                </p>
              )}
              {returnData.status === 'RESENT' && (
                <p className="mt-1 text-muted-foreground">
                  Qty barang retur diterima: {item.qtyReceived ?? 0} • Qty barang pengganti: {item.replacementQty ?? 0}
                </p>
              )}
              {item.replacementProduct && (
                <p className="text-muted-foreground">
                  Pengganti: {item.replacementProduct.name} • Qty {item.replacementQty}
                </p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {(returnData.evidencePhotos || []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{isUser ? 'Foto Bukti yang Anda Kirim' : 'Foto Bukti User'}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {(returnData.evidencePhotos || []).map((photo) => (
              <PreviewableImage key={photo} src={photo} alt="Bukti retur" className="h-28 w-28" />
            ))}
          </CardContent>
        </Card>
      )}

      {canProcess && returnData.status === 'PENDING_REVIEW' && (
        <Card>
          <CardHeader>
            <CardTitle>Review Tim</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Alasan Penolakan</Label>
              <Textarea
                rows={3}
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                placeholder="Isi jika ingin menolak retur"
              />
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => reviewMutation.mutate({ id: returnData.id, data: { action: 'APPROVE' } })}
                disabled={reviewMutation.isPending}
              >
                Setujui Pengajuan
              </Button>
              <Button
                variant="destructive"
                onClick={() =>
                  reviewMutation.mutate({
                    id: returnData.id,
                    data: { action: 'REJECT', rejectionReason },
                  })
                }
                disabled={reviewMutation.isPending || rejectionReason.trim().length < 5}
              >
                Tolak Pengajuan
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {canProcess && returnData.status === 'WAITING_ITEM_RETURN' && (
        <Card>
          <CardHeader>
            <CardTitle>Konfirmasi Barang Sudah Sampai{returnData.returnAddress === 'PUSAT' ? ' — Pusat (TCP)' : ''}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Foto Barang Diterima</Label>
              <Input
                type="file"
                multiple
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={(event) => setReceivedPhotos(Array.from(event.target.files || []))}
              />
            </div>
            <Button
              onClick={() => {
                const formData = new FormData();
                receivedPhotos.forEach((photo) => formData.append('receivedPhotos', photo));
                receiveMutation.mutate({ id: returnData.id, data: formData });
              }}
              disabled={receiveMutation.isPending}
            >
              Tandai Barang Sudah Diterima
            </Button>
          </CardContent>
        </Card>
      )}

      {canProcess && returnData.status === 'ITEM_RECEIVED' && (
        <Card>
          <CardHeader>
            <CardTitle>Keputusan Setelah Pengecekan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Barang retur selalu dicatat tidak layak jual dan tidak akan ditambahkan ke stok jual. Lanjutkan untuk mencatat kuantitas barang yang dihapuskan.
            </p>
            <Button onClick={() => router.push(`/returns/${returnData.id}/inspection`)}>
              Lanjut Inspeksi Retur
            </Button>
          </CardContent>
        </Card>
      )}

      {role === 'DEV' && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Area Developer — Penghapusan Permanen
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Menghapus data proses retur agar item penjualan dapat diajukan kembali. Data penjualan sumber dan audit penghapusan tetap disimpan.
            </p>
            {deleteImpactQuery.isLoading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Memeriksa dampak penghapusan…</p>
            ) : deleteImpact ? (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p>Yang akan dihapus: <strong>{deleteImpact.items} item</strong>, <strong>{deleteImpact.ticket} tiket</strong>, <strong>{deleteImpact.messages} pesan</strong>, <strong>{deleteImpact.participants} peserta</strong>, dan <strong>{deleteImpact.executions} eksekusi</strong>.</p>
                <p className="text-muted-foreground">Penjualan, data komplen sumber, riwayat stok/biaya, serta log audit tidak ikut dihapus. Jika retur berasal dari komplen, tautannya dilepas dan komplen dibuka kembali untuk tindak lanjut.</p>
                {deleteImpact.blockers.length > 0 && (
                  <div className="space-y-1 text-destructive">
                    <p className="font-medium">Penghapusan diblokir karena ada efek transaksi:</p>
                    {deleteImpact.blockers.map((blocker) => <p key={blocker}>• {blocker}</p>)}
                    {!!deleteImpact.stockMovements.length && <p>Pergerakan stok tertaut: {deleteImpact.stockMovements.map((movement) => `${movement.reference} (${movement.type} ${movement.quantity})`).join(', ')}</p>}
                    {!!deleteImpact.expenses.length && <p>Biaya tertaut: {deleteImpact.expenses.map((expense) => `${expense.description} — Rp ${expense.amount.toLocaleString('id-ID')}`).join('; ')}</p>}
                  </div>
                )}
                {deleteImpact.canDelete && <p className="font-medium text-emerald-700">Tidak ditemukan pergerakan stok atau biaya tertaut. Penghapusan dapat dilanjutkan.</p>}
              </div>
            ) : (
              <p className="text-sm text-destructive">Dampak penghapusan belum dapat dimuat. Muat ulang halaman untuk mencoba kembali.</p>
            )}
            <Button variant="destructive" disabled={!deleteImpact?.canDelete || deleteImpactQuery.isLoading} onClick={() => setDeleteDialogOpen(true)}>
              <Trash2 className="mr-2 h-4 w-4" /> Hapus seluruh data proses retur
            </Button>
          </CardContent>
        </Card>
      )}

      {role === 'DEV' && (
        <Dialog open={deleteDialogOpen} onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) { setDeleteConfirmation(''); setDeleteReason(''); }
        }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-destructive">Hapus permanen {returnData.returnNumber}?</DialogTitle>
              <DialogDescription>
                Data retur, item, tiket, pesan, peserta, dan eksekusi akan dihapus dalam satu transaksi. Penjualan asal dan log audit tetap ada. Tindakan ini tidak dapat dibatalkan.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Ketik nomor retur untuk konfirmasi</Label>
                <Input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} placeholder={returnData.returnNumber} autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label>Alasan penghapusan (min. 10 karakter)</Label>
                <Textarea rows={3} value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)} placeholder="Contoh: data retur duplikat dan akan diajukan ulang dengan item yang benar." />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>Batal</Button>
              <Button variant="destructive" disabled={deleteMutation.isPending || !deleteImpact?.canDelete || deleteConfirmation.trim() !== returnData.returnNumber || deleteReason.trim().length < 10} onClick={() => deleteMutation.mutate({ id: returnData.id, data: { confirmReturnNumber: deleteConfirmation.trim(), reason: deleteReason.trim() } }, { onSuccess: () => router.replace('/returns') })}>
                {deleteMutation.isPending ? 'Menghapus…' : 'Konfirmasi hapus permanen'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {(role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'DEV') &&
        returnData.status === 'DAMAGED' && returnData.refundStatus === 'PENDING' && (
          <Card>
            <CardHeader><CardTitle>Catat Pembayaran Refund</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Pembayaran hanya dicatat setelah uang benar-benar dikirim. Nominal: <strong>Rp {Number(returnData.refundDueAmount || 0).toLocaleString('id-ID')}</strong>.
              </p>
              <div className="space-y-2">
                <Label>Metode pembayaran</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={refundPaymentMethod} onChange={(event) => setRefundPaymentMethod(event.target.value as typeof refundPaymentMethod)}>
                  <option value="BANK">Transfer bank</option>
                  <option value="CASH">Tunai</option>
                  <option value="PLATFORM">Saldo / platform</option>
                </select>
              </div>
              <div className="space-y-2"><Label>Referensi transaksi</Label><Input value={refundReference} onChange={(event) => setRefundReference(event.target.value)} placeholder="Nomor referensi transfer / payout" /></div>
              <div className="space-y-2"><Label>Catatan</Label><Textarea rows={2} value={refundNotes} onChange={(event) => setRefundNotes(event.target.value)} placeholder="Opsional" /></div>
              <Button disabled={refundMutation.isPending || (refundPaymentMethod !== 'CASH' && refundReference.trim().length < 3) || (refundPaymentMethod === 'CASH' && refundNotes.trim().length < 3)} onClick={() => refundMutation.mutate({ id: returnData.id, data: { paymentMethod: refundPaymentMethod, reference: refundReference.trim() || undefined, notes: refundNotes.trim() || undefined } })}>
                {refundMutation.isPending ? 'Menyimpan...' : 'Konfirmasi Refund Sudah Dibayar'}
              </Button>
            </CardContent>
          </Card>
        )}
    </div>
  );
}
