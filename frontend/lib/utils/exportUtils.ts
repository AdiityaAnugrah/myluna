import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ReportExportColumn<T extends Record<string, any>> {
  header: string;
  key: keyof T | string;
  width?: number;
  format?: 'date' | 'currency' | 'number' | 'text';
}

/** Creates a consistent, print-ready workbook for operational list/report exports. */
export async function exportReportToExcel<T extends Record<string, any>>(
  data: T[],
  columns: ReportExportColumn<T>[],
  fileName: string,
  title: string,
  subtitle?: string,
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MyLuna';
  workbook.subject = title;
  workbook.created = new Date();
  const worksheet = workbook.addWorksheet('Laporan', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const endColumn = columns.length;
  const lastColumn = worksheet.getColumn(endColumn).letter;

  worksheet.mergeCells(`A1:${lastColumn}1`);
  const titleCell = worksheet.getCell('A1');
  titleCell.value = title.toLocaleUpperCase('id-ID');
  titleCell.font = { name: 'Aptos Display', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  worksheet.getRow(1).height = 36;

  worksheet.mergeCells(`A2:${lastColumn}2`);
  const subtitleCell = worksheet.getCell('A2');
  subtitleCell.value = subtitle || 'Laporan operasional MyLuna';
  subtitleCell.font = { size: 10, italic: true, color: { argb: 'FF64748B' } };
  subtitleCell.alignment = { vertical: 'middle', wrapText: true };
  worksheet.getRow(2).height = 24;
  worksheet.mergeCells(`A3:${lastColumn}3`);
  worksheet.getCell('A3').value = `Jumlah data: ${data.length.toLocaleString('id-ID')}  •  Diekspor: ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date())}`;
  worksheet.getCell('A3').font = { size: 9, color: { argb: 'FF475569' } };
  worksheet.getRow(3).height = 20;

  worksheet.columns = columns.map((column) => ({ key: String(column.key), width: column.width || 18 }));
  const headerRow = worksheet.getRow(5);
  headerRow.values = columns.map((column) => column.header);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFB45309' } } };
  });

  const getValue = (row: T, key: string): unknown => key.split('.').reduce<unknown>((value, part) => {
    if (value && typeof value === 'object') return (value as Record<string, unknown>)[part];
    return undefined;
  }, row);
  data.forEach((item, index) => {
    const row = worksheet.addRow(columns.map((column) => {
      const value = getValue(item, String(column.key));
      if (value === null || value === undefined || value === '') return '-';
      if (column.format === 'date') {
        const date = value instanceof Date ? value : new Date(String(value));
        return Number.isNaN(date.getTime()) ? String(value) : date;
      }
      if (column.format === 'currency' || column.format === 'number') {
        const number = Number(value);
        return Number.isFinite(number) ? number : String(value);
      }
      if (typeof value === 'object') return JSON.stringify(value);
      return value;
    }));
    row.height = 22;
    row.eachCell((cell, columnNumber) => {
      cell.font = { size: 10, color: { argb: 'FF334155' } };
      cell.alignment = { vertical: 'middle', wrapText: columns[columnNumber - 1]?.width ? columns[columnNumber - 1].width! > 32 : false };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
      if (index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      const column = columns[columnNumber - 1];
      if (column?.format === 'date' && cell.value instanceof Date) cell.numFmt = 'dd mmm yyyy hh:mm';
      if (column?.format === 'currency') cell.numFmt = '"Rp" #,##0;[Red]-"Rp" #,##0;"Rp" 0';
      if (column?.format === 'number') cell.numFmt = '#,##0;[Red]-#,##0;0';
    });
  });

  worksheet.autoFilter = { from: `A5`, to: `${lastColumn}${Math.max(5, data.length + 5)}` };
  worksheet.pageSetup.printTitlesRow = '1:5';
  worksheet.pageSetup.margins = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };
  worksheet.headerFooter.oddFooter = '&LMyLuna • Laporan&RHalaman &P dari &N';

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `${fileName}.xlsx`);
}

/**
 * Export data to Excel file
 */
export async function exportToExcel<T extends Record<string, any>>(
  data: T[],
  columns: { header: string; key: keyof T; width?: number }[],
  fileName: string,
  sheetName: string = 'Sheet1'
): Promise<void> {
  await exportReportToExcel(
    data,
    columns.map((column) => ({ ...column, key: String(column.key) })),
    fileName,
    sheetName,
    'Laporan ekspor dari MyLuna.',
  );
}

/**
 * Export data to PDF file
 */
export function exportToPDF(
  data: any[][],
  columns: string[],
  fileName: string,
  title?: string
): void {
  const doc = new jsPDF();

  // Add title
  if (title) {
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(title, 14, 20);
  }

  // Add table
  autoTable(doc, {
    head: [columns],
    body: data,
    startY: title ? 30 : 20,
    theme: 'grid',
    headStyles: {
      fillColor: [79, 70, 229], // Indigo
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    styles: {
      fontSize: 9,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 'auto' },
    },
  });

  // Download
  doc.save(`${fileName}.pdf`);
}

/**
 * Format currency for export
 */
export function formatCurrencyForExport(value: number | string): string {
  const num = typeof value === 'string' ? parseFloat(value) : value;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(num);
}

/**
 * Format date for export
 */
export function formatDateForExport(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Download blob as file
 */
function downloadBlob(blob: Blob, fileName: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
