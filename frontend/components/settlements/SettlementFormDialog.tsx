'use client';

import { useEffect, useState } from 'react';
import { useCreateSettlement } from '@/lib/hooks/useSettlements';
import { useAuthStore } from '@/lib/stores/auth';
import { notify } from '@/lib/notify';
import { getTodayDateInputValue, getUserTodayDateInputProps } from '@/lib/utils/dateGuard';
import { isUserLikeRole } from '@/lib/utils/roles';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, AlertTriangle } from 'lucide-react';
import { FormFieldError, FormValidationSummary, errorInputClass } from '@/components/forms/FormValidationFeedback';
import { cn } from '@/lib/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface SettlementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: any;
  onSuccess?: () => void;
}

export function SettlementFormDialog({
  open,
  onOpenChange,
  sale,
  onSuccess,
}: SettlementFormDialogProps) {
  const [netAmount, setNetAmount] = useState('');
  const [platformDeduction, setPlatformDeduction] = useState('');
  const [settlementDate, setSettlementDate] = useState(getTodayDateInputValue());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const createMutation = useCreateSettlement();
  const { user } = useAuthStore();
  const isUser = isUserLikeRole(user?.role);
  const today = getTodayDateInputValue();
  const totalAmount = Number(sale?.totalAmount || 0);
  const receivableCreditAmount = Number(sale?.settlementReceivableCreditAmount || 0);
  const grossAfterReturnCredit = Math.max(totalAmount - receivableCreditAmount, 0);
  const platformDeductionAmount = Number(platformDeduction || 0);
  const amountAfterPlatformDeduction = Math.max(grossAfterReturnCredit - platformDeductionAmount, 0);
  const netAmountNum = Number(netAmount || 0);

  useEffect(() => {
    if (!open) return;
    setNetAmount('');
    setPlatformDeduction('');
    setSettlementDate(getTodayDateInputValue());
    setSubmitAttempted(false);
    setConfirmOpen(false);
  }, [open, sale?.id]);

  // Format currency for display
  const formatCurrency = (value: string | number) => {
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return 'Rp 0';
    
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(num);
  };

  // Parse Rupiah input to number
  const parseRupiah = (value: string): string => {
    // Remove all non-digit characters
    const numbers = value.replace(/\D/g, '');
    return numbers;
  };

  // Handle Rupiah input change
  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const parsed = parseRupiah(value);
    setNetAmount(parsed);
  };

  // Format for display in input
  const displayAmount = netAmount
    ? formatCurrency(netAmount)
    : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);

    if (!netAmount || parseFloat(netAmount) <= 0) {
      notify.error('Dana bersih belum valid', {
        description: 'Masukkan nominal dana bersih yang lebih besar dari 0.',
      });
      return;
    }

    if (!settlementDate) {
      notify.error('Tanggal pelunasan wajib diisi', {
        description: 'Pilih tanggal saat dana pelunasan diterima.',
      });
      return;
    }

    if (platformDeductionAmount > grossAfterReturnCredit) {
      notify.warning('Potongan platform melebihi total penjualan', {
        description: 'Nominal potongan tidak boleh melebihi sisa tagihan setelah kredit retur.',
      });
      return;
    }

    if (Number(netAmount) > amountAfterPlatformDeduction) {
      notify.warning('Dana bersih melebihi total setelah potongan', {
        description: 'Sesuaikan Dana Bersih dengan nilai penjualan setelah potongan platform.',
      });
      return;
    }

    // Show confirmation dialog
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = () => {
    const formData = new FormData();
    formData.append('saleId', sale.id);
    formData.append('invoiceNumber', sale.saleNumber || '');
    formData.append('netAmount', netAmount);
    formData.append('deductionAmount', String(platformDeductionAmount));
    formData.append('settlementDate', isUser ? today : settlementDate);

    createMutation.mutate(formData, {
      onSuccess: () => {
        // Reset form
        setNetAmount('');
        setSettlementDate(getTodayDateInputValue());
        setConfirmOpen(false);
        
        if (onSuccess) {
          onSuccess();
        }
      },
    });
  };

  if (!sale) return null;

  const difference = amountAfterPlatformDeduction - netAmountNum;

  const isFormValid = netAmountNum > 0 && 
                      !!settlementDate && 
                      platformDeductionAmount <= grossAfterReturnCredit &&
                      netAmountNum <= amountAfterPlatformDeduction;
  const missingFields = [
    ...(!netAmount || netAmountNum <= 0 ? ['Dana Bersih'] : []),
    ...(platformDeductionAmount > grossAfterReturnCredit ? ['Potongan Platform melebihi sisa tagihan setelah retur'] : []),
    ...(netAmountNum > amountAfterPlatformDeduction ? ['Dana Bersih melebihi total setelah potongan'] : []),
    ...(!settlementDate ? ['Tanggal Pelunasan'] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Input Pelunasan</DialogTitle>
            <DialogDescription>
              Masukkan dana bersih yang diterima untuk penjualan ini
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <FormValidationSummary show={submitAttempted && missingFields.length > 0} fields={missingFields} />
            {/* Sale Info */}
            <div className="bg-muted/40 border border-border p-4 rounded-lg space-y-2">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">No Invoice:</span>
                <span className="font-semibold">{sale.saleNumber || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Pelanggan:</span>
                <span className="font-medium">{sale.customerName || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Total Penjualan (Kotor):</span>
                <span className="font-bold text-primary">
                  {formatCurrency(sale.totalAmount)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="platformDeduction">Potongan Platform <span className="font-normal text-muted-foreground">(opsional)</span></Label>
              <Input
                id="platformDeduction"
                inputMode="numeric"
                value={platformDeduction ? formatCurrency(platformDeduction) : ''}
                onChange={(event) => setPlatformDeduction(parseRupiah(event.target.value))}
                placeholder="Rp 0"
                aria-invalid={submitAttempted && platformDeductionAmount > grossAfterReturnCredit ? true : undefined}
                className={cn(submitAttempted && platformDeductionAmount > grossAfterReturnCredit && errorInputClass)}
              />
              <FormFieldError message={submitAttempted && platformDeductionAmount > grossAfterReturnCredit ? 'Potongan platform tidak boleh melebihi sisa tagihan setelah kredit retur.' : undefined} />
              <p className="text-xs text-muted-foreground">Isi hanya jika ada potongan dari platform. Kosongkan jika tidak ada.</p>
            </div>

            <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-3 dark:border-orange-900 dark:bg-orange-950/20">
              {receivableCreditAmount > 0 && (
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-muted-foreground">Sisa setelah kredit retur:</span>
                  <span className="font-medium">{formatCurrency(grossAfterReturnCredit)}</span>
                </div>
              )}
              <div className="mb-1 flex justify-between text-sm">
                <span className="text-muted-foreground">Potongan platform:</span>
                <span className="font-medium">− {formatCurrency(platformDeductionAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-orange-200 pt-2 text-sm dark:border-orange-900">
                <span className="text-muted-foreground">Total setelah potongan platform:</span>
                <span className="font-bold text-foreground">{formatCurrency(amountAfterPlatformDeduction)}</span>
              </div>
            </div>


            {/* Net Amount Input */}
            <div className="space-y-2">
              <Label htmlFor="netAmount">
                Dana Bersih <span className="text-red-500">*</span>
              </Label>
              <Input
                id="netAmount"
                value={displayAmount}
                onChange={handleAmountChange}
                placeholder="Rp 0"
                required
                aria-invalid={submitAttempted && (!netAmount || netAmountNum <= 0 || netAmountNum > amountAfterPlatformDeduction) ? true : undefined}
                className={cn('text-lg font-semibold', submitAttempted && (!netAmount || netAmountNum <= 0 || netAmountNum > amountAfterPlatformDeduction) && errorInputClass)}
              />
              <FormFieldError
                message={
                  submitAttempted && (!netAmount || netAmountNum <= 0)
                    ? 'Dana bersih wajib diisi dan harus lebih dari 0.'
                    : submitAttempted && netAmountNum > amountAfterPlatformDeduction
                      ? 'Dana bersih melebihi total setelah potongan platform.'
                      : undefined
                }
              />
              <p className="text-xs text-muted-foreground">
                Masukkan jumlah dana bersih yang benar-benar diterima
              </p>
            </div>

            {/* Difference Display */}
            {netAmountNum > 0 && (
              <div className="bg-primary/10 border border-primary/20 p-3 rounded-lg">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-foreground">Sisa setelah potongan:</span>
                  <span className={`font-bold ${difference >= 0 ? 'text-orange-600' : 'text-red-600'}`}>
                    {formatCurrency(Math.abs(difference))}
                    {difference < 0 && ' (Dana bersih lebih besar!)'}
                  </span>
                </div>
              </div>
            )}

            {/* Settlement Date */}
            <div className="space-y-2">
              <Label htmlFor="settlementDate">
                Tanggal Pelunasan <span className="text-red-500">*</span>
              </Label>
              <Input
                id="settlementDate"
                type="date"
                value={isUser ? today : settlementDate}
                onChange={(e) => {
                  if (!isUser) setSettlementDate(e.target.value);
                }}
                {...getUserTodayDateInputProps(isUser)}
                required
                aria-invalid={submitAttempted && !settlementDate ? true : undefined}
                className={cn(submitAttempted && !settlementDate && errorInputClass)}
              />
              <FormFieldError message={submitAttempted && !settlementDate ? 'Tanggal pelunasan wajib diisi.' : undefined} />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createMutation.isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                'Simpan Pelunasan'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      {/* Confirmation Dialog */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-orange-100 dark:bg-orange-950/30 flex items-center justify-center">
                <AlertTriangle className="h-6 w-6 text-orange-600 dark:text-orange-300" />
              </div>
              <AlertDialogTitle className="text-xl">Konfirmasi Data Pelunasan</AlertDialogTitle>
            </div>
            <AlertDialogDescription asChild className="pt-4 space-y-3">
              <div>
                <p className="text-base font-medium text-foreground">
                  Apakah Anda yakin dengan data yang Anda masukkan?
                </p>
                <div className="bg-yellow-50 dark:bg-yellow-950/25 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4 space-y-2">
                  <p className="text-sm font-medium text-yellow-900 dark:text-yellow-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <span><strong>Perhatian:</strong> Setelah data disimpan, Anda tidak dapat mengedit atau menghapus data pelunasan ini lagi.</span>
                  </p>
                </div>
                <div className="bg-muted/40 border border-border rounded-lg p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">No Invoice:</span>
                    <span className="font-semibold">{sale.saleNumber || '-'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Penjualan (Kotor):</span>
                    <span className="font-semibold">{formatCurrency(totalAmount)}</span>
                  </div>
                  {receivableCreditAmount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Kredit retur:</span>
                      <span className="font-semibold">− {formatCurrency(receivableCreditAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Potongan Platform:</span>
                    <span className="font-semibold">− {formatCurrency(platformDeductionAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total setelah potongan:</span>
                    <span className="font-semibold">{formatCurrency(amountAfterPlatformDeduction)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Dana Bersih diterima:</span>
                    <span className="font-semibold text-green-600 dark:text-green-400">{formatCurrency(netAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tanggal:</span>
                    <span className="font-semibold">{new Date(settlementDate).toLocaleDateString('id-ID')}</span>
                  </div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={createMutation.isPending}>Periksa Kembali</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleConfirmSubmit}
              disabled={createMutation.isPending}
              className="bg-green-600 hover:bg-green-700"
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                'Ya, Simpan Data'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
