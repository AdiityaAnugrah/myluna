import { calculateSettlementAmountBreakdown } from '../src/utils/settlementAmount';

describe('calculateSettlementAmountBreakdown', () => {
  test('keeps the current settlement amount when no platform deduction is entered', () => {
    expect(calculateSettlementAmountBreakdown(60_000, 0, 0)).toEqual({
      grossAmount: 60_000,
      receivableCreditAmount: 0,
      platformDeductionAmount: 0,
      amountAfterPlatformDeduction: 60_000,
    });
  });

  test('subtracts an optional platform deduction after return credit', () => {
    expect(calculateSettlementAmountBreakdown(60_000, 0, 7_500).amountAfterPlatformDeduction).toBe(52_500);
    expect(calculateSettlementAmountBreakdown(60_000, 2_500, 7_500).amountAfterPlatformDeduction).toBe(50_000);
  });

  test('rejects negative, non-finite, and over-gross platform deductions', () => {
    expect(() => calculateSettlementAmountBreakdown(60_000, 0, -1)).toThrow('Potongan platform');
    expect(() => calculateSettlementAmountBreakdown(60_000, 0, Number.NaN)).toThrow('Potongan platform');
    expect(() => calculateSettlementAmountBreakdown(60_000, 2_500, 57_501)).toThrow('Potongan platform');
  });
});
