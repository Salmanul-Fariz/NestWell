import { calculateEntryBalances } from './entry-balance';

describe('calculateEntryBalances', () => {
  it('allocates repayments to outstanding principal in cents', () => {
    const balances = calculateEntryBalances([
      {
        _id: 'lend-one',
        type: 'LEND',
        amount: 125.75,
        date: '2025-01-01',
      },
      {
        _id: 'repayment-one',
        type: 'BORROW',
        amount: 25.25,
        date: '2025-01-05',
        isSettlement: true,
      },
    ]);

    expect(balances.get('lend-one')).toBe(100.5);
  });

  it('nets remaining lend and borrow principal without changing the ledger balance', () => {
    const balances = calculateEntryBalances([
      { _id: 'lend-one', type: 'LEND', amount: 100, date: '2025-01-01' },
      { _id: 'borrow-one', type: 'BORROW', amount: 40, date: '2025-01-02' },
      {
        _id: 'repayment-one',
        type: 'BORROW',
        amount: 30,
        date: '2025-01-03',
        isSettlement: true,
      },
    ]);

    expect(balances.get('lend-one')).toBe(30);
    expect(balances.get('borrow-one')).toBe(0);
    expect([...balances.values()].reduce((total, amount) => total + amount, 0)).toBe(30);
  });

  it('marks fully repaid entries as having no remaining balance', () => {
    const balances = calculateEntryBalances([
      { _id: 'lend-one', type: 'LEND', amount: 50, date: '2025-01-01' },
      {
        _id: 'repayment-one',
        type: 'BORROW',
        amount: 50,
        date: '2025-01-02',
        isSettlement: true,
      },
    ]);

    expect(balances.get('lend-one')).toBe(0);
  });
});
