
'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, FileText, History, Loader2, PackageOpen, Printer, RefreshCcw, Search, Trash2, Truck, XCircle } from 'lucide-react';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PreviewableImage } from '@/components/ui/previewable-image';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/hooks/useAuth';
import { useCreateDisplayRequest, useCreateDisplayReturn, useDeleteDisplayRequest, useDisplayMovements, useDisplayProducts, useDisplayRequests, useDisplayReturnableProducts, useDisplayReturns, useDisplaySummary, useReviewDisplayRequest, useReviewDisplayRequestsBulk, useUpdateDisplayReturnStatus } from '@/lib/hooks/useDisplay';
import type { DisplayProduct, DisplayRequestStatus, DisplayReturn, DisplayReturnStatus } from '@/types';
import { ExportExcelButton } from '@/components/ui/export-excel-button';
import { displayApi } from '@/lib/api/display';

type DisplayTab = 'products' | 'requests' | 'returns' | 'letter' | 'history';
type DisplayFilter = 'all' | 'ready-to-sell' | 'has-display';

const requestStatusOptions: Array<{ value: 'all' | DisplayRequestStatus; label: string }> = [
  { value: 'all', label: 'Semua Pengajuan' },
  { value: 'PENDING', label: 'Menunggu Review' },
  { value: 'APPROVED', label: 'Disetujui' },
  { value: 'REJECTED', label: 'Ditolak' },
];

function statusLabel(status: string) {
  const map: Record<string, string> = {
    DISPLAYED: 'Sedang Display', STORED: 'Slot Kosong', MAINTENANCE: 'Dalam Retur/Perawatan', DAMAGED: 'Rusak', ARCHIVED: 'Arsip', GOOD: 'Baik', MINOR_DAMAGE: 'Lecet Ringan',
    PENDING: 'Menunggu Review', APPROVED: 'Disetujui', REJECTED: 'Ditolak', STOCK_IN: 'Pakai Slot Display', STOCK_OUT: 'Kosongkan Slot Display', ADJUSTMENT: 'Atur Slot Display', IN: 'Masuk Display', OUT: 'Keluar Display',
    READY_TO_SEND: 'Siap Dikirim', SENT: 'Dikirim', RECEIVED: 'Diterima', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan', DRAFT: 'Draft',
  };
  return map[status] || status;
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    DISPLAYED: 'bg-green-100 text-green-800 border-green-200', STORED: 'bg-slate-100 text-slate-700 border-slate-200', MAINTENANCE: 'bg-yellow-100 text-yellow-800 border-yellow-200', DAMAGED: 'bg-red-100 text-red-800 border-red-200',
    PENDING: 'bg-yellow-100 text-yellow-800 border-yellow-200', APPROVED: 'bg-green-100 text-green-800 border-green-200', REJECTED: 'bg-red-100 text-red-800 border-red-200', READY_TO_SEND: 'bg-blue-100 text-blue-800 border-blue-200', SENT: 'bg-indigo-100 text-indigo-800 border-indigo-200', RECEIVED: 'bg-purple-100 text-purple-800 border-purple-200', COMPLETED: 'bg-green-100 text-green-800 border-green-200', CANCELLED: 'bg-red-100 text-red-800 border-red-200', IN: 'bg-green-100 text-green-800 border-green-200', OUT: 'bg-red-100 text-red-800 border-red-200', ADJUSTMENT: 'bg-blue-100 text-blue-800 border-blue-200',
  };
  return <Badge variant="outline" className={cn('whitespace-nowrap text-xs', map[status])}>{statusLabel(status)}</Badge>;
}

function shortDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function roleLabel(role?: string) {
  if (role === 'USER') return 'USER - Pengajuan';
  if (role === 'ADMIN_ORDER') return 'Admin Order - Pengajuan';
  if (role === 'ADMIN') return 'ADMIN - Review';
  if (role === 'DEV') return 'DEV - Kontrol Penuh';
  return 'SUPER ADMIN - Kontrol Penuh';
}

export default function DisplaySystemPage() {
  const { user } = useAuth();
  const role = user?.isTestingMode ? 'SUPER_ADMIN' : user?.role;
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'DEV';
  const isAdminOrder = role === 'ADMIN_ORDER';
  const isDev = role === 'DEV';
  const [activeTab, setActiveTab] = useState<DisplayTab>('products');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [requestStatusFilter, setRequestStatusFilter] = useState('');
  const [selectedReturnId, setSelectedReturnId] = useState('');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [displayFilter, setDisplayFilter] = useState<DisplayFilter>('all');
  const [productPage, setProductPage] = useState(1);
  const [productLimit, setProductLimit] = useState(200);

  const summary = useDisplaySummary();
  const products = useDisplayProducts({ page: productPage, limit: productLimit, search: search || undefined, scope: displayFilter });
  const returnableProducts = useDisplayReturnableProducts();
  const requests = useDisplayRequests({ status: requestStatusFilter || undefined });
  const returns = useDisplayReturns();
  const movements = useDisplayMovements({ limit: 100 });
  const createRequest = useCreateDisplayRequest();
  const reviewRequest = useReviewDisplayRequest();
  const deleteRequest = useDeleteDisplayRequest();
  const reviewRequestsBulk = useReviewDisplayRequestsBulk();
  const createReturn = useCreateDisplayReturn();
  const updateReturnStatus = useUpdateDisplayReturnStatus();

  const productRows = products.data?.data?.products ?? [];
  const productPagination = products.data?.data?.pagination ?? { total: 0, page: productPage, limit: productLimit, totalPages: 1 };
  const returnableRows = returnableProducts.data?.data ?? [];
  const requestRows = requests.data?.data ?? [];
  const returnRows = returns.data?.data ?? [];
  const movementRows = movements.data?.data ?? [];
  const loadAllDisplayProducts = async () => {
    const params = { page: 1, limit: 500, search: search || undefined, scope: displayFilter };
    const first = await displayApi.getProducts(params);
    const rows = [...(first.data?.products || [])];
    for (let current = 2; current <= (first.data?.pagination?.totalPages || 1); current += 1) {
      const next = await displayApi.getProducts({ ...params, page: current });
      rows.push(...(next.data?.products || []));
    }
    return rows.map((product) => ({ sku: product.sku, name: product.name, unit: product.unit, salesStock: Number(product.salesStock || 0), displayStock: Number(product.displayUsed ?? product.stock ?? 0), available: Number(product.displayAvailable || 0), status: product.isDiscontinued ? 'Tidak aktif' : 'Aktif' }));
  };
  const displayExport: { title: string; fileName: string; isLoading: boolean; data: any[]; columns: any[] } = (() => {
    if (activeTab === 'products') return {
      title: 'Data Produk Display', fileName: 'data-produk-display', isLoading: products.isLoading,
      data: productRows.map((product) => ({ sku: product.sku, name: product.name, unit: product.unit, salesStock: Number(product.salesStock || 0), displayStock: Number(product.displayUsed ?? product.stock ?? 0), available: Number(product.displayAvailable || 0), status: product.isDiscontinued ? 'Tidak aktif' : 'Aktif' })),
      columns: [{ header: 'SKU', key: 'sku', width: 22 }, { header: 'Produk', key: 'name', width: 34 }, { header: 'Satuan', key: 'unit', width: 14 }, { header: 'Stok Jual', key: 'salesStock', format: 'number', width: 16 }, { header: 'Slot Terpakai', key: 'displayStock', format: 'number', width: 18 }, { header: 'Slot Tersedia', key: 'available', format: 'number', width: 18 }, { header: 'Status', key: 'status', width: 18 }],
    };
    if (activeTab === 'requests') return {
      title: 'Pengajuan Sistem Display', fileName: 'pengajuan-display', isLoading: requests.isLoading,
      data: requestRows.map((request) => ({ number: request.requestNumber || request.id, date: request.createdAt, product: request.product?.name || '-', type: statusLabel(request.type), quantity: request.quantity, requester: request.requester?.fullName || '-', status: statusLabel(request.status), reason: request.reason })),
      columns: [{ header: 'No. Pengajuan', key: 'number', width: 24 }, { header: 'Tanggal', key: 'date', format: 'date', width: 22 }, { header: 'Produk', key: 'product', width: 34 }, { header: 'Jenis', key: 'type', width: 22 }, { header: 'Jumlah', key: 'quantity', format: 'number', width: 14 }, { header: 'Pemohon', key: 'requester', width: 24 }, { header: 'Status', key: 'status', width: 18 }, { header: 'Alasan', key: 'reason', width: 42 }],
    };
    if (activeTab === 'returns') return {
      title: 'Retur Display', fileName: 'retur-display', isLoading: returns.isLoading,
      data: returnRows.map((item) => ({ number: item.letterNumber, date: item.letterDate, recipient: item.recipientName, address: item.recipientAddress, products: item.items?.map((row) => row.productNameSnapshot).join(', ') || '-', status: statusLabel(item.status), carriedBy: item.carriedBy || '-', notes: item.notes || '-' })),
      columns: [{ header: 'No. Surat', key: 'number', width: 24 }, { header: 'Tanggal', key: 'date', format: 'date', width: 22 }, { header: 'Penerima', key: 'recipient', width: 26 }, { header: 'Alamat', key: 'address', width: 42 }, { header: 'Produk', key: 'products', width: 42 }, { header: 'Status', key: 'status', width: 18 }, { header: 'Dibawa Oleh', key: 'carriedBy', width: 24 }, { header: 'Catatan', key: 'notes', width: 36 }],
    };
    return {
      title: 'Riwayat Slot Display', fileName: 'riwayat-slot-display', isLoading: movements.isLoading,
      data: movementRows.map((movement) => ({ date: movement.createdAt, product: movement.product?.sourceProduct?.name || movement.product?.name || '-', type: statusLabel(movement.type), before: movement.stockBefore, after: movement.stockAfter, notes: movement.notes || '-' })),
      columns: [{ header: 'Tanggal', key: 'date', format: 'date', width: 22 }, { header: 'Produk', key: 'product', width: 34 }, { header: 'Jenis Pergerakan', key: 'type', width: 24 }, { header: 'Sebelum', key: 'before', format: 'number', width: 16 }, { header: 'Sesudah', key: 'after', format: 'number', width: 16 }, { header: 'Catatan', key: 'notes', width: 42 }],
    };
  })();
  const selectedReturn = useMemo(() => returnRows.find((item) => item.id === selectedReturnId) ?? returnRows[0], [returnRows, selectedReturnId]);
  const [requestForm, setRequestForm] = useState({ productId: '', type: 'STOCK_IN', reason: '', notes: '' });
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [returnForm, setReturnForm] = useState({ displayProductId: '', recipientName: '', recipientAddress: '', carriedBy: '', condition: 'Perlu dicek', reason: '', notes: '' });

  const pendingRequestCount = requestRows.filter((request) => request.status === 'PENDING').length;
  const activeReturnCount = returnRows.filter((item) => !['COMPLETED', 'CANCELLED'].includes(item.status)).length;
  const totalProductCount = products.data?.data?.pagination?.total ?? productRows.length;
  const readyToSellCount = summary.data?.data?.readyToSellProducts ?? productRows.filter((product) => product.isActive && Number(product.salesStock ?? 0) > 0).length;
  const activeDisplayCount = summary.data?.data?.activeSlots ?? productRows.filter((product) => (product.displayUsed ?? product.stock) > 0).length;
  const tabs: Array<{ key: DisplayTab; label: string; icon: typeof PackageOpen; count?: number; visible?: boolean }> = [
    { key: 'products', label: isAdmin ? 'Cek Produk' : 'Pilih Produk', icon: PackageOpen, count: totalProductCount, visible: true },
    { key: 'requests', label: isAdmin ? 'Perlu Diproses' : isAdminOrder ? 'Semua Pengajuan' : 'Pengajuan Saya', icon: ClipboardList, count: pendingRequestCount, visible: true },
    { key: 'returns', label: 'Retur Display', icon: Truck, count: activeReturnCount, visible: true },
    { key: 'letter', label: 'Cetak Surat Jalan', icon: FileText, count: returnRows.length, visible: true },
    { key: 'history', label: 'Riwayat', icon: History, count: movementRows.length, visible: true },
  ];

  useEffect(() => {
    setProductPage(1);
  }, [search, displayFilter]);

  const applySearch = () => setSearch(searchInput.trim());
  const submitRequest = () => {
    const ids = selectedProductIds.length > 0 ? selectedProductIds : requestForm.productId ? [requestForm.productId] : [];
    if (ids.length === 0) return;
    createRequest.mutate({
      productId: ids[0],
      type: requestForm.type as 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT',
      quantity: 1,
      reason: requestForm.reason,
      destination: 'Admin',
      requesterName: user?.fullName || user?.username || '',
      notes: requestForm.notes,
      items: ids.map((productId) => ({ productId, type: requestForm.type as 'STOCK_IN' | 'STOCK_OUT', quantity: 1, reason: requestForm.reason })),
    }, { onSuccess: () => { setRequestForm({ productId: '', type: 'STOCK_IN', reason: '', notes: '' }); setSelectedProductIds([]); setShowRequestForm(false); setActiveTab('requests'); } });
  };
  const submitReturn = () => {
    const product = returnableRows.find((row) => row.id === returnForm.displayProductId);
    if (!product?.id) return;
    createReturn.mutate({ recipientName: returnForm.recipientName, recipientAddress: returnForm.recipientAddress, carriedBy: returnForm.carriedBy, notes: returnForm.notes, items: [{ displayProductId: product.id, quantity: 1, condition: returnForm.condition, reason: returnForm.reason, notes: returnForm.notes }] }, { onSuccess: (response) => { setReturnForm({ displayProductId: '', recipientName: '', recipientAddress: '', carriedBy: '', condition: 'Perlu dicek', reason: '', notes: '' }); setSelectedReturnId(response.data.id); setShowReturnForm(false); setActiveTab('letter'); } });
  };
  const ensureSlotThenRequest = (product: DisplayProduct) => {
    const used = product.displayUsed ?? product.stock;
    if (product.isDiscontinued) {
      if (used > 0 && product.id) {
        startReturn(product);
      }
      return;
    }
    setRequestForm((prev) => ({
      ...prev,
      productId: product.productId || '',
      type: used > 0 ? 'STOCK_OUT' : 'STOCK_IN',
      reason: used > 0
        ? 'Hasil cek: produk display perlu dikosongkan/diganti.'
        : 'Hasil cek: produk ini perlu dipasang display.',
    }));
    setSelectedProductIds(product.productId ? [product.productId] : []);
    setShowRequestForm(true);
    setActiveTab('requests');
  };
  const startReturn = (product: DisplayProduct) => {
    if (!product.id) return;
    setReturnForm((prev) => ({
      ...prev,
      displayProductId: product.id || '',
      reason: product.isDiscontinued ? 'Produk sudah tidak dijual, barang display dikembalikan.' : prev.reason,
    }));
    setShowReturnForm(true);
    setActiveTab('returns');
  };

  return <div className="space-y-5">
    <style jsx global>{`@page { size: A4; margin: 12mm; } @media print { body * { visibility: hidden; } #display-letter, #display-letter *, #display-request-preview, #display-request-preview * { visibility: visible; } #display-letter, #display-request-preview { position: absolute; left: 0; top: 0; width: 210mm !important; min-height: 297mm !important; height: auto !important; box-shadow: none !important; border: none !important; border-radius: 0 !important; overflow: visible !important; } #display-request-preview thead { display: table-header-group; } #display-request-preview tr, .display-request-row, .display-request-signature { break-inside: avoid; page-break-inside: avoid; } .display-request-signature { margin-top: 18mm !important; } .no-print { display: none !important; } }`}</style>
    <Breadcrumbs items={[{ label: 'Sistem Display' }]} />
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between animate-in"><div><div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-bold tracking-tight">Sistem Display</h1><Badge variant="secondary">1 slot per produk</Badge></div><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? 'Kelola pengajuan dan barang display dalam satu tempat.' : 'Pilih produk dan kirim pengajuan ke Admin.'}</p></div><div className="flex flex-wrap gap-2 no-print"><Badge variant="outline" className="h-9 px-3">{roleLabel(role)}</Badge>{activeTab !== 'letter' && <ExportExcelButton data={displayExport.data} loadAll={activeTab === 'products' ? loadAllDisplayProducts : undefined} title={displayExport.title} fileName={displayExport.fileName} subtitle={`Data tab: ${tabs.find((tab) => tab.key === activeTab)?.label || activeTab}. Ekspor tetap mengikuti cakupan data role yang sedang login.`} isLoading={displayExport.isLoading} columns={displayExport.columns as any} />}{isAdmin && pendingRequestCount > 0 && <Button onClick={() => setActiveTab('requests')}><ClipboardList className="mr-2 h-4 w-4" />Proses {pendingRequestCount} Pengajuan</Button>}</div></div>
     <Card className="no-print"><CardContent className="grid grid-cols-2 gap-0 p-0 md:grid-cols-4"><Summary title="Produk" value={summary.data?.data?.totalProducts ?? totalProductCount} /><Summary title="Siap Dijual" value={readyToSellCount} /><Summary title="Sedang Display" value={activeDisplayCount} /><Summary title={isAdmin ? 'Perlu Diproses' : isAdminOrder ? 'Pending Semua Outlet' : 'Menunggu'} value={summary.data?.data?.pendingRequests ?? pendingRequestCount} highlight={(summary.data?.data?.pendingRequests ?? pendingRequestCount) > 0} /></CardContent></Card>
    <div className="no-print flex gap-1 overflow-x-auto rounded-xl border bg-muted/30 p-1">{tabs.filter((tab) => tab.visible !== false).map((tab) => { const Icon = tab.icon; return <button key={tab.key} type="button" onClick={() => setActiveTab(tab.key)} className={cn('flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors', activeTab === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}><Icon className="h-4 w-4" />{tab.label}{tab.count !== undefined && tab.count > 0 && <span className={cn('rounded-full px-1.5 py-0.5 text-[10px]', activeTab === tab.key ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>{tab.count}</span>}</button>; })}</div>
    {activeTab === 'products' && <ProductsTab productRows={productRows} isLoading={products.isLoading} searchInput={searchInput} setSearchInput={setSearchInput} applySearch={applySearch} reset={() => { setSearch(''); setSearchInput(''); setProductPage(1); }} ensureSlotThenRequest={ensureSlotThenRequest} startReturn={startReturn} displayFilter={displayFilter} setDisplayFilter={setDisplayFilter} pagination={productPagination} setPage={setProductPage} setLimit={setProductLimit} />}
     {activeTab === 'requests' && <RequestsTab isAdmin={isAdmin} isAdminOrder={isAdminOrder} isDev={isDev} showForm={showRequestForm} setShowForm={setShowRequestForm} productRows={productRows} requestForm={requestForm} setRequestForm={setRequestForm} selectedProductIds={selectedProductIds} setSelectedProductIds={setSelectedProductIds} submitRequest={submitRequest} createPending={createRequest.isPending} requestRows={requestRows} reviewRequest={reviewRequest} deleteRequest={deleteRequest} reviewRequestsBulk={reviewRequestsBulk} requestStatusFilter={requestStatusFilter} setRequestStatusFilter={setRequestStatusFilter} />}
    {activeTab === 'returns' && <ReturnsTab isAdmin={isAdmin} isTcp={false} showForm={showReturnForm} setShowForm={setShowReturnForm} productRows={returnableRows} isLoadingProducts={returnableProducts.isLoading} returnRows={returnRows} returnForm={returnForm} setReturnForm={setReturnForm} submitReturn={submitReturn} createPending={createReturn.isPending} setSelectedReturnId={setSelectedReturnId} setActiveTab={setActiveTab} updateReturnStatus={updateReturnStatus} />}
    {activeTab === 'letter' && <div className="space-y-4"><div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between no-print"><div><h2 className="text-lg font-semibold">Surat Jalan Retur Display</h2><p className="text-sm text-muted-foreground">Pilih surat jalan lalu cetak untuk dibawa bersama barang.</p></div><div className="flex gap-2"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={selectedReturn?.id || ''} onChange={(e) => setSelectedReturnId(e.target.value)}>{returnRows.map((item) => <option key={item.id} value={item.id}>{item.letterNumber} - {item.recipientName}</option>)}</select><Button onClick={() => window.print()} disabled={!selectedReturn}><Printer className="mr-2 h-4 w-4" />Cetak</Button></div></div>{selectedReturn ? <LetterTemplate displayReturn={selectedReturn} /> : <Card><CardContent className="py-10 text-center text-muted-foreground">Belum ada surat jalan. Buat Retur Display terlebih dahulu.</CardContent></Card>}</div>}
    {activeTab === 'history' && <HistoryTab movementRows={movementRows} />}
    {activeDisplayCount === 0 && activeTab === 'products' && <Card className="border-dashed no-print"><CardContent className="flex gap-3 py-5 text-sm text-muted-foreground"><AlertTriangle className="h-5 w-5 text-yellow-600" /><div><div className="font-medium text-foreground">Belum ada produk yang sedang display.</div><div>Cek produk yang perlu display, lalu klik tombol ajukan.</div></div></CardContent></Card>}
  </div>;
}


function Summary({ title, value, highlight = false }: { title: string; value: number; highlight?: boolean }) {
  return (
    <div className="border-r border-b p-4 last:border-r-0 md:border-b-0">
      <div className="text-xs font-medium text-muted-foreground">{title}</div>
      <div className={cn('mt-1 text-2xl font-semibold', highlight && 'text-amber-600')}>{value}</div>
    </div>
  );
}

function RoleGuide({ role, isAdmin, isTcp }: { role?: string; isAdmin: boolean; isTcp: boolean }) {
  const guide = role === 'ADMIN_ORDER'
    ? { title: 'Mode Admin Order', desc: 'Lihat seluruh pengajuan dan retur Display, ajukan kebutuhan outlet, lalu pantau statusnya. Persetujuan tetap dilakukan Admin.', tone: 'border-violet-200 bg-violet-50/60 text-violet-900', steps: ['Buka tab Semua Pengajuan untuk memantau pengajuan seluruh outlet', 'Buat pengajuan Display untuk kebutuhan outlet', 'Pantau retur dan surat jalan tanpa mengubah keputusan Admin'] }
    : isTcp
    ? { title: 'Mode TCP / PUSAT', desc: 'Kerja utama: cek pengajuan masuk, proses pengiriman/retur, dan cetak surat jalan.', tone: 'border-blue-200 bg-blue-50/60 text-blue-900', steps: ['Review pengajuan display dari outlet/user', 'Proses retur atau pengiriman barang display', 'Cetak surat jalan dan update status barang'] }
    : isAdmin
      ? { title: 'Mode Admin / Super Admin', desc: 'Kerja utama: pantau display, review pengajuan, dan kontrol retur sampai selesai.', tone: 'border-primary/20 bg-primary/5 text-primary', steps: ['Cek kondisi produk display', 'Setujui atau tolak pengajuan', 'Pantau retur dan riwayat stok display'] }
      : { title: 'Mode User / Outlet', desc: 'Pilih produk yang perlu dipasang display, kirim pengajuan singkat, lalu pantau statusnya.', tone: 'border-amber-200 bg-amber-50/70 text-amber-900', steps: ['Buka tab Pilih Produk', 'Klik Ajukan Display', 'Isi alasan dan tunggu keputusan Admin'] };
  return (
    <Card className={cn('no-print border', guide.tone)}>
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
          <div className="font-semibold">{guide.title}</div>
          <div className="text-sm opacity-80">{guide.desc}</div>
        </div>
          <Badge variant="outline" className="w-fit bg-white/70">{role || 'ROLE'}</Badge>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          {guide.steps.map((step, index) => (
            <div key={step} className="flex items-start gap-2 rounded-lg border bg-white/70 p-3 text-sm text-slate-800">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{index + 1}</div>
              <div>{step}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ProductPhoto({ product }: { product: DisplayProduct }) {
  return (
    <PreviewableImage
      src={product.sourceProduct?.imageUrl}
      alt={product.name}
      className="h-14 w-14"
    />
  );
}


function getDisplayVariants(product: DisplayProduct | any) {
  return product?.sourceProduct?.variantItems
    || product?.sourceProduct?.variants
    || product?.variantItems
    || product?.variants
    || [];
}

function variantSummary(product: DisplayProduct | any, emptyText = 'Varian: -') {
  const variants = getDisplayVariants(product);
  if (!Array.isArray(variants) || variants.length === 0) return emptyText;

  const text = variants
    .slice(0, 4)
    .map((variant: any) => {
      const name = String(variant?.name || '').trim();
      const value = String(variant?.value || '').trim();
      if (name && value) return `${name}: ${value}`;
      return name || value;
    })
    .filter(Boolean)
    .join(' • ');

  if (!text) return emptyText;
  return `Varian: ${text}${variants.length > 4 ? ` • +${variants.length - 4} lagi` : ''}`;
}


function ProductsTab({ productRows, isLoading, searchInput, setSearchInput, applySearch, reset, ensureSlotThenRequest, startReturn, displayFilter, setDisplayFilter, pagination, setPage, setLimit }: any) {
  const filteredRows = productRows;

  return (
    <div className="space-y-4 no-print">
      <Card>
        <CardContent className="p-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'all', label: 'Semua Produk' },
                  { key: 'ready-to-sell', label: 'Siap Dijual' },
                  { key: 'has-display', label: 'Sedang Display' },
                ].map((item) => <Button key={item.key} type="button" size="sm" variant={displayFilter === item.key ? 'default' : 'outline'} onClick={() => setDisplayFilter(item.key as DisplayFilter)}>{item.label}</Button>)}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') applySearch(); }} placeholder="Cari nama/SKU produk..." className="sm:w-64" />
                <Button variant="outline" onClick={applySearch}><Search className="mr-2 h-4 w-4" />Cari</Button>
                <Button variant="ghost" onClick={reset}><RefreshCcw className="mr-2 h-4 w-4" />Reset</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading && <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>}
          {!isLoading && filteredRows.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead>Status Display</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((product: DisplayProduct) => {
                  const used = product.displayUsed ?? product.stock;
                  const hasDisplayStock = used > 0;
                  const isDiscontinued = !!product.isDiscontinued;
                  const isReadyToSell = product.isActive && Number(product.salesStock ?? 0) > 0;
                  const hasPendingRequest = !!product.hasPendingRequest;
                  return (
                    <TableRow key={product.productId || product.id || product.sku}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <ProductPhoto product={product} />
                          <div className="min-w-0">
                            <div className="font-medium">{product.name}</div>
                            <div className="text-xs text-muted-foreground">SKU: {product.sku}</div>
                            <div className="mt-1 max-w-xl text-xs text-muted-foreground">{variantSummary(product)}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {isDiscontinued && <Badge variant="outline" className="border-red-200 bg-red-100 text-red-800">Tidak Dijual Lagi</Badge>}
                          {isReadyToSell ? <Badge variant="outline" className="border-blue-200 bg-blue-100 text-blue-800">Siap Jual</Badge> : !isDiscontinued && <Badge variant="outline" className="border-slate-200 bg-slate-100 text-slate-700">Stok Jual Kosong</Badge>}
                          {hasDisplayStock ? <Badge variant="outline" className="border-green-200 bg-green-100 text-green-800">Sudah Ada Display</Badge> : <Badge variant="outline" className="bg-orange-100 text-orange-800 border-orange-200">Display Kosong</Badge>}
                          {hasPendingRequest && <Badge variant="outline" className="border-yellow-200 bg-yellow-100 text-yellow-800">Pengajuan Menunggu</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant={isDiscontinued ? 'destructive' : hasDisplayStock ? 'outline' : 'default'}
                          disabled={hasPendingRequest || (isDiscontinued && !hasDisplayStock)}
                          onClick={() => isDiscontinued ? startReturn(product) : ensureSlotThenRequest(product)}
                        >
                          {hasPendingRequest ? 'Menunggu Review' : isDiscontinued ? (hasDisplayStock ? 'Retur Display' : 'Tidak Bisa Display') : hasDisplayStock ? 'Ajukan Ganti' : 'Ajukan Display'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {!isLoading && filteredRows.length === 0 && <div className="py-10 text-center text-muted-foreground">Tidak ada produk pada kategori ini.</div>}
          {!isLoading && pagination.total > 0 && (
            <Pagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              itemsPerPage={pagination.limit}
              onPageChange={setPage}
              onItemsPerPageChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
              pageSizeOptions={[50, 100, 200, 500]}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RequestsTab(props: any) {
  const { isAdmin, isAdminOrder, isDev, showForm, setShowForm, productRows, requestForm, setRequestForm, selectedProductIds, setSelectedProductIds, submitRequest, createPending, requestRows, reviewRequest, deleteRequest, reviewRequestsBulk, requestStatusFilter, setRequestStatusFilter } = props;
  const isTcp = false;
  const selectedProducts = productRows.filter((product: DisplayProduct) => product.productId && selectedProductIds.includes(product.productId) && !product.hasPendingRequest);
  const selectableProducts = requestForm.type === 'STOCK_OUT'
    ? productRows.filter((product: DisplayProduct) => product.productId && !product.hasPendingRequest && !product.isDiscontinued && (product.displayUsed ?? product.stock) > 0)
    : productRows.filter((product: DisplayProduct) => product.productId && !product.hasPendingRequest && !product.isDiscontinued && (product.displayUsed ?? product.stock) <= 0);
  const [productSearch, setProductSearch] = useState('');
  useEffect(() => {
    if (showForm) setProductSearch('');
  }, [showForm]);
  const searchTerm = productSearch.trim().toLocaleLowerCase();
  const visibleSelectableProducts = selectableProducts.filter((product: DisplayProduct) => {
    if (!searchTerm) return true;
    const searchableText = [product.name, product.sku, variantSummary(product), product.category?.name]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase();
    return searchableText.includes(searchTerm);
  });
  const toggleProduct = (productId?: string | null) => {
    if (!productId) return;
    setSelectedProductIds((current: string[]) => current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId]);
  };
  const toggleAll = () => {
    const ids: string[] = visibleSelectableProducts.map((product: DisplayProduct) => product.productId).filter((id: string | null | undefined): id is string => Boolean(id));
    const allVisibleSelected = ids.length > 0 && ids.every((id: string) => selectedProductIds.includes(id));
    setSelectedProductIds((current: string[]) => allVisibleSelected
      ? current.filter((id) => !ids.includes(id))
      : Array.from(new Set([...current, ...ids])));
  };
  const allVisibleProductsSelected = visibleSelectableProducts.length > 0
    && visibleSelectableProducts.every((product: DisplayProduct) => product.productId && selectedProductIds.includes(product.productId));
  const selectedProduct = selectedProducts[0];
  const requestTitle = requestForm.type === 'STOCK_OUT' ? 'Ajukan Penggantian Display' : 'Ajukan Display';
  const [printGroupKey, setPrintGroupKey] = useState('');
  const requestGroups = Object.values(requestRows.reduce((groups: Record<string, any>, request: any) => {
    const key = request.requestNumber || `lama-${request.id}`;
    if (!groups[key]) groups[key] = { key, requestNumber: request.requestNumber || 'Pengajuan lama', items: [], requester: request.requester, createdAt: request.createdAt };
    groups[key].items.push(request);
    return groups;
  }, {})) as Array<any>;
  const printGroup = requestGroups.find((group) => group.key === printGroupKey);

  return (
    <div className="space-y-4 no-print">
      <Card className="border-dashed">
        <CardContent className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-semibold">{isAdmin ? 'Pengajuan yang perlu diproses' : 'Pengajuan Display'}</div>
            <div className="text-sm text-muted-foreground">
              {isAdmin ? 'Periksa produk dan alasan pengajuan, lalu setujui atau tolak.' : 'Pilih produk, isi alasan singkat, lalu kirim ke Admin.'}
            </div>
          </div>
          {!isAdmin && <Button className="min-h-11 w-full md:w-auto" onClick={() => { setRequestForm((current: any) => ({ ...current, type: 'STOCK_IN' })); setSelectedProductIds([]); setShowForm(true); }}><ClipboardList className="mr-2 h-4 w-4" />Buat Pengajuan</Button>}
        </CardContent>
      </Card>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)] sm:max-w-5xl lg:max-w-6xl">
          <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6">
            <DialogTitle className="text-base sm:text-lg">{requestTitle}</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed sm:text-sm">{requestForm.type === 'STOCK_OUT' ? 'Pilih satu atau beberapa produk yang sedang display dan belum memiliki pengajuan menunggu review untuk diganti.' : 'Pilih satu atau beberapa produk display kosong yang belum memiliki pengajuan menunggu review, isi alasan singkat, lalu kirim ke Admin.'}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="min-w-0 space-y-1"><span className="text-sm font-medium">Alasan</span><Textarea value={requestForm.reason} onChange={(e) => setRequestForm((p: any) => ({ ...p, reason: e.target.value }))} placeholder="Contoh: produk ini perlu dipajang di area toko." /></label>
                <label className="min-w-0 space-y-1"><span className="text-sm font-medium">Catatan tambahan</span><Textarea value={requestForm.notes} onChange={(e) => setRequestForm((p: any) => ({ ...p, notes: e.target.value }))} placeholder="Opsional" /></label>
              </div>

              <Card className="min-w-0 gap-0 py-0">
                <CardHeader className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                  <CardTitle className="text-sm sm:text-base">Pilih Produk <Badge variant="secondary" className="ml-1.5">{selectedProducts.length} dipilih</Badge></CardTitle>
                  {visibleSelectableProducts.length > 1 && <Button type="button" size="sm" variant="outline" className="min-h-11 w-full sm:min-h-9 sm:w-auto" onClick={toggleAll}>{allVisibleProductsSelected ? 'Lepas pilihan hasil' : 'Pilih semua hasil'}</Button>}
                </CardHeader>
                {selectableProducts.length > 0 && <div className="px-3 pb-3 sm:px-4">
                  <label htmlFor="display-request-product-search" className="mb-1.5 block text-sm font-medium">Cari produk</label>
                  <div className="relative">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input id="display-request-product-search" type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Nama, SKU, atau varian" className="min-h-11 pl-9" autoComplete="off" />
                  </div>
                  <p aria-live="polite" className="mt-1.5 text-xs text-muted-foreground">Menampilkan {visibleSelectableProducts.length} dari {selectableProducts.length} produk yang bisa dipilih.</p>
                </div>}
                <CardContent className="min-w-0 p-3 pt-0 sm:p-0">
                  {selectableProducts.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">{requestForm.type === 'STOCK_OUT' ? 'Tidak ada produk display aktif yang bisa diganti.' : 'Tidak ada produk display kosong yang bisa diajukan.'}</div> : visibleSelectableProducts.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">Tidak ada produk yang cocok dengan pencarian.</div> : <>
                    <div className="grid max-h-[min(18rem,35dvh)] gap-2 overflow-y-auto overscroll-contain sm:hidden">
                      {visibleSelectableProducts.map((product: DisplayProduct) => {
                        const checked = !!product.productId && selectedProductIds.includes(product.productId);
                        return <label key={product.productId || product.sku} className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${checked ? 'border-primary bg-primary/5' : 'bg-card hover:bg-muted/50'}`}>
                          <span className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
                            <input type="checkbox" className="size-5 accent-primary" checked={checked} onChange={() => toggleProduct(product.productId)} aria-label={`Pilih ${product.name}`} />
                          </span>
                          <span className="min-w-0 flex-1 pt-1">
                            <span className="block break-words text-sm font-medium leading-snug">{product.name}</span>
                            <span className="mt-1 block break-words text-xs text-muted-foreground">SKU: {product.sku} · {variantSummary(product)}</span>
                            <span className="mt-2 flex flex-wrap gap-1"><Badge variant="outline" className={requestForm.type === 'STOCK_OUT' ? 'border-green-200 bg-green-100 text-green-800' : 'border-orange-200 bg-orange-100 text-orange-800'}>{requestForm.type === 'STOCK_OUT' ? 'Sedang Display' : 'Display Kosong'}</Badge>{Number(product.salesStock ?? 0) > 0 && <Badge variant="outline" className="border-blue-200 bg-blue-100 text-blue-800">Siap Jual</Badge>}</span>
                          </span>
                        </label>;
                      })}
                    </div>
                    <div className="hidden max-h-[min(32rem,48dvh)] overflow-y-auto sm:block">
                      <Table>
                        <TableHeader><TableRow><TableHead className="w-12">Cek</TableHead><TableHead>Produk</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                        <TableBody>
                          {visibleSelectableProducts.map((product: DisplayProduct) => {
                            const checked = !!product.productId && selectedProductIds.includes(product.productId);
                            return <TableRow key={product.productId || product.sku} className={checked ? 'bg-primary/5' : undefined}>
                              <TableCell><input type="checkbox" className="size-5 rounded border accent-primary" checked={checked} onChange={() => toggleProduct(product.productId)} aria-label={`Pilih ${product.name}`} /></TableCell>
                              <TableCell className="min-w-0"><div className="break-words font-medium">{product.name}</div><div className="break-words text-xs text-muted-foreground">SKU: {product.sku} · {variantSummary(product)}</div></TableCell>
                              <TableCell><div className="flex flex-wrap gap-1"><Badge variant="outline" className={requestForm.type === 'STOCK_OUT' ? 'border-green-200 bg-green-100 text-green-800' : 'border-orange-200 bg-orange-100 text-orange-800'}>{requestForm.type === 'STOCK_OUT' ? 'Sedang Display' : 'Display Kosong'}</Badge>{Number(product.salesStock ?? 0) > 0 && <Badge variant="outline" className="border-blue-200 bg-blue-100 text-blue-800">Siap Jual</Badge>}</div></TableCell>
                            </TableRow>;
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>}
                </CardContent>
              </Card>
            </div>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-2 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex sm:justify-end sm:px-6">
            <Button type="button" variant="outline" className="min-h-11 w-full" disabled={createPending} onClick={() => setShowForm(false)}>Batal</Button>
            <Button type="button" className="min-h-11 w-full whitespace-normal px-2 text-xs leading-tight sm:w-auto sm:px-4 sm:text-sm" onClick={submitRequest} disabled={selectedProducts.length === 0 || !requestForm.reason.trim() || createPending}>{createPending && <Loader2 className="size-4 shrink-0 animate-spin" />}Kirim {selectedProducts.length || ''} Produk</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><CardTitle>{isAdmin ? 'Formulir yang Perlu Diproses' : isAdminOrder ? 'Semua Pengajuan Display' : 'Pengajuan Saya'}</CardTitle><select className="h-10 rounded-md border bg-background px-3 text-sm" value={requestStatusFilter || 'all'} onChange={(e) => setRequestStatusFilter(e.target.value === 'all' ? '' : e.target.value)}>{requestStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></CardHeader>
        <CardContent className="space-y-3">
          {requestGroups.map((group) => {
            const pendingItems = group.items.filter((item: any) => item.status === 'PENDING');
            const officialNumber = group.items[0]?.requestNumber;
            return <div key={group.key} className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div><div className="font-semibold">{group.requestNumber}</div><div className="text-xs text-muted-foreground">{group.requester?.fullName || group.requester?.username || '-'} · {shortDate(group.createdAt)} · {group.items.length} produk</div></div>
                <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setPrintGroupKey(group.key); setTimeout(() => window.print(), 100); }}><Printer className="mr-1 h-4 w-4" />Cetak</Button>{isAdmin && pendingItems.length > 0 && officialNumber && <><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => reviewRequestsBulk.mutate({ requestNumber: officialNumber, action: 'approve' })}><CheckCircle2 className="mr-1 h-4 w-4" />Setujui Semua</Button><Button size="sm" variant="outline" className="text-red-700" onClick={() => reviewRequestsBulk.mutate({ requestNumber: officialNumber, action: 'reject', rejectionReason: 'Pengajuan belum sesuai.' })}><XCircle className="mr-1 h-4 w-4" />Tolak Semua</Button></>}</div>
              </div>
              <div className="mt-3 divide-y rounded-lg border">{group.items.map((request: any) => <div key={request.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between"><div><div className="text-sm font-medium">{request.product?.sourceProduct?.name || request.product?.name || '-'}</div><div className="text-xs text-muted-foreground">{request.product?.sourceProduct?.sku || request.product?.sku} · {variantSummary(request.product, 'Tanpa varian')}</div></div><div className="flex flex-wrap items-center gap-2">{statusBadge(request.type)}{statusBadge(request.status)}{isAdmin && !officialNumber && request.status === 'PENDING' && <Button size="sm" variant="outline" onClick={() => reviewRequest.mutate({ id: request.id, action: 'approve' })}>Setujui</Button>}{isDev && ['PENDING', 'REJECTED', 'APPROVED'].includes(request.status) && <Button size="sm" variant="outline" className="text-destructive" disabled={deleteRequest.isPending} onClick={() => { const approved = request.status === 'APPROVED'; const action = approved ? 'Hapus pengajuan yang disetujui dan batalkan dampak stoknya?' : 'Hapus pengajuan ini?'; if (window.confirm(`${action} ${request.product?.sourceProduct?.name || request.product?.name || 'Display'}? ${approved ? 'Sistem akan mencatat pergerakan koreksi stok; jika stok saat ini tidak memungkinkan pembalikan, aksi ditolak.' : 'User dapat mengajukan kembali.'} Aksi tercatat di audit dan tidak dapat dibatalkan.`)) deleteRequest.mutate(request.id); }}><Trash2 className="mr-1 h-4 w-4" />{request.status === 'APPROVED' ? 'Batalkan & hapus' : 'Hapus'}</Button>}</div></div>)}</div>
            </div>;
          })}
          {requestGroups.length === 0 && <div className="py-8 text-center text-muted-foreground">Belum ada pengajuan display.</div>}
        </CardContent>
      </Card>
      {printGroup && <div className="hidden print:block"><DisplayRequestPreview requestNumber={printGroup.requestNumber} form={{ reason: printGroup.items[0]?.reason || '' }} selectedProducts={printGroup.items.map((item: any) => item.product)} /></div>}

      <Card className="hidden">
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><CardTitle>{isAdmin || isTcp ? 'Daftar Pengajuan yang Perlu Dicek' : 'Status Pengajuan Saya'}</CardTitle><select className="h-10 rounded-md border bg-background px-3 text-sm" value={requestStatusFilter || 'all'} onChange={(e) => setRequestStatusFilter(e.target.value === 'all' ? '' : e.target.value)}>{requestStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></CardHeader>
        <CardContent className="space-y-3">
          {requestRows.map((request: any) => <div key={request.id} className="rounded-lg border p-4"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><div className="font-semibold">{request.product?.sourceProduct?.name || request.product?.name || '-'}</div><div className="text-xs text-muted-foreground">{request.product?.sourceProduct?.sku || request.product?.sku} • {request.requester?.fullName || request.requester?.username || '-'}</div><div className="mt-1 text-xs text-muted-foreground">{variantSummary(request.product, 'Varian: -')}</div><p className="mt-2 whitespace-pre-line text-sm">{request.reason}</p></div><div className="flex flex-wrap items-center gap-2">{statusBadge(request.type)}{statusBadge(request.status)}</div></div>{(isAdmin || isTcp) && request.status === 'PENDING' && <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" className="text-green-700" onClick={() => reviewRequest.mutate({ id: request.id, action: 'approve' })}><CheckCircle2 className="mr-1 h-4 w-4" />Setujui</Button><Button size="sm" variant="outline" className="text-red-700" onClick={() => reviewRequest.mutate({ id: request.id, action: 'reject', rejectionReason: 'Pengajuan belum sesuai.' })}><XCircle className="mr-1 h-4 w-4" />Tolak</Button></div>}</div>)}
          {requestRows.length === 0 && <div className="py-8 text-center text-muted-foreground">Belum ada pengajuan display.</div>}
        </CardContent>
      </Card>
    </div>
  );
}

function DisplayRequestPreview({ form, selectedProducts, requestNumber }: { form: any; selectedProducts: DisplayProduct[]; requestNumber?: string }) {
  return (
    <div id="display-request-preview" className="mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col rounded-xl border bg-white p-[12mm] text-black shadow-sm lg:sticky lg:top-0">
      <div className="mb-3 flex items-center justify-between no-print"><div className="text-sm font-semibold text-slate-700">Preview Form A4</div><Badge variant="outline" className="bg-slate-50 text-slate-700">{selectedProducts.length} Produk</Badge></div>
      <div className="grid grid-cols-2 gap-6 text-sm">
        <div><div className="flex items-center gap-2"><div className="flex h-10 w-10 items-center justify-center rounded border-2 border-black font-bold">LN</div><div><div className="text-lg font-bold">LUNAREA</div><div className="text-xs">Furniture & Home Living</div></div></div><div className="mt-2 text-xs leading-relaxed">Form Permintaan Display<br />Dari outlet/user ke Admin</div></div>
        <div><div className="font-semibold">Kepada:</div><div className="font-bold">Admin</div><div className="text-xs">Tanggal: {shortDate(new Date().toISOString())}</div></div>
      </div>
      <div className="my-4 text-center"><div className="text-lg font-bold underline">FORM PERMINTAAN DISPLAY</div><div className="text-xs">No. Form: {requestNumber || 'Otomatis setelah dikirim'}</div></div>
      <table className="w-full border-collapse text-[11px]"><thead><tr className="bg-slate-100"><th className="border border-black p-2 text-left">Cek</th><th className="border border-black p-2 text-left">Nama Produk</th><th className="border border-black p-2 text-left">SKU</th><th className="border border-black p-2 text-left">Varian</th><th className="border border-black p-2 text-left">Qty</th><th className="border border-black p-2 text-left">Keterangan</th></tr></thead><tbody>{selectedProducts.map((product, index) => <tr key={product.productId || index} className="display-request-row"><td className="border border-black p-2 text-center">v</td><td className="border border-black p-2">{product.name}</td><td className="border border-black p-2">{product.sku}</td><td className="border border-black p-2">{variantSummary(product).replace('Varian: ', '')}</td><td className="border border-black p-2">1</td><td className="border border-black p-2">{form.reason || '-'}</td></tr>)}{selectedProducts.length === 0 && <tr><td colSpan={6} className="border border-black p-4 text-center">Centang produk yang akan diminta display.</td></tr>}</tbody></table>
      {form.notes && <div className="mt-3 text-xs"><span className="font-semibold">Catatan:</span> {form.notes}</div>}
      <div className="display-request-signature mt-auto grid grid-cols-3 gap-5 pt-10 text-center text-xs"><div><div>Pemohon</div><div className="h-20" /><div className="border-t border-black pt-1">Nama & TTD</div><div className="mt-1">{form.requesterPosition || 'Jabatan'}</div></div><div><div>Mengetahui</div><div className="h-20" /><div className="border-t border-black pt-1">Admin / Supervisor</div></div><div><div>Diterima TCP/PUSAT</div><div className="h-20" /><div className="border-t border-black pt-1">Nama & TTD</div></div></div>
    </div>
  );
}
function ReturnsTab(props: any) {
  const { isAdmin, isTcp, showForm, setShowForm, productRows, isLoadingProducts, returnRows, returnForm, setReturnForm, submitReturn, createPending, setSelectedReturnId, setActiveTab, updateReturnStatus } = props;
  const returnableRows = productRows.filter((p: DisplayProduct) => !!p.id && (p.displayUsed ?? p.stock) > 0);
  const selectedProduct = returnableRows.find((p: DisplayProduct) => p.id === returnForm.displayProductId);
  return (
    <div className="space-y-4 no-print">
      <Card className="border-dashed">
        <CardContent className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-semibold">{isTcp ? 'Retur & pengiriman display untuk PUSAT' : 'Retur Display'}</div>
            <div className="text-sm text-muted-foreground">
              {isTcp ? 'Buat surat jalan jika ada barang display yang harus dikirim/ditarik, lalu update status Dikirim atau Diterima.' : 'Gunakan menu ini saat barang display harus dikembalikan, terutama produk discontinued atau display rusak.'}
            </div>
          </div>
          <Button onClick={() => setShowForm(true)}><Truck className="mr-2 h-4 w-4" />Buat Retur Display</Button>
        </CardContent>
      </Card>
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader><DialogTitle>Buat Retur Display + Surat Jalan</DialogTitle><DialogDescription>Isi data retur, lalu cek preview surat jalan sebelum disimpan.</DialogDescription></DialogHeader>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(420px,1.1fr)] lg:items-start">
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <label className="space-y-1"><span className="text-sm font-medium">Barang Display</span><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={returnForm.displayProductId} disabled={isLoadingProducts || returnableRows.length === 0} onChange={(e) => setReturnForm((p: any) => ({ ...p, displayProductId: e.target.value }))}><option value="">{isLoadingProducts ? 'Memuat barang display...' : returnableRows.length === 0 ? 'Tidak ada barang display' : 'Pilih barang...'}</option>{returnableRows.map((p: DisplayProduct) => <option key={p.id!} value={p.id!}>{p.name} - {p.sku} - {variantSummary(p).replace('Varian: ', '')}{p.isDiscontinued ? ' (Tidak dijual lagi)' : ''}</option>)}</select><span className="text-xs text-muted-foreground">Hanya barang yang sedang display yang muncul di sini.</span></label>
                <label className="space-y-1"><span className="text-sm font-medium">Kondisi</span><Input value={returnForm.condition} onChange={(e) => setReturnForm((p: any) => ({ ...p, condition: e.target.value }))} /></label>
                <label className="space-y-1"><span className="text-sm font-medium">Kepada</span><Input value={returnForm.recipientName} onChange={(e) => setReturnForm((p: any) => ({ ...p, recipientName: e.target.value }))} /></label>
                <label className="space-y-1"><span className="text-sm font-medium">Dibawa Oleh</span><Input value={returnForm.carriedBy} onChange={(e) => setReturnForm((p: any) => ({ ...p, carriedBy: e.target.value }))} /></label>
                <label className="space-y-1 md:col-span-2 lg:col-span-1 xl:col-span-2"><span className="text-sm font-medium">Alamat Tujuan</span><Textarea value={returnForm.recipientAddress} onChange={(e) => setReturnForm((p: any) => ({ ...p, recipientAddress: e.target.value }))} /></label>
                <label className="space-y-1"><span className="text-sm font-medium">Alasan Retur</span><Textarea value={returnForm.reason} onChange={(e) => setReturnForm((p: any) => ({ ...p, reason: e.target.value }))} /></label>
                <label className="space-y-1"><span className="text-sm font-medium">Catatan</span><Textarea value={returnForm.notes} onChange={(e) => setReturnForm((p: any) => ({ ...p, notes: e.target.value }))} /></label>
              </div>
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShowForm(false)}>Batal</Button><Button onClick={submitReturn} disabled={!returnForm.displayProductId || !returnForm.recipientName || !returnForm.recipientAddress || !returnForm.reason || createPending}>{createPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Buat Surat Jalan</Button></div>
            </div>
            <ReturnLetterPreview form={returnForm} product={selectedProduct} />
          </div>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader><CardTitle>{isTcp ? 'Daftar Tugas Retur / Pengiriman' : 'Daftar Retur Display'}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {returnRows.map((item: DisplayReturn) => <div key={item.id} className="rounded-lg border p-4"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><div className="font-semibold">{item.letterNumber}</div><div className="text-xs text-muted-foreground">{shortDate(item.letterDate)} • Kepada {item.recipientName}</div><div className="mt-2 text-sm">{item.items?.map((row) => row.productNameSnapshot).join(', ') || '-'}</div></div><div>{statusBadge(item.status)}</div></div><div className="mt-3 flex flex-wrap justify-end gap-2"><Button size="sm" variant="outline" onClick={() => { setSelectedReturnId(item.id); setActiveTab('letter'); }}>Surat Jalan</Button>{(isTcp || isAdmin) && item.status === 'READY_TO_SEND' && <Button size="sm" onClick={() => updateReturnStatus.mutate({ id: item.id, status: 'SENT' })}>Tandai Dikirim</Button>}{(isTcp || isAdmin) && item.status === 'SENT' && <Button size="sm" onClick={() => updateReturnStatus.mutate({ id: item.id, status: 'RECEIVED' })}>Tandai Diterima</Button>}{isAdmin && item.status === 'RECEIVED' && <Button size="sm" onClick={() => updateReturnStatus.mutate({ id: item.id, status: 'COMPLETED' })}>Selesaikan</Button>}</div></div>)}
          {returnRows.length === 0 && <div className="py-8 text-center text-muted-foreground">Belum ada Retur Display.</div>}
        </CardContent>
      </Card>
    </div>
  );
}


function ReturnLetterPreview({ form, product }: { form: any; product?: DisplayProduct }) {
  const variantText = product ? variantSummary(product).replace('Varian: ', '') : '-';
  return (
    <div className="rounded-xl border bg-white p-5 text-black shadow-sm lg:sticky lg:top-0">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-semibold text-slate-700">Preview Surat Jalan</div>
        <Badge variant="outline" className="bg-slate-50 text-slate-700">Nomor otomatis setelah disimpan</Badge>
      </div>
      <div className="grid grid-cols-2 gap-6 text-sm">
        <div>
          <div className="flex items-center gap-2"><div className="flex h-10 w-10 items-center justify-center rounded border-2 border-black font-bold">LN</div><div><div className="text-lg font-bold">LUNAREA</div><div className="text-xs">Furniture & Home Living</div></div></div>
          <div className="mt-2 text-xs leading-relaxed">Alamat Lunarea<br />Jl. Operasional Lunarea<br />Kontak: -</div>
        </div>
        <div>
          <div className="font-semibold">Kepada:</div>
          <div className="font-bold">{form.recipientName || '(nama tujuan)'}</div>
          <div className="whitespace-pre-line text-xs leading-relaxed">{form.recipientAddress || '(alamat tujuan)'}</div>
        </div>
      </div>
      <div className="my-4 text-center">
        <div className="text-lg font-bold underline">SURAT JALAN RETUR DISPLAY</div>
        <div className="text-xs">No. Surat: <span className="font-semibold">Otomatis</span></div>
        <div className="text-xs">Tanggal: {shortDate(new Date().toISOString())}</div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead><tr className="bg-slate-100"><th className="border border-black p-2 text-left">No</th><th className="border border-black p-2 text-left">Nama Barang</th><th className="border border-black p-2 text-left">Varian</th><th className="border border-black p-2 text-left">Jumlah</th><th className="border border-black p-2 text-left">Kondisi</th><th className="border border-black p-2 text-left">Keterangan</th></tr></thead>
          <tbody><tr><td className="border border-black p-2">1</td><td className="border border-black p-2">{product?.name || '(pilih barang)'}<div>SKU: {product?.sku || '-'}</div></td><td className="border border-black p-2">{variantText}</td><td className="border border-black p-2">1</td><td className="border border-black p-2">{form.condition || '-'}</td><td className="border border-black p-2">{form.reason || '-'}</td></tr></tbody>
        </table>
      </div>
      {form.notes && <div className="mt-3 text-xs"><span className="font-semibold">Catatan:</span> {form.notes}</div>}
      <div className="grid grid-cols-3 gap-5 pt-8 text-center text-xs"><div><div>Mengetahui</div><div className="h-12" /><div className="border-t border-black pt-1">(...........)</div></div><div><div>Diserahkan Oleh</div><div className="h-12" /><div className="border-t border-black pt-1">(...........)</div></div><div><div>Diterima Oleh</div><div className="h-12" /><div className="border-t border-black pt-1">(...........)</div></div></div>
    </div>
  );
}

function HistoryTab({ movementRows }: any) {
  return <Card className="no-print"><CardHeader><CardTitle>Riwayat Slot Display</CardTitle></CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Produk</TableHead><TableHead>Tipe</TableHead><TableHead>Perubahan</TableHead><TableHead>Catatan</TableHead></TableRow></TableHeader><TableBody>{movementRows.map((movement: any) => <TableRow key={movement.id}><TableCell>{shortDate(movement.createdAt)}</TableCell><TableCell>{movement.product?.sourceProduct?.name || movement.product?.name || '-'}</TableCell><TableCell>{statusBadge(movement.type)}</TableCell><TableCell>{movement.stockBefore} - {movement.stockAfter}</TableCell><TableCell>{movement.notes || '-'}</TableCell></TableRow>)}{movementRows.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Belum ada riwayat display.</TableCell></TableRow>}</TableBody></Table></CardContent></Card>;
}

function LetterTemplate({ displayReturn }: { displayReturn: DisplayReturn }) { return <Card id="display-letter" className="mx-auto max-w-5xl bg-white text-black shadow-sm"><CardContent className="space-y-8 p-10"><div className="grid grid-cols-2 gap-8"><div className="space-y-2"><div className="flex items-center gap-3"><div className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-black font-bold">LN</div><div><div className="text-2xl font-bold tracking-wide">LUNAREA</div><div className="text-sm">Furniture & Home Living</div></div></div><div className="text-sm leading-relaxed">Alamat Lunarea<br />Jl. Operasional Lunarea<br />Kontak: -</div></div><div className="space-y-2 text-sm"><div className="font-semibold">Kepada:</div><div className="text-lg font-bold">{displayReturn.recipientName}</div><div className="whitespace-pre-line leading-relaxed">{displayReturn.recipientAddress}</div></div></div><div className="text-center"><h2 className="text-2xl font-bold underline">SURAT JALAN RETUR DISPLAY</h2><div className="mt-2 text-sm">No. Surat: <span className="font-semibold">{displayReturn.letterNumber}</span></div><div className="text-sm">Tanggal: {shortDate(displayReturn.letterDate)}</div></div><table className="w-full border-collapse text-sm"><thead><tr className="bg-slate-100"><th className="border border-black p-2 text-left">No</th><th className="border border-black p-2 text-left">Nama Barang</th><th className="border border-black p-2 text-left">Varian</th><th className="border border-black p-2 text-left">Jumlah</th><th className="border border-black p-2 text-left">Kondisi</th><th className="border border-black p-2 text-left">Keterangan</th></tr></thead><tbody>{displayReturn.items?.map((item, index) => <tr key={item.id}><td className="border border-black p-2">{index + 1}</td><td className="border border-black p-2">{item.productNameSnapshot}<div className="text-xs">SKU: {item.skuSnapshot}</div></td><td className="border border-black p-2">{item.variantSnapshot || '-'}</td><td className="border border-black p-2">{item.quantity}</td><td className="border border-black p-2">{item.condition}</td><td className="border border-black p-2">{item.reason}</td></tr>)}{(!displayReturn.items || displayReturn.items.length === 0) && <tr><td colSpan={6} className="border border-black p-4 text-center">Tidak ada item.</td></tr>}</tbody></table>{displayReturn.notes && <div className="text-sm"><span className="font-semibold">Catatan:</span> {displayReturn.notes}</div>}<div className="grid grid-cols-3 gap-8 pt-10 text-center text-sm"><div><div>Mengetahui</div><div className="h-24" /><div className="border-t border-black pt-2">(...........)</div></div><div><div>Diserahkan Oleh</div><div className="h-24" /><div className="border-t border-black pt-2">(...........)</div></div><div><div>Diterima Oleh</div><div className="h-24" /><div className="border-t border-black pt-2">(...........)</div></div></div></CardContent></Card>; }
