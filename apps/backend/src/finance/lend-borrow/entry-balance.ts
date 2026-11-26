export interface BalanceEntry {
  _id: unknown;
  type: 'LEND' | 'BORROW';
  amount: number;
  date: Date | string;
  createdAt?: Date | string;
  isSettlement?: boolean;
}

interface PrincipalLot {
  id: string;
  type: 'LEND' | 'BORROW';
  amount: number;
}

function toMinorUnits(amount: number): number {
  return Math.round(amount * 100);
}

function reduceLots(
  lots: PrincipalLot[],
  type: PrincipalLot['type'],
  amount: number,
): number {
  let remaining = amount;
  for (const lot of lots) {
    if (lot.type !== type || remaining <= 0) continue;
    const reduction = Math.min(lot.amount, remaining);
    lot.amount -= reduction;
    remaining -= reduction;
  }
  return remaining;
}

export function calculateEntryBalances(entries: BalanceEntry[]): Map<string, number> {
  const principalEntries = entries
    .filter((entry) => !entry.isSettlement)
    .slice()
    .sort((left, right) => {
      const byDate = new Date(left.date).getTime() - new Date(right.date).getTime();
      if (byDate) return byDate;
      return (
        new Date(left.createdAt ?? left.date).getTime() -
        new Date(right.createdAt ?? right.date).getTime()
      );
    });
  const lots = principalEntries.map((entry) => ({
    id: String(entry._id),
    type: entry.type,
    amount: toMinorUnits(entry.amount),
  }));

  for (const entry of entries) {
    if (!entry.isSettlement) continue;
    const repaymentType = entry.type === 'BORROW' ? 'LEND' : 'BORROW';
    reduceLots(lots, repaymentType, toMinorUnits(entry.amount));
  }

  const lendTotal = lots
    .filter((lot) => lot.type === 'LEND')
    .reduce((total, lot) => total + lot.amount, 0);
  const borrowTotal = lots
    .filter((lot) => lot.type === 'BORROW')
    .reduce((total, lot) => total + lot.amount, 0);

  const nettedAmount = Math.min(lendTotal, borrowTotal);
  reduceLots(lots, 'LEND', nettedAmount);
  reduceLots(lots, 'BORROW', nettedAmount);

  return new Map(lots.map((lot) => [lot.id, lot.amount / 100]));
}
