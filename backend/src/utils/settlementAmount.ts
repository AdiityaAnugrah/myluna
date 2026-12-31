import { AppError } from './errors';

export interface SettlementAmountBreakdown {
  grossAmount: number;
  receivableCreditAmount: number;
  platformDeductionAmount: number;
  amountAfterPlatformDeduction: number;
}

export function calculateSettlementAmountBreakdown(
  saleTotal: number,
  receivableCreditAmount: number,
  platformDeductionAmount: number,
): SettlementAmountBreakdown {
  if (!Number.isFinite(saleTotal) || saleTotal < 0) {
    throw new AppError('Total penjualan tidak valid', 400);
  }
  if (!Number.isFinite(receivableCreditAmount) || receivableCreditAmount < 0) {
    throw new AppError('Kredit retur tidak valid', 400);
  }
  if (!Number.isFinite(platformDeductionAmount) || platformDeductionAmount < 0) {
    throw new AppError('Potongan platform harus berupa nominal nol atau lebih', 400);
  }

  const grossAmount = Math.max(saleTotal - receivableCreditAmount, 0);
  if (platformDeductionAmount > grossAmount) {
    throw new AppError('Potongan platform tidak boleh melebihi sisa total penjualan', 400);
  }

  return {
    grossAmount,
    receivableCreditAmount,
    platformDeductionAmount,
    amountAfterPlatformDeduction: grossAmount - platformDeductionAmount,
  };
}
