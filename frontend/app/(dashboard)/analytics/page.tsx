'use client';

import { type ComponentType, useDeferredValue, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  ChevronRight,
  ClipboardList,
  Handshake,
  MapPin,
  MessageSquareWarning,
  PackageSearch,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  Store,
  WalletCards,
} from 'lucide-react';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SkeletonChart, SkeletonCard } from '@/components/ui/loading-skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { useOperationalAnalytics, useSalesAnalytics } from '@/lib/hooks/useAnalytics';
import { SalesAnalytics } from '@/types';
import { UnmappedSalesDialog } from '@/components/analytics/UnmappedSalesDialog';
import { useAuth } from '@/lib/hooks/useAuth';
import { ExportExcelButton } from '@/components/ui/export-excel-button';

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);

const formatNumber = (value: number) => Number(value || 0).toLocaleString('id-ID');
const formatLocalDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const regionLabels = {
  province: 'Provinsi',
  regency: 'Kabupaten/Kota',
  district: 'Kecamatan',
  village: 'Kelurahan/Desa',
} as const;

type RegionLevel = keyof typeof regionLabels;
type AnalyticsRegion = SalesAnalytics['topRegions'][number];
type AnalyticsCategory = 'products' | 'regions' | 'platforms' | null;
type ProductListFilter = 'all' | 'unsold' | 'low-stock';
type PeriodPreset = 'month' | 'last30' | 'year' | 'custom';
type SummaryCardItem = {
  key: string;
  label: string;
  value: string;
  description?: string;
  icon: typeof ReceiptText;
  iconClassName?: string;
};

type OperationalRow = {
  label: string;
  value: string | number;
  helper?: string;
};

function OperationalBreakdownCard({
  title,
  description,
  icon: Icon,
  rows,
}: {
  title: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  rows: OperationalRow[];
}) {
  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{title}</CardTitle>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="divide-y rounded-lg border">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{row.label}</p>
                {row.helper && <p className="mt-0.5 text-[11px] text-muted-foreground/80">{row.helper}</p>}
              </div>
              <p className="shrink-0 text-right text-sm font-semibold tabular-nums">{row.value}</p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

interface RegionPathItem {
  id: number;
  name: string;
  level: RegionLevel;
}

const regionLevels: RegionLevel[] = ['province', 'regency', 'district', 'village'];

const shortenLabel = (value: string, length = 10) =>
  value.length > length ? `${value.slice(0, length - 1)}...` : value;

const formatRegionChartLabel = (value: string) =>
  shortenLabel(value.replace(/^Kabupaten\s+/i, 'Kab. '), 14);

const analyticsCategoryOptions = [
  {
    key: 'products' as const,
    title: 'Produk Terlaris',
    description: 'Peringkat menggunakan unit dan nilai bersih setelah retur diproses.',
    icon: Boxes,
  },
  {
    key: 'regions' as const,
    title: 'Provinsi Pembeli Terbanyak',
    description: 'Peringkat wilayah memakai transaksi, unit produk bersih, dan nilai bersih.',
    icon: MapPin,
  },
  {
    key: 'platforms' as const,
    title: 'Penjualan per Platform',
    description: 'Bandingkan transaksi, unit produk bersih, penjualan bersih, dan kontribusi platform.',
    icon: Store,
  },
];

export default function AnalyticsPage() {
  const { user } = useAuth();
  const today = useMemo(() => new Date(), []);
  const [startDate, setStartDate] = useState(
    () => formatLocalDate(new Date(today.getFullYear(), today.getMonth(), 1))
  );
  const [endDate, setEndDate] = useState(() => formatLocalDate(today));
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('month');
  const [selectedCategory, setSelectedCategory] = useState<AnalyticsCategory>(null);
  const [productSearch, setProductSearch] = useState('');
  const [productListFilter, setProductListFilter] = useState<ProductListFilter>('all');
  const deferredProductSearch = useDeferredValue(productSearch);
  const [regionPath, setRegionPath] = useState<RegionPathItem[]>([]);
  const [unmappedDialogOpen, setUnmappedDialogOpen] = useState(false);
  const roleName = String(user?.role || '').toUpperCase();
  const canViewSalesAnalytics = ['ADMIN', 'SUPER_ADMIN', 'DEV'].includes(roleName);

  const regionLevel = regionLevels[Math.min(regionPath.length, regionLevels.length - 1)];
  const activeScope = regionPath.length > 0 ? regionPath[regionPath.length - 1] : undefined;
  const canDrillDown = selectedCategory === 'regions' && regionLevel !== 'village';
  const isDetailView = selectedCategory !== null;

  const analyticsParams = {
    startDate,
    endDate,
    regionLevel,
    ...(activeScope && {
      scopeLevel: activeScope.level,
      scopeRegionId: activeScope.id,
    }),
    ...(selectedCategory === 'products' && deferredProductSearch.trim() && {
      productSearch: deferredProductSearch.trim(),
    }),
    limit: selectedCategory === 'regions' ? 50 : 50,
  };

  const analyticsQuery = useSalesAnalytics(analyticsParams, {
    enabled: isDetailView,
  });
  const operationsQuery = useOperationalAnalytics(
    { startDate, endDate },
    { enabled: true }
  );

  const analytics = analyticsQuery.data?.data;
  const operations = operationsQuery.data?.data;
  const analyticsSummary = {
    totalSales: analytics?.summary?.totalSales ?? 0,
    grossRevenue: analytics?.summary?.grossRevenue ?? 0,
    returnCreditAmount: analytics?.summary?.returnCreditAmount ?? 0,
    totalRevenue: analytics?.summary?.totalRevenue ?? 0,
    totalQuantitySold: analytics?.summary?.totalQuantitySold ?? 0,
    totalQuantityReturned: analytics?.summary?.totalQuantityReturned ?? 0,
    totalComponentQuantitySold: analytics?.summary?.totalComponentQuantitySold ?? 0,
    averageOrderValue: analytics?.summary?.averageOrderValue ?? 0,
    totalProductsSold: analytics?.summary?.totalProductsSold ?? 0,
    totalVariantsSold: analytics?.summary?.totalVariantsSold ?? 0,
    totalRegionsCovered: analytics?.summary?.totalRegionsCovered ?? 0,
    totalPlatformsUsed: analytics?.summary?.totalPlatformsUsed ?? 0,
    mappedSales: analytics?.summary?.mappedSales ?? 0,
    unmappedSales: analytics?.summary?.unmappedSales ?? 0,
    mappingCoverage: analytics?.summary?.mappingCoverage ?? 0,
  };
  const topProducts = Array.isArray(analytics?.topProducts) ? analytics.topProducts : [];
  const topComponents = Array.isArray(analytics?.topComponents) ? analytics.topComponents : [];
  const leastSoldProducts = Array.isArray(analytics?.leastSoldProducts) ? analytics.leastSoldProducts : [];
  const filteredLeastSoldProducts = leastSoldProducts.filter((product) => {
    if (productListFilter === 'unsold' && product.quantitySold !== 0) return false;
    if (productListFilter === 'low-stock' && product.stockOnHand > product.minStock) return false;
    return true;
  });
  const topVariants = Array.isArray(analytics?.topVariants) ? analytics.topVariants : [];
  const topRegions = Array.isArray(analytics?.topRegions) ? analytics.topRegions : [];
  const topPlatforms = Array.isArray(analytics?.topPlatforms) ? analytics.topPlatforms : [];
  const analyticsExportRows = analytics ? [
    ...[
      ['Penjualan', analyticsSummary.totalSales, analyticsSummary.grossRevenue, analyticsSummary.returnCreditAmount, analyticsSummary.totalRevenue],
      ['Unit produk bersih', analyticsSummary.totalQuantitySold, 0, 0, 0],
      ['Unit komponen', analyticsSummary.totalComponentQuantitySold, 0, 0, 0],
      ['Rata-rata nilai pesanan', 0, analyticsSummary.averageOrderValue, 0, analyticsSummary.averageOrderValue],
    ].map(([item, quantity, gross, returns, net]) => ({ section: 'Ringkasan', item, sku: '-', quantity, orders: '', gross, returns, net, detail: '' })),
    ...topProducts.map((item) => ({ section: 'Produk terlaris', item: item.productName, sku: item.sku, quantity: item.quantitySold, orders: item.orderCount, gross: item.grossRevenue, returns: item.returnCreditAmount, net: item.revenue, detail: `Retur unit: ${item.quantityReturned}` })),
    ...filteredLeastSoldProducts.map((item) => ({ section: 'Produk kurang laku', item: item.productName, sku: item.sku, quantity: item.quantitySold, orders: item.orderCount, gross: item.grossRevenue, returns: item.returnCreditAmount, net: item.revenue, detail: `Stok: ${item.stockOnHand} • Minimum: ${item.minStock} • Terakhir terjual: ${item.lastSoldAt || 'Belum pernah'}` })),
    ...topComponents.map((item) => ({ section: 'Komponen', item: item.componentName, sku: '-', quantity: item.quantitySold, orders: item.orderCount, gross: item.revenue, returns: 0, net: item.revenue, detail: '' })),
    ...topVariants.map((item) => ({ section: 'Varian', item: `${item.productName} • ${item.variantName}`, sku: item.sku, quantity: item.quantitySold, orders: item.orderCount, gross: item.grossRevenue, returns: item.returnCreditAmount, net: item.revenue, detail: `Retur unit: ${item.quantityReturned}` })),
    ...topRegions.map((item) => ({ section: `Wilayah ${regionLabels[regionLevel]}`, item: item.regionName, sku: '-', quantity: item.quantityPurchased, orders: item.orderCount, gross: item.grossRevenue, returns: item.returnCreditAmount, net: item.revenue, detail: `Unit retur: ${item.quantityReturned}` })),
    ...topPlatforms.map((item) => ({ section: 'Platform', item: item.platformName, sku: '-', quantity: item.quantitySold, orders: item.orderCount, gross: item.grossRevenue, returns: item.returnCreditAmount, net: item.revenue, detail: `Kontribusi: ${item.revenueShare}%` })),
  ] : [];
  const chartProducts = topProducts.slice(0, 6);
  const chartVariants = topVariants.slice(0, 6);
  const chartRegions = topRegions.slice(0, 6);
  const chartPlatforms = topPlatforms.slice(0, 8);
  const maxProductQuantity = Math.max(...(chartProducts.map((item) => item.quantitySold) || [0]), 1);
  const maxVariantQuantity = Math.max(...(chartVariants.map((item) => item.quantitySold) || [0]), 1);
  const maxRegionOrders = Math.max(...(chartRegions.map((item) => item.orderCount) || [0]), 1);
  const maxPlatformOrders = Math.max(...(chartPlatforms.map((item) => item.orderCount) || [0]), 1);

  const openCategory = (category: Exclude<AnalyticsCategory, null>) => {
    setSelectedCategory(category);
    if (category === 'regions') {
      setRegionPath([]);
    }
  };

  const closeDetailView = () => {
    setSelectedCategory(null);
    setRegionPath([]);
  };

  const selectRegion = (region: AnalyticsRegion) => {
    if (!canDrillDown) return;
    setRegionPath((path) => [
      ...path,
      { id: region.regionId, name: region.regionName, level: regionLevel },
    ]);
  };

  const navigateToRegion = (pathIndex: number) => {
    setRegionPath((path) => path.slice(0, pathIndex + 1));
  };

  const applyPeriodPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'custom') return;
    const now = new Date();
    const from = preset === 'month'
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : preset === 'year'
        ? new Date(now.getFullYear(), 0, 1)
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    setStartDate(formatLocalDate(from));
    setEndDate(formatLocalDate(now));
  };

  const selectedCategoryTitle =
    selectedCategory === 'products'
      ? 'Produk Terlaris'
      : selectedCategory === 'regions'
        ? `${regionLabels[regionLevel]} Pembeli Terbanyak`
        : selectedCategory === 'platforms'
          ? 'Penjualan per Platform'
          : '';

  const unmappedSalesPercentage = analytics
    ? analyticsSummary.totalSales > 0
      ? Math.round((analyticsSummary.unmappedSales / analyticsSummary.totalSales) * 10000) / 100
      : 0
    : 0;

  const summaryCards: SummaryCardItem[] = analytics
    ? selectedCategory === 'products'
      ? [
          {
            key: 'quantity',
            label: 'Unit Produk Bersih',
            value: analyticsSummary.totalQuantitySold.toLocaleString('id-ID'),
            description: `Kotor ${formatNumber(analyticsSummary.totalQuantitySold + analyticsSummary.totalQuantityReturned)} − retur ${formatNumber(analyticsSummary.totalQuantityReturned)}.`,
            icon: Boxes,
            iconClassName: 'text-primary',
          },
          {
            key: 'products',
            label: 'Produk Terjual',
            value: analyticsSummary.totalProductsSold.toLocaleString('id-ID'),
            description: 'Jumlah produk unik yang ikut terjual.',
            icon: ReceiptText,
            iconClassName: 'text-success',
          },
          {
            key: 'variants',
            label: 'Varian Terjual',
            value: analyticsSummary.totalVariantsSold.toLocaleString('id-ID'),
            description: 'Jumlah kombinasi produk-varian yang terjual.',
            icon: BarChart3,
            iconClassName: 'text-info',
          },
          {
            key: 'revenue',
            label: 'Penjualan Bersih',
            value: formatCurrency(analyticsSummary.totalRevenue),
            description: `Kotor ${formatCurrency(analyticsSummary.grossRevenue)} − kredit retur ${formatCurrency(analyticsSummary.returnCreditAmount)}.`,
            icon: Store,
            iconClassName: 'text-warning',
          },
        ]
      : selectedCategory === 'regions'
        ? [
            {
              key: 'sales',
              label: 'Total Transaksi',
              value: analyticsSummary.totalSales.toLocaleString('id-ID'),
              description: 'Jumlah pembelian yang tercatat pada periode ini.',
              icon: ReceiptText,
              iconClassName: 'text-primary',
            },
            {
              key: 'quantity',
              label: 'Unit Produk Bersih',
              value: analyticsSummary.totalQuantitySold.toLocaleString('id-ID'),
              description: 'Unit produk setelah retur diproses dikurangi.',
              icon: BarChart3,
              iconClassName: 'text-success',
            },
            {
              key: 'unmapped-rate',
              label: 'Belum Terpetakan',
              value: `${unmappedSalesPercentage}%`,
              description: analyticsSummary.unmappedSales > 0
                ? `${analyticsSummary.unmappedSales} penjualan belum terpetakan ke wilayah.`
                : 'Tidak ada penjualan yang belum terpetakan ke wilayah.',
              icon: MapPin,
              iconClassName: 'text-info',
            },
            {
              key: 'revenue',
              label: 'Penjualan Bersih',
              value: formatCurrency(analyticsSummary.totalRevenue),
              description: `Kredit retur ${formatCurrency(analyticsSummary.returnCreditAmount)}; cakupan ${analyticsSummary.totalRegionsCovered.toLocaleString('id-ID')} wilayah.`,
              icon: Boxes,
              iconClassName: 'text-warning',
            },
          ]
        : [
            {
              key: 'sales',
              label: 'Total Transaksi',
              value: analyticsSummary.totalSales.toLocaleString('id-ID'),
              description: 'Jumlah transaksi yang tercatat dari seluruh platform pada periode ini.',
              icon: ReceiptText,
              iconClassName: 'text-primary',
            },
            {
              key: 'revenue',
              label: 'Penjualan Bersih',
              value: formatCurrency(analyticsSummary.totalRevenue),
              description: `Kotor ${formatCurrency(analyticsSummary.grossRevenue)} − kredit retur ${formatCurrency(analyticsSummary.returnCreditAmount)}.`,
              icon: BarChart3,
              iconClassName: 'text-success',
            },
            {
              key: 'platforms',
              label: 'Platform Aktif',
              value: analyticsSummary.totalPlatformsUsed.toLocaleString('id-ID'),
              description: 'Jumlah platform yang menghasilkan transaksi pada periode terpilih.',
              icon: Store,
              iconClassName: 'text-info',
            },
            {
              key: 'aov',
              label: 'Rata-rata per Transaksi',
              value: formatCurrency(analyticsSummary.averageOrderValue),
              description: 'Rata-rata nilai penjualan untuk setiap transaksi lintas platform.',
              icon: Boxes,
              iconClassName: 'text-warning',
            },
          ]
    : [];

  return (
    <div className="space-y-6 pb-10">
      <Breadcrumbs items={[{ label: 'Analisa' }]} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Analisa & Operasional</h1>
          <p className="mt-1 text-muted-foreground">Pantau performa penjualan, komplain, retur, stok, pelunasan, dan pinjaman barang dalam satu periode.</p>
        </div>
        {selectedCategory && <ExportExcelButton data={analyticsExportRows} title="Laporan Analisa Penjualan" fileName={`analisa-penjualan-${startDate}-${endDate}`} subtitle={`Periode: ${startDate} s.d. ${endDate} • Wilayah: ${regionLabels[regionLevel]}. Ringkasan, produk, komponen, varian, wilayah, dan platform.`} isLoading={analyticsQuery.isLoading} columns={[
          { header: 'Kelompok', key: 'section', width: 24 }, { header: 'Nama/Indikator', key: 'item', width: 38 },
          { header: 'SKU', key: 'sku', width: 22 }, { header: 'Unit', key: 'quantity', format: 'number', width: 16 },
          { header: 'Pesanan', key: 'orders', format: 'number', width: 16 }, { header: 'Bruto', key: 'gross', format: 'currency', width: 20 },
          { header: 'Kredit Retur', key: 'returns', format: 'currency', width: 20 }, { header: 'Bersih', key: 'net', format: 'currency', width: 20 }, { header: 'Detail', key: 'detail', width: 46 },
        ]} />}
      </div>

      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Periode analisa</h2>
            <p className="text-xs text-muted-foreground">Tanggal mengikuti tanggal transaksi/pengajuan; status adalah kondisi saat ini. Stok juga snapshot saat ini.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="analyticsPreset">Rentang cepat</Label>
              <select
                id="analyticsPreset"
                value={periodPreset}
                onChange={(event) => applyPeriodPreset(event.target.value as PeriodPreset)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="month">Bulan ini</option>
                <option value="last30">30 hari terakhir</option>
                <option value="year">Tahun ini</option>
                <option value="custom">Rentang kustom</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="analyticsStartDate">Dari Tanggal</Label>
              <Input
                id="analyticsStartDate"
                type="date"
                value={startDate}
                max={endDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setPeriodPreset('custom');
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="analyticsEndDate">Sampai Tanggal</Label>
              <Input
                id="analyticsEndDate"
                type="date"
                value={endDate}
                min={startDate}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  setPeriodPreset('custom');
                }}
              />
            </div>
          </div>

        {selectedCategory === 'regions' && (
          <div className="space-y-2">
            <Label>Cakupan Wilayah</Label>
            <div className="flex min-h-11 flex-wrap items-center gap-1 rounded-md border bg-background px-2 py-1">
              {regionPath.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={() => setRegionPath((path) => path.slice(0, -1))}
                  title="Kembali satu tingkat"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="sr-only">Kembali satu tingkat wilayah</span>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => setRegionPath([])}
              >
                Indonesia
              </Button>
              {regionPath.map((item, index) => (
                <div key={`${item.level}-${item.id}`} className="flex items-center gap-1">
                  <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 max-w-52"
                    onClick={() => navigateToRegion(index)}
                  >
                    <span className="truncate">{item.name}</span>
                  </Button>
                </div>
              ))}
              <span className="ml-auto px-2 text-xs font-medium text-muted-foreground">
                {regionLabels[regionLevel]}
              </span>
            </div>
          </div>
        )}
        </CardContent>
      </Card>

      <section aria-labelledby="operational-summary-heading" className="space-y-3">
      <div>
        <h2 id="operational-summary-heading" className="text-xl font-semibold tracking-tight">Ringkasan operasional</h2>
        <p className="text-sm text-muted-foreground">Angka utama lintas modul. Buka rincian di bawah untuk membaca status per proses.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Komplen Aktif</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.complaints.active || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Review: {operations?.complaints.pendingReview || 0} • Ditangani: {operations?.complaints.acceptedByTcp || 0} • Pengganti Dikirim: {operations?.complaints.replacementShipped || 0}
              </p>
            </div>
            <MessageSquareWarning className="h-6 w-6 shrink-0 text-warning" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Retur Aktif</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.returns.active || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Review: {operations?.returns.pendingReview || 0} • Menunggu Barang: {operations?.returns.waitingItemReturn || 0} • Siap Finalisasi: {operations?.returns.itemReceived || 0}
              </p>
            </div>
            <ClipboardList className="h-6 w-6 shrink-0 text-info" />
          </CardContent>
        </Card>


        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Pinjaman Barang Aktif</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.inventoryLoans?.active || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Unit dipinjam: {operations?.inventoryLoans?.borrowedUnits || 0} • Sudah kembali: {operations?.inventoryLoans?.returned || 0} form / {operations?.inventoryLoans?.returnedUnits || 0} unit
              </p>
            </div>
            <Handshake className="h-6 w-6 shrink-0 text-orange-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Display Menunggu Review</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{operationsQuery.isLoading ? '...' : formatNumber(operations?.display?.requests?.pending || 0)}</p>
              <p className="mt-1 text-xs text-muted-foreground">Permintaan: {operations?.display?.requests?.total || 0} • Pengembalian aktif: {operations?.display?.returns?.active || 0}</p>
            </div>
            <Store className="h-6 w-6 shrink-0 text-indigo-600" />
          </CardContent>
        </Card>
      </div>

      <details className="rounded-lg border px-4">
        <summary className="cursor-pointer py-3 text-sm font-medium">Metrik lainnya: stok, pembelian, keuangan</summary>
      <div className="grid grid-cols-1 gap-4 pb-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Kontrol Stok</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.stock?.lowStockProducts || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Stok habis: {operations?.stock?.outOfStockProducts || 0} • Unit online: {operations?.stock?.onlineUnits || 0} • Unit pusat: {operations?.stock?.centerUnits || 0}
              </p>
            </div>
            <PackageSearch className="h-6 w-6 shrink-0 text-rose-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Pembelian</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : formatNumber(operations?.purchases?.total || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Unit masuk: {operations?.purchases?.totalUnits || 0} • Produk: {operations?.purchases?.productCount || 0} • Selesai: {operations?.purchases?.completed || 0}
              </p>
            </div>
            <ShoppingCart className="h-6 w-6 shrink-0 text-emerald-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Pelunasan / Settlement</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : formatCurrency(operations?.settlements?.netAmount || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Request pending: {operations?.settlements?.requests?.pending || 0} • Potongan: {formatCurrency(operations?.settlements?.deductionAmount || 0)}
              </p>
            </div>
            <WalletCards className="h-6 w-6 shrink-0 text-blue-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Pemasukan lain − expense</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : formatCurrency((operations?.finance?.otherIncome?.amount || 0) - (operations?.finance?.expenses?.amount || 0))}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Keuangan non-penjualan; bukan laba atau omzet penjualan.
              </p>
            </div>
            <ReceiptText className="h-6 w-6 shrink-0 text-violet-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Approval / Pengajuan</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.approvals?.pending || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Disetujui: {operations?.approvals?.approved || 0} • Ditolak: {operations?.approvals?.rejected || 0} • Total: {operations?.approvals?.total || 0}
              </p>
            </div>
            <ShieldCheck className="h-6 w-6 shrink-0 text-cyan-600" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">Pergerakan Stok</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {operationsQuery.isLoading ? '...' : (operations?.stock?.movements?.total || 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Masuk: {operations?.stock?.movements?.inUnits || 0} unit • Keluar: {operations?.stock?.movements?.outUnits || 0} unit • Koreksi: {operations?.stock?.movements?.adjustment || 0}
              </p>
            </div>
            <Boxes className="h-6 w-6 shrink-0 text-amber-600" />
          </CardContent>
        </Card>
      </div>
      </details>

      </section>

      {operationsQuery.isError ? (
        <ErrorState
          message="Gagal memuat ringkasan operasional."
          onRetry={() => operationsQuery.refetch()}
        />
      ) : operationsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => <SkeletonCard key={index} />)}
        </div>
      ) : operations ? (
        <details className="rounded-lg border px-4">
          <summary className="cursor-pointer py-3 text-sm font-medium">Rincian status semua modul</summary>
        <div className="space-y-4 pb-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Rincian operasional</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <OperationalBreakdownCard
              title="Penjualan"
              description="Jumlah order per status saat ini."
              icon={ShoppingCart}
              rows={[
                { label: 'Total order', value: formatNumber(operations.sales.total) },
                { label: 'Menunggu diproses', value: formatNumber(operations.sales.awaitingProcessing) },
                { label: 'Sudah diproses', value: formatNumber(operations.sales.processed) },
                { label: 'Lunas', value: formatNumber(operations.sales.settled) },
                { label: 'Selesai', value: formatNumber(operations.sales.completed) },
                { label: 'Dibatalkan / ditolak', value: `${formatNumber(operations.sales.cancelled)} / ${formatNumber(operations.sales.rejected)}` },
              ]}
            />

            <OperationalBreakdownCard
              title="Tiket Retur"
              description="Status tiket dan tenggat saat ini. Overdue dihitung dari tenggat yang lewat dan tiket belum selesai/ditolak."
              icon={ClipboardList}
              rows={[
                { label: 'Total tiket', value: formatNumber(operations.tickets.total) },
                { label: 'Aktif', value: formatNumber(operations.tickets.active) },
                { label: 'Open / diskusi', value: `${formatNumber(operations.tickets.open)} / ${formatNumber(operations.tickets.inDiscussion)}` },
                { label: 'Menunggu / berjalan di PUSAT', value: `${formatNumber(operations.tickets.waitingTcpExecution)} / ${formatNumber(operations.tickets.tcpExecuting)}` },
                { label: 'Terlambat', value: formatNumber(operations.tickets.overdue) },
                { label: 'Selesai / ditolak', value: `${formatNumber(operations.tickets.completed)} / ${formatNumber(operations.tickets.rejected)}` },
              ]}
            />

            <OperationalBreakdownCard
              title="Komplain"
              description="Status komplain dari review PUSAT sampai selesai."
              icon={MessageSquareWarning}
              rows={[
                { label: 'Total komplain', value: formatNumber(operations.complaints.total) },
                { label: 'Aktif', value: formatNumber(operations.complaints.active) },
                { label: 'Menunggu review PUSAT', value: formatNumber(operations.complaints.pendingReview) },
                { label: 'Diterima PUSAT', value: formatNumber(operations.complaints.acceptedByTcp) },
                { label: 'Pengganti dikirim', value: formatNumber(operations.complaints.replacementShipped) },
                { label: 'Menunggu konfirmasi user', value: formatNumber(operations.complaints.waitingUserConfirmation) },
                { label: 'Menunggu konfirmasi terima barang', value: formatNumber(operations.complaints.waitingUserDeliveryConfirmation) },
                { label: 'Monitoring customer', value: formatNumber(operations.complaints.monitoringCustomerConfirmation) },
                { label: 'Perlu follow up', value: formatNumber(operations.complaints.followUpRequired) },
                { label: 'Selesai', value: formatNumber(operations.complaints.completed) },
                { label: 'Jadi retur', value: formatNumber(operations.complaints.convertedToReturn) },
                { label: 'Ditolak', value: formatNumber(operations.complaints.rejected) },
              ]}
            />

            <OperationalBreakdownCard
              title="Retur Penjualan"
              description="Retur penjualan dari proses order pelanggan."
              icon={ClipboardList}
              rows={[
                { label: 'Total retur', value: formatNumber(operations.returns.total) },
                { label: 'Aktif', value: formatNumber(operations.returns.active) },
                { label: 'Menunggu review', value: formatNumber(operations.returns.pendingReview) },
                { label: 'Menunggu barang balik', value: formatNumber(operations.returns.waitingItemReturn) },
                { label: 'Barang diterima', value: formatNumber(operations.returns.itemReceived) },
                { label: 'Restock', value: formatNumber(operations.returns.restocked) },
                { label: 'Rusak', value: formatNumber(operations.returns.damaged) },
                { label: 'Kirim ulang', value: formatNumber(operations.returns.resent) },
                { label: 'Selesai', value: formatNumber(operations.returns.completed) },
                { label: 'Ditolak', value: formatNumber(operations.returns.rejected) },
              ]}
            />

            <OperationalBreakdownCard
              title="Sistem Display"
              description="Permintaan stok Display dan status proses pengembalian unit Display."
              icon={Store}
              rows={[
                { label: 'Total permintaan', value: formatNumber(operations.display.requests.total) },
                { label: 'Menunggu review', value: formatNumber(operations.display.requests.pending) },
                { label: 'Disetujui', value: formatNumber(operations.display.requests.approved) },
                { label: 'Ditolak', value: formatNumber(operations.display.requests.rejected) },
                { label: 'Total unit diminta', value: formatNumber(operations.display.requests.totalUnits) },
                { label: 'Unit masuk', value: formatNumber(operations.display.requests.stockInUnits) },
                { label: 'Unit keluar', value: formatNumber(operations.display.requests.stockOutUnits) },
                { label: 'Unit penyesuaian', value: formatNumber(operations.display.requests.adjustmentUnits) },
                { label: 'Total form pengembalian', value: formatNumber(operations.display.returns.total) },
                { label: 'Draft / siap dikirim', value: `${operations.display.returns.draft} / ${operations.display.returns.readyToSend}` },
                { label: 'Terkirim / diterima', value: `${operations.display.returns.sent} / ${operations.display.returns.received}` },
                { label: 'Selesai / dibatalkan', value: `${operations.display.returns.completed} / ${operations.display.returns.cancelled}` },
              ]}
            />


            <OperationalBreakdownCard
              title="Pinjaman Barang"
              description="Form pinjam barang toko dan status pengembaliannya."
              icon={Handshake}
              rows={[
                { label: 'Total form', value: formatNumber(operations.inventoryLoans.total) },
                { label: 'Aktif / masih dipinjam', value: formatNumber(operations.inventoryLoans.active) },
                { label: 'Form dipinjam', value: formatNumber(operations.inventoryLoans.borrowed) },
                { label: 'Form dikembalikan', value: formatNumber(operations.inventoryLoans.returned) },
                { label: 'Form dibatalkan', value: formatNumber(operations.inventoryLoans.cancelled) },
                { label: 'Total unit', value: formatNumber(operations.inventoryLoans.totalUnits) },
                { label: 'Unit masih dipinjam', value: formatNumber(operations.inventoryLoans.borrowedUnits) },
                { label: 'Unit sudah kembali', value: formatNumber(operations.inventoryLoans.returnedUnits) },
              ]}
            />

            <OperationalBreakdownCard
              title="Stok"
              description="Kondisi stok produk, varian, dan stok pusat."
              icon={PackageSearch}
              rows={[
                { label: 'Produk aktif', value: formatNumber(operations.stock.activeProducts) },
                { label: 'Produk nonaktif', value: formatNumber(operations.stock.inactiveProducts) },
                { label: 'Produk stok menipis', value: formatNumber(operations.stock.lowStockProducts) },
                { label: 'Produk stok habis', value: formatNumber(operations.stock.outOfStockProducts) },
                { label: 'Unit stok online', value: formatNumber(operations.stock.onlineUnits) },
                { label: 'Unit stok varian', value: formatNumber(operations.stock.variantUnits) },
                { label: 'Unit stok pusat', value: formatNumber(operations.stock.centerUnits) },
              ]}
            />

            <OperationalBreakdownCard
              title="Pergerakan Stok"
              description="Jumlah transaksi stok masuk, keluar, dan koreksi."
              icon={Boxes}
              rows={[
                { label: 'Total aktivitas', value: formatNumber(operations.stock.movements.total) },
                { label: 'Aktivitas masuk', value: formatNumber(operations.stock.movements.in), helper: `${formatNumber(operations.stock.movements.inUnits)} unit` },
                { label: 'Aktivitas keluar', value: formatNumber(operations.stock.movements.out), helper: `${formatNumber(operations.stock.movements.outUnits)} unit` },
                { label: 'Aktivitas koreksi', value: formatNumber(operations.stock.movements.adjustment), helper: `${formatNumber(operations.stock.movements.adjustmentUnits)} unit` },
              ]}
            />

            <OperationalBreakdownCard
              title="Pembelian"
              description="Jumlah pengajuan pada periode terpilih; unit dan nilai hanya dari pembelian selesai."
              icon={ShoppingCart}
              rows={[
                { label: 'Total form pembelian', value: formatNumber(operations.purchases.total) },
                { label: 'Total unit masuk', value: formatNumber(operations.purchases.totalUnits) },
                { label: 'Produk berbeda', value: formatNumber(operations.purchases.productCount) },
                { label: 'Baris item', value: formatNumber(operations.purchases.itemLines) },
                { label: 'Pending', value: formatNumber(operations.purchases.pending) },
                { label: 'Selesai', value: formatNumber(operations.purchases.completed) },
                { label: 'Batal', value: formatNumber(operations.purchases.cancelled) },
                { label: 'Nilai tercatat', value: formatCurrency(operations.purchases.amount), helper: 'Terisi jika harga pembelian diinput.' },
              ]}
            />

            <OperationalBreakdownCard
              title="Pelunasan / Settlement"
              description="Pelunasan order dan pengajuan pelunasan."
              icon={WalletCards}
              rows={[
                { label: 'Total settlement', value: formatNumber(operations.settlements.total) },
                { label: 'Nilai bersih', value: formatCurrency(operations.settlements.netAmount) },
                { label: 'Total potongan', value: formatCurrency(operations.settlements.deductionAmount) },
                { label: 'Request total', value: formatNumber(operations.settlements.requests.total) },
                { label: 'Request pending', value: formatNumber(operations.settlements.requests.pending) },
                { label: 'Request disetujui', value: formatNumber(operations.settlements.requests.approved) },
                { label: 'Request ditolak', value: formatNumber(operations.settlements.requests.rejected) },
              ]}
            />

            <OperationalBreakdownCard
              title="Keuangan non-penjualan"
              description="Expense, pemasukan lain, dan rekonsiliasi buku bank."
              icon={ReceiptText}
              rows={[
                { label: 'Total expense', value: formatNumber(operations.finance.expenses.total) },
                { label: 'Nilai expense', value: formatCurrency(operations.finance.expenses.amount) },
                { label: 'Pemasukan lain dikurangi expense', value: formatCurrency(operations.finance.otherIncome.amount - operations.finance.expenses.amount), helper: 'Bukan laba/omzet penjualan.' },
                { label: 'Total pemasukan lain', value: formatNumber(operations.finance.otherIncome.total) },
                { label: 'Nilai pemasukan lain', value: formatCurrency(operations.finance.otherIncome.amount) },
                { label: 'Buku bank total', value: formatNumber(operations.finance.bankBook.total) },
                { label: 'Buku bank cocok', value: formatNumber(operations.finance.bankBook.matched) },
                { label: 'Buku bank batal', value: formatNumber(operations.finance.bankBook.cancelled) },
                { label: 'Selisih buku bank', value: formatCurrency(operations.finance.bankBook.differenceAmount) },
                { label: 'Nilai retur dikreditkan', value: formatCurrency(operations.finance.returnAccounting.creditAmount) },
                { label: 'Kredit yang mengurangi piutang', value: formatCurrency(operations.finance.returnAccounting.receivableCreditAmount) },
                { label: 'Refund retur menunggu bayar', value: formatCurrency(operations.finance.returnAccounting.refundDueOutstanding) },
                { label: 'Refund dibayar periode ini', value: formatCurrency(operations.finance.returnAccounting.refundPaidInPeriod) },
              ]}
            />

            <OperationalBreakdownCard
              title="Approval / Pengajuan"
              description="Semua request perubahan yang membutuhkan persetujuan."
              icon={ShieldCheck}
              rows={[
                { label: 'Total pengajuan', value: formatNumber(operations.approvals.total) },
                { label: 'Pending', value: formatNumber(operations.approvals.pending) },
                { label: 'Disetujui', value: formatNumber(operations.approvals.approved) },
                { label: 'Ditolak', value: formatNumber(operations.approvals.rejected) },
              ]}
            />
          </div>
        </div>
        </details>
      ) : null}

      {!isDetailView ? (
        canViewSalesAnalytics ? (
          <section aria-labelledby="sales-analysis-heading" className="space-y-4">
            <div>
              <h2 id="sales-analysis-heading" className="text-xl font-semibold tracking-tight">Analisa penjualan</h2>
              <p className="text-sm text-muted-foreground">Pilih laporan untuk melihat rincian. Semua angka penjualan mengikuti periode di atas.</p>
            </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {analyticsCategoryOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                className="rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                onClick={() => openCategory(option.key)}
              >
                <Card className="h-full border transition-colors hover:border-primary hover:bg-primary/5">
                  <CardHeader className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <option.icon className="h-5 w-5" />
                      </div>
                      <ChevronRight className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <CardTitle className="text-xl">{option.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-6 text-muted-foreground">{option.description}</p>
                    <p className="mt-3 text-sm font-medium text-primary">Klik untuk membuka laporan <span aria-hidden="true">→</span></p>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>
          </section>
        ) : (
          <Card>
            <CardContent className="p-6">
              <EmptyState
                icon={BarChart3}
                title="Ringkasan operasional sudah ditampilkan"
                description="Analisa penjualan detail hanya ditampilkan untuk role admin, super admin, dan dev. Role operasional tetap bisa melihat komplain, retur, stok, pelunasan, dan pinjaman barang aktif."
              />
            </CardContent>
          </Card>
        )
      ) : analyticsQuery.isError ? (
        <ErrorState
          message="Gagal memuat data analisa."
          onRetry={() => analyticsQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={closeDetailView}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Kembali ke Laporan
            </Button>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">{selectedCategoryTitle}</h2>
              <p className="text-sm text-muted-foreground">
                {selectedCategory === 'regions'
                  ? activeScope
                    ? `Dalam ${activeScope.name}`
                    : 'Melihat sebaran pembelian dari seluruh Indonesia.'
                  : selectedCategory === 'products'
                    ? 'Melihat performa produk dan varian yang terjual pada periode yang dipilih.'
                    : selectedCategory === 'platforms'
                      ? 'Membandingkan performa penjualan antar platform pada periode yang dipilih.'
                    : 'Periode sesuai filter tanggal yang dipilih.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {analyticsQuery.isLoading || !analytics ? (
              Array.from({ length: 4 }).map((_, index) => <SkeletonCard key={index} />)
            ) : (
              <>
                {summaryCards.map((card) => (
                  <Card key={card.key}>
                    <CardContent className="flex items-start justify-between gap-4 p-5">
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{card.label}</p>
                        <p className="mt-1 text-2xl font-bold tabular-nums break-words">{card.value}</p>
                        {selectedCategory === 'regions' && card.key === 'unmapped-rate' && analyticsSummary.unmappedSales > 0 && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={() => setUnmappedDialogOpen(true)}
                          >
                            Lihat rincian
                          </Button>
                        )}
                      </div>
                      <card.icon className={`h-6 w-6 shrink-0 ${card.iconClassName || 'text-primary'}`} />
                    </CardContent>
                  </Card>
                ))}
              </>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Status penjualan saat ini untuk transaksi dalam periode: menunggu {formatNumber(analytics?.salesWorkflow.awaitingProcessing || 0)} · diproses {formatNumber(analytics?.salesWorkflow.processed || 0)} · lunas {formatNumber(analytics?.salesWorkflow.settled || 0)} · selesai {formatNumber(analytics?.salesWorkflow.completed || 0)} · batal/ditolak {formatNumber((analytics?.salesWorkflow.cancelled || 0) + (analytics?.salesWorkflow.rejected || 0))}. Nilai dan unit bersih memperhitungkan retur yang diproses pada periode ini, termasuk retur dari penjualan sebelumnya.
          </p>

          {selectedCategory === 'products' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Produk Terlaris</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Menampilkan produk yang paling laku berdasarkan jumlah unit terjual pada periode terpilih.
                </p>
              </CardHeader>
              <CardContent>
                {analyticsQuery.isLoading || !analytics ? (
                  <SkeletonChart />
                ) : topProducts.length === 0 ? (
                  <EmptyState
                    icon={Boxes}
                    title="Belum ada data produk"
                    description="Tidak ada penjualan aktif pada periode ini."
                  />
                ) : (
                  <>
                    <details className="mb-3 rounded-md border px-3">
                      <summary className="cursor-pointer py-3 text-sm font-medium">Lihat grafik produk</summary>
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartProducts}
                          margin={{ top: 28, right: 8, bottom: 16, left: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                          <XAxis
                            type="category"
                            dataKey="productName"
                            interval={0}
                            height={44}
                            tickMargin={8}
                            tick={{ fontSize: 10 }}
                            tickFormatter={(value) => shortenLabel(value, 10)}
                          />
                          <YAxis type="number" domain={['dataMin', maxProductQuantity]} allowDecimals={false} width={42} />
                          <Tooltip
                            formatter={(value, name) => [
                              name === 'quantitySold' ? `${value} unit` : value,
                              'Unit Bersih',
                            ]}
                            labelFormatter={(label) => `Produk: ${String(label)}`}
                            contentStyle={{
                              backgroundColor: 'var(--card)',
                              border: '1px solid var(--border)',
                              borderRadius: 6,
                            }}
                          />
                          <Bar
                            dataKey="quantitySold"
                            name="Terjual"
                            fill="var(--primary)"
                            maxBarSize={48}
                            radius={[4, 4, 0, 0]}
                          >
                            <LabelList
                              dataKey="quantitySold"
                              position="top"
                              className="fill-foreground"
                              fontSize={11}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    </details>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[820px] table-fixed text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="w-[38%] py-2 font-medium">Produk</th>
                            <th className="py-2 text-right font-medium">Unit Bersih</th>
                            <th className="py-2 text-right font-medium">Transaksi Terkait</th>
                            <th className="py-2 text-right font-medium">Penjualan Bersih</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topProducts.map((item) => (
                            <tr key={item.productId} className="border-b last:border-0">
                              <td className="py-2.5">
                                <div className="break-words font-medium">{item.productName}</div>
                                <div className="text-xs text-muted-foreground">{item.sku}</div>
                              </td>
                              <td className="py-2.5 text-right tabular-nums">
                                {formatNumber(item.quantitySold)}
                                <div className="text-xs text-muted-foreground">Kotor {formatNumber(item.grossQuantitySold)} · retur {formatNumber(item.quantityReturned)}</div>
                              </td>
                              <td className="py-2.5 text-right tabular-nums">{item.orderCount}</td>
                              <td className="py-2.5 text-right tabular-nums">
                                {formatCurrency(item.revenue)}
                                <div className="text-xs text-muted-foreground">Retur {formatCurrency(item.returnCreditAmount)}</div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <details className="mt-6 rounded-md border px-3">
                      <summary className="cursor-pointer py-3 text-sm font-medium">
                        Penjualan komponen <span className="text-muted-foreground">({formatNumber(analyticsSummary.totalComponentQuantitySold)} unit)</span>
                      </summary>
                      {topComponents.length === 0 ? (
                        <p className="pb-3 text-sm text-muted-foreground">Tidak ada penjualan komponen pada periode ini.</p>
                      ) : (
                        <div className="overflow-x-auto pb-3">
                          <table className="w-full min-w-[560px] text-sm">
                            <thead>
                              <tr className="border-b text-left text-muted-foreground">
                                <th className="py-2 font-medium">Komponen</th>
                                <th className="py-2 text-right font-medium">Unit</th>
                                <th className="py-2 text-right font-medium">Transaksi</th>
                                <th className="py-2 text-right font-medium">Nilai</th>
                              </tr>
                            </thead>
                            <tbody>
                              {topComponents.map((item) => (
                                <tr key={item.componentName} className="border-b last:border-0">
                                  <td className="py-2.5 font-medium">{item.componentName}</td>
                                  <td className="py-2.5 text-right tabular-nums">{formatNumber(item.quantitySold)}</td>
                                  <td className="py-2.5 text-right tabular-nums">{formatNumber(item.orderCount)}</td>
                                  <td className="py-2.5 text-right tabular-nums">{formatCurrency(item.revenue)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </details>

                    <div className="mt-8 border-t pt-6">
                      <div className="mb-4">
                        <h3 className="text-lg font-semibold">Produk Paling Tidak Laku</h3>
                        <p className="text-sm text-muted-foreground">Produk aktif dengan stok, diurutkan dari unit terjual paling sedikit dalam periode terpilih.</p>
                      </div>
                      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                        <div className="min-w-0 flex-1">
                          <Input
                            id="least-sold-search"
                            type="search"
                            value={productSearch}
                            onChange={(event) => setProductSearch(event.target.value)}
                            placeholder="Cari nama produk atau SKU"
                            aria-label="Cari produk berdasarkan nama atau SKU"
                          />
                        </div>
                        <div className="sm:w-64">
                          <select
                            id="least-sold-filter"
                            value={productListFilter}
                            onChange={(event) => setProductListFilter(event.target.value as ProductListFilter)}
                            aria-label="Filter status produk"
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="all">Semua produk</option>
                            <option value="unsold">Belum terjual pada periode ini</option>
                            <option value="low-stock">Stok menipis</option>
                          </select>
                        </div>
                        {(productSearch || productListFilter !== 'all') && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="shrink-0"
                            onClick={() => {
                              setProductSearch('');
                              setProductListFilter('all');
                            }}
                          >
                            Reset
                          </Button>
                        )}
                      </div>
                      {analyticsQuery.isLoading || !analytics ? (
                        <SkeletonChart />
                      ) : leastSoldProducts.length === 0 ? (
                        <EmptyState
                          icon={PackageSearch}
                          title={productSearch ? 'Produk tidak ditemukan' : 'Tidak ada produk aktif dengan stok'}
                          description={productSearch ? 'Coba kata kunci nama atau SKU lain.' : 'Produk tanpa stok tidak dimasukkan ke daftar prioritas ini.'}
                        />
                      ) : filteredLeastSoldProducts.length === 0 ? (
                        <EmptyState
                          icon={PackageSearch}
                          title="Tidak ada hasil untuk filter ini"
                          description="Ubah pilihan filter atau hapus filter untuk melihat kembali semua produk dalam daftar."
                        />
                      ) : (
                        <div className="overflow-x-auto rounded-lg border">
                          <table className="w-full min-w-[900px] text-sm">
                            <thead className="bg-muted/40">
                              <tr className="border-b text-left text-muted-foreground">
                                <th className="px-3 py-2.5 font-medium">Produk</th>
                                <th className="px-3 py-2.5 text-right font-medium">Unit Bersih</th>
                                <th className="px-3 py-2.5 text-right font-medium">Stok Saat Ini</th>
                                <th className="px-3 py-2.5 text-right font-medium">Transaksi</th>
                                <th className="px-3 py-2.5 text-right font-medium">Penjualan Bersih</th>
                                <th className="px-3 py-2.5 text-right font-medium">Terakhir di Periode</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredLeastSoldProducts.map((item) => (
                                <tr key={item.productId} className="border-b last:border-0">
                                  <td className="px-3 py-2.5">
                                    <div className="font-medium">{item.productName}</div>
                                    <div className="text-xs text-muted-foreground">{item.sku}</div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right tabular-nums">
                                    {formatNumber(item.quantitySold)}
                                    <div className="text-xs text-muted-foreground">Kotor {formatNumber(item.grossQuantitySold)} · retur {formatNumber(item.quantityReturned)}</div>
                                    {item.quantitySold === 0 && <span className="ml-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700">Belum terjual</span>}
                                  </td>
                                  <td className="px-3 py-2.5 text-right tabular-nums">
                                    {formatNumber(item.stockOnHand)}
                                    {item.stockOnHand <= item.minStock && <span className="ml-1 text-xs text-amber-600">(menipis)</span>}
                                  </td>
                                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(item.orderCount)}</td>
                                  <td className="px-3 py-2.5 text-right tabular-nums">
                                    {formatCurrency(item.revenue)}
                                    <div className="text-xs text-muted-foreground">Retur {formatCurrency(item.returnCreditAmount)}</div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right text-muted-foreground">
                                    {item.lastSoldAt ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(item.lastSoldAt)) : 'Tidak ada transaksi periode ini'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <details className="mt-8 border-t pt-4">
                      <summary className="cursor-pointer text-lg font-semibold">Lihat performa varian</summary>
                      <div className="pt-4">
                      <div className="mb-4">
                <h3 className="text-lg font-semibold">Performa Varian</h3>
                      </div>

                      {topVariants.length === 0 ? (
                        <EmptyState
                          icon={Boxes}
                          title="Belum ada data varian"
                          description="Tidak ada penjualan varian pada periode ini."
                        />
                      ) : (
                        <>
                          <details className="mb-3 rounded-md border px-3">
                            <summary className="cursor-pointer py-3 text-sm font-medium">Lihat grafik varian</summary>
                          <div className="h-[320px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart
                                data={chartVariants.map((item) => ({
                                  ...item,
                                  label: `${item.productName} - ${item.variantName}`,
                                }))}
                                margin={{ top: 28, right: 8, bottom: 16, left: 0 }}
                              >
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                                <XAxis
                                  type="category"
                                  dataKey="label"
                                  interval={0}
                                  height={44}
                                  tickMargin={8}
                                  tick={{ fontSize: 10 }}
                                  tickFormatter={(value) => shortenLabel(value, 12)}
                                />
                                <YAxis type="number" domain={[0, maxVariantQuantity]} allowDecimals={false} width={42} />
                                <Tooltip
                                  formatter={(value) => [`${value} unit`, 'Unit Bersih']}
                                  labelFormatter={(label) => `Varian: ${String(label)}`}
                                  contentStyle={{
                                    backgroundColor: 'var(--card)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 6,
                                  }}
                                />
                                <Bar
                                  dataKey="quantitySold"
                                  name="Terjual"
                                  fill="var(--warning)"
                                  maxBarSize={48}
                                  radius={[4, 4, 0, 0]}
                                >
                                  <LabelList
                                    dataKey="quantitySold"
                                    position="top"
                                    className="fill-foreground"
                                    fontSize={11}
                                  />
                                </Bar>
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                          </details>
                          <div className="mt-4 overflow-x-auto">
                            <table className="w-full min-w-[820px] table-fixed text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th className="w-[30%] py-2 font-medium">Produk</th>
                                  <th className="w-[24%] py-2 font-medium">Varian</th>
                                  <th className="py-2 text-right font-medium">Unit Bersih</th>
                                  <th className="py-2 text-right font-medium">Transaksi Terkait</th>
                                  <th className="py-2 text-right font-medium">Nilai Bersih</th>
                                </tr>
                              </thead>
                              <tbody>
                                {topVariants.map((item, index) => (
                                  <tr key={`${item.productId}-${item.variantName}-${index}`} className="border-b last:border-0">
                                    <td className="py-2.5">
                                      <div className="break-words font-medium">{item.productName}</div>
                                      <div className="text-xs text-muted-foreground">{item.sku}</div>
                                    </td>
                                    <td className="py-2.5">{item.variantName}</td>
                                    <td className="py-2.5 text-right tabular-nums">{formatNumber(item.quantitySold)}<div className="text-xs text-muted-foreground">Kotor {formatNumber(item.grossQuantitySold)} · retur {formatNumber(item.quantityReturned)}</div></td>
                                    <td className="py-2.5 text-right tabular-nums">{item.orderCount}</td>
                                    <td className="py-2.5 text-right tabular-nums">{formatCurrency(item.revenue)}<div className="text-xs text-muted-foreground">Retur {formatCurrency(item.returnCreditAmount)}</div></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                      </div>
                    </details>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {selectedCategory === 'regions' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{regionLabels[regionLevel]} Pembeli Terbanyak</CardTitle>
                <p className="text-sm text-muted-foreground">
                  {activeScope
                    ? `Menampilkan wilayah dengan pembelian terbanyak di dalam ${activeScope.name}.`
                    : 'Menampilkan wilayah dengan pembelian terbanyak pada periode terpilih.'}
                </p>
              </CardHeader>
              <CardContent>
                {analyticsQuery.isLoading || !analytics ? (
                  <SkeletonChart />
                ) : topRegions.length === 0 ? (
                  <EmptyState
                    icon={MapPin}
                    title="Belum ada data wilayah"
                    description="Penjualan lama tanpa pilihan wilayah tidak masuk peringkat wilayah."
                  />
                ) : (
                  <>
                    <details className="mb-3 rounded-md border px-3">
                      <summary className="cursor-pointer py-3 text-sm font-medium">Lihat grafik wilayah</summary>
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartRegions}
                          margin={{ top: 28, right: 8, bottom: 16, left: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                          <XAxis
                            type="category"
                            dataKey="regionName"
                            interval={0}
                            height={44}
                            tickMargin={8}
                            tick={{ fontSize: 10 }}
                            tickFormatter={formatRegionChartLabel}
                          />
                          <YAxis type="number" domain={[0, maxRegionOrders]} allowDecimals={false} width={42} />
                          <Tooltip
                            formatter={(value) => [`${value} transaksi`, 'Transaksi Penjualan']}
                            labelFormatter={(label) => `${regionLabels[regionLevel]}: ${String(label)}`}
                            contentStyle={{
                              backgroundColor: 'var(--card)',
                              border: '1px solid var(--border)',
                              borderRadius: 6,
                            }}
                          />
                          <Bar
                            dataKey="orderCount"
                            name="Transaksi Penjualan"
                            fill="var(--success)"
                            maxBarSize={48}
                            radius={[4, 4, 0, 0]}
                            cursor={canDrillDown ? 'pointer' : 'default'}
                            onClick={(entry) => {
                              const item = (entry as { payload?: AnalyticsRegion }).payload;
                              if (item) selectRegion(item);
                            }}
                          >
                            <LabelList
                              dataKey="orderCount"
                              position="top"
                              className="fill-foreground"
                              fontSize={11}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    </details>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[760px] table-fixed text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="w-[38%] py-2 font-medium">{regionLabels[regionLevel]}</th>
                            <th className="py-2 text-right font-medium">Transaksi Penjualan</th>
                            <th className="py-2 text-right font-medium">Unit Produk Bersih</th>
                            <th className="py-2 text-right font-medium">Penjualan Bersih</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topRegions.map((item) => (
                            <tr key={item.regionId} className="border-b last:border-0">
                              <td className="font-medium">
                                {canDrillDown ? (
                                  <button
                                    type="button"
                                    className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                    onClick={() => selectRegion(item)}
                                  >
                                    <span>{item.regionName}</span>
                                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span className="block py-2.5">{item.regionName}</span>
                                )}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">{item.orderCount}</td>
                              <td className="py-2.5 text-right tabular-nums">{formatNumber(item.quantityPurchased)}<div className="text-xs text-muted-foreground">Kotor {formatNumber(item.grossQuantity)} · retur {formatNumber(item.quantityReturned)}</div></td>
                              <td className="py-2.5 text-right tabular-nums">{formatCurrency(item.revenue)}<div className="text-xs text-muted-foreground">Retur {formatCurrency(item.returnCreditAmount)}</div></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {selectedCategory === 'platforms' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Penjualan per Platform</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Menampilkan performa setiap platform berdasarkan transaksi, unit terjual, dan nilai penjualan.
                </p>
              </CardHeader>
              <CardContent>
                {analyticsQuery.isLoading || !analytics ? (
                  <SkeletonChart />
                ) : topPlatforms.length === 0 ? (
                  <EmptyState
                    icon={Store}
                    title="Belum ada data platform"
                    description="Tidak ada penjualan aktif pada periode ini."
                  />
                ) : (
                  <>
                    <details className="mb-3 rounded-md border px-3">
                      <summary className="cursor-pointer py-3 text-sm font-medium">Lihat grafik platform</summary>
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartPlatforms}
                          margin={{ top: 28, right: 8, bottom: 16, left: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                          <XAxis
                            type="category"
                            dataKey="platformName"
                            interval={0}
                            height={44}
                            tickMargin={8}
                            tick={{ fontSize: 10 }}
                            tickFormatter={(value) => shortenLabel(value, 12)}
                          />
                          <YAxis type="number" domain={[0, maxPlatformOrders]} allowDecimals={false} width={42} />
                          <Tooltip
                            formatter={(value) => [`${value} transaksi`, 'Transaksi Penjualan']}
                            labelFormatter={(label) => `Platform: ${String(label)}`}
                            contentStyle={{
                              backgroundColor: 'var(--card)',
                              border: '1px solid var(--border)',
                              borderRadius: 6,
                            }}
                          />
                          <Bar
                            dataKey="orderCount"
                            name="Transaksi Penjualan"
                            fill="var(--info)"
                            maxBarSize={56}
                            radius={[4, 4, 0, 0]}
                          >
                            <LabelList
                              dataKey="orderCount"
                              position="top"
                              className="fill-foreground"
                              fontSize={11}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    </details>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[760px] table-fixed text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="w-[28%] py-2 font-medium">Platform</th>
                            <th className="py-2 text-right font-medium">Transaksi Penjualan</th>
                            <th className="py-2 text-right font-medium">Unit Produk Bersih</th>
                            <th className="py-2 text-right font-medium">Penjualan Bersih</th>
                            <th className="py-2 text-right font-medium">Rata-rata per Transaksi</th>
                            <th className="py-2 text-right font-medium">Kontribusi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topPlatforms.map((item) => (
                            <tr key={item.platformName} className="border-b last:border-0">
                              <td className="break-words py-2.5 font-medium">{item.platformName}</td>
                              <td className="py-2.5 text-right tabular-nums">{item.orderCount}</td>
                              <td className="py-2.5 text-right tabular-nums">{formatNumber(item.quantitySold)}<div className="text-xs text-muted-foreground">Retur {formatNumber(item.quantityReturned)}</div></td>
                              <td className="py-2.5 text-right tabular-nums">{formatCurrency(item.revenue)}<div className="text-xs text-muted-foreground">Retur {formatCurrency(item.returnCreditAmount)}</div></td>
                              <td className="py-2.5 text-right tabular-nums">
                                {formatCurrency(item.averageOrderValue)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums">{item.revenueShare}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <UnmappedSalesDialog
        open={unmappedDialogOpen}
        onOpenChange={setUnmappedDialogOpen}
        params={analyticsParams}
        targetLabel={regionLabels[regionLevel]}
      />
    </div>
  );
}
