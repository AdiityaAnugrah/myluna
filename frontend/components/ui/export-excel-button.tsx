'use client';

import { useState } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { exportReportToExcel, ReportExportColumn } from '@/lib/utils/exportUtils';

interface ExportExcelButtonProps<T extends Record<string, any>> {
  data: T[];
  columns: ReportExportColumn<T>[];
  fileName: string;
  title: string;
  subtitle?: string;
  isLoading?: boolean;
  loadAll?: () => Promise<T[]>;
  label?: string;
  className?: string;
}

export function ExportExcelButton<T extends Record<string, any>>({
  data,
  columns,
  fileName,
  title,
  subtitle,
  isLoading = false,
  loadAll,
  label = 'Export Excel',
  className,
}: ExportExcelButtonProps<T>) {
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (exporting || isLoading) return;
    setExporting(true);
    try {
      const rows = loadAll ? await loadAll() : data;
      if (rows.length === 0) {
        toast.info('Tidak ada data untuk diekspor pada filter yang dipilih.');
        return;
      }
      await exportReportToExcel(rows, columns, fileName, title, subtitle);
      toast.success(`Excel siap diunduh (${rows.length.toLocaleString('id-ID')} baris).`);
    } catch (error) {
      console.error(`Gagal mengekspor ${title}:`, error);
      toast.error('Ekspor Excel gagal. Silakan coba lagi.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleExport}
      disabled={isLoading || exporting}
      className={className || 'border-emerald-600 text-emerald-700 hover:bg-emerald-50'}
    >
      {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
      {exporting ? 'Menyusun Excel...' : label}
      {!exporting && <Download className="ml-2 h-4 w-4" />}
    </Button>
  );
}
