import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, PieChart, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { apiErrorMessage } from '../../lib/utils';
import { useToast } from '../../components/shared/toast-context';

interface PeriodReport {
  totalIncome: number;
  totalExpense: number;
  netCashFlow?: number;
  weeks?: Array<{ week: number; income: number; expense: number }>;
  months?: Array<{ month: number; income: number; expense: number }>;
}

interface Party {
  _id: string;
  name: string;
}

interface LedgerEntry {
  _id: string;
  type: 'LEND' | 'BORROW';
  amount: number;
  remainingAmount?: number;
  isSettlement: boolean;
}

interface Ledger {
  _id: string;
  partyId: Party | string;
  balance: number;
  entries: LedgerEntry[];
}

interface PartyBalance {
  id: string;
  name: string;
  balance: number;
  pending: number;
  settled: number;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 7 }, (_, index) => currentYear - 5 + index);
const money = (amount: number) =>
  `${amount < 0 ? '-₹' : '₹'}${Math.abs(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const panelClass = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/70';

const summarizeLedgers = (ledgers: Ledger[]): PartyBalance[] =>
  ledgers.map((ledger) => {
    const principalEntries = ledger.entries.filter((entry) => !entry.isSettlement);
    const principal = principalEntries.reduce((total, entry) => total + entry.amount, 0);
    const pending = principalEntries.reduce(
      (total, entry) => total + Math.max(0, entry.remainingAmount ?? entry.amount),
      0,
    );
    const party = typeof ledger.partyId === 'string' ? null : ledger.partyId;
    return {
      id: ledger._id,
      name: party?.name || 'Unknown contact',
      balance: ledger.balance,
      pending,
      settled: Math.max(0, principal - pending),
    };
  });

export const ReportsScreen: React.FC = () => {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [monthlyReport, setMonthlyReport] = useState<PeriodReport | null>(null);
  const [yearlyReport, setYearlyReport] = useState<PeriodReport | null>(null);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      api.get<PeriodReport>('/finance/reports/monthly', {
        params: { month: selectedMonth, year: selectedYear },
      }),
      api.get<PeriodReport>('/finance/reports/yearly', { params: { year: selectedYear } }),
      api.get<Ledger[]>('/finance/lend-borrow'),
    ])
      .then(([monthResponse, yearResponse, ledgerResponse]) => {
        if (!active) return;
        setMonthlyReport(monthResponse.data);
        setYearlyReport(yearResponse.data);
        setLedgers(ledgerResponse.data);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        const message = apiErrorMessage(requestError, 'Could not load dashboard data.');
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear, toast]);

  const partyBalances = useMemo(
    () => summarizeLedgers(ledgers).sort((left, right) => left.name.localeCompare(right.name)),
    [ledgers],
  );
  const report = viewMode === 'monthly' ? monthlyReport : yearlyReport;
  const monthlyBalance = monthlyReport?.netCashFlow ??
    (monthlyReport ? monthlyReport.totalIncome - monthlyReport.totalExpense : 0);
  const yearlyBalance = yearlyReport?.netCashFlow ??
    (yearlyReport ? yearlyReport.totalIncome - yearlyReport.totalExpense : 0);
  const chartData = useMemo(() => {
    if (viewMode === 'monthly') {
      return (monthlyReport?.weeks ?? []).map((week) => ({
        label: `Week ${week.week}`,
        income: week.income,
        expense: week.expense,
      }));
    }
    return (yearlyReport?.months ?? []).map((month) => ({
      label: MONTHS[month.month - 1].slice(0, 3),
      income: month.income,
      expense: month.expense,
    }));
  }, [monthlyReport, viewMode, yearlyReport]);
  const totalPending = partyBalances.reduce((total, party) => total + party.pending, 0);
  const totalSettled = partyBalances.reduce((total, party) => total + party.settled, 0);
  const totalLent = ledgers.flatMap((ledger) => ledger.entries)
    .filter((entry) => !entry.isSettlement && entry.type === 'LEND')
    .reduce((total, entry) => total + entry.amount, 0);
  const totalBorrowed = ledgers.flatMap((ledger) => ledger.entries)
    .filter((entry) => !entry.isSettlement && entry.type === 'BORROW')
    .reduce((total, entry) => total + entry.amount, 0);
  const personAmounts = (type: 'LEND' | 'BORROW') => ledgers.map((ledger) => {
    const party = typeof ledger.partyId === 'string' ? null : ledger.partyId;
    return {
      name: party?.name || 'Unknown',
      amount: ledger.entries
        .filter((entry) => !entry.isSettlement && entry.type === type)
        .reduce((total, entry) => total + entry.amount, 0),
    };
  }).filter((person) => person.amount > 0)
    .sort((left, right) => right.amount - left.amount || left.name.localeCompare(right.name))
    .slice(0, 6);

  const Metric = ({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) => (
    <article className={panelClass}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span className="rounded-lg bg-slate-100 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{icon}</span>
      </div>
      <p className="mt-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{money(value)}</p>
    </article>
  );

  const SummaryChart = ({ dataKey, title, color }: { dataKey: 'income' | 'expense'; title: string; color: string }) => (
    <section className={`${panelClass} min-w-0`}>
      <h2 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">{title}</h2>
      <div className="h-40 min-w-0">
        {chartData.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 9 }} tickFormatter={(value: number) => `₹${value.toLocaleString('en-IN')}`} width={54} />
              <Tooltip contentStyle={{ fontSize: 11, padding: '4px 8px' }} formatter={(value) => money(Number(value))} />
              <Bar dataKey={dataKey} name={title} fill={color} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : <p className="flex h-full items-center justify-center text-xs text-slate-500">No records for this period.</p>}
      </div>
    </section>
  );

  const PartyChart = ({ title, type, color }: { title: string; type: 'LEND' | 'BORROW'; color: string }) => {
    const data = personAmounts(type);
    return (
      <section className={`${panelClass} min-w-0`}>
        <h3 className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
        {data.length ? (
          <div className="h-40 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={data} margin={{ top: 2, right: 4, left: 0, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" />
                <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 9 }} tickFormatter={(value: number) => `₹${value.toLocaleString('en-IN')}`} />
                <YAxis type="category" dataKey="name" width={76} tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ fontSize: 11, padding: '4px 8px' }} formatter={(value) => money(Number(value))} />
                <Bar dataKey="amount" name={title} fill={color} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="py-5 text-xs text-slate-500">No matching transactions yet.</p>}
      </section>
    );
  };

  const selectedIncome = report?.totalIncome ?? 0;
  const selectedExpense = report?.totalExpense ?? 0;
  const periodLabel = viewMode === 'monthly'
    ? `${MONTHS[selectedMonth - 1]} ${selectedYear}`
    : String(selectedYear);

  return (
    <main className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            <PieChart className="h-5 w-5 text-indigo-600 dark:text-indigo-400" /> Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Income, expenses, and party balances.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            {(['monthly', 'yearly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize ${viewMode === mode ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
              >
                {mode}
              </button>
            ))}
          </div>
          {viewMode === 'monthly' && (
            <label className="sr-only" htmlFor="dashboard-month">Month</label>
          )}
          {viewMode === 'monthly' && (
            <select
              id="dashboard-month"
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(Number(event.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              {MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
            </select>
          )}
          <label className="sr-only" htmlFor="dashboard-year">Year</label>
          <select
            id="dashboard-year"
            value={selectedYear}
            onChange={(event) => setSelectedYear(Number(event.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading dashboard…</div>
      ) : (
        <>
          <section aria-label={`Financial metrics for ${periodLabel}`} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label={`Total income · ${periodLabel}`} value={selectedIncome} icon={<ArrowUpRight className="h-4 w-4" />} />
            <Metric label={`Total expense · ${periodLabel}`} value={selectedExpense} icon={<ArrowDownRight className="h-4 w-4" />} />
            <Metric label={`Monthly balance · ${MONTHS[selectedMonth - 1]} ${selectedYear}`} value={monthlyBalance} icon={<ArrowUpRight className="h-4 w-4" />} />
            <Metric label={`Yearly balance · ${selectedYear}`} value={yearlyBalance} icon={<ArrowDownRight className="h-4 w-4" />} />
          </section>

          <section className="grid gap-3 lg:grid-cols-2" aria-label="Income and expense charts">
            <SummaryChart dataKey="income" title={`Income summary · ${periodLabel}`} color="#10b981" />
            <SummaryChart dataKey="expense" title={`Expense summary · ${periodLabel}`} color="#f43f5e" />
          </section>

          <section className={`${panelClass} space-y-3`}>
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300"><Users className="h-4 w-4" /></span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Lending & borrowing</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">All-time principal and outstanding party balances.</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Total lent', totalLent],
                ['Total borrowed', totalBorrowed],
                ['Pending', totalPending],
                ['Settled / offset', totalSettled],
              ].map(([label, amount]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="mt-1 text-base font-semibold text-slate-900 dark:text-white">{money(Number(amount))}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-3 lg:grid-cols-2" aria-label="Lent and borrowed charts">
              <PartyChart title="Lent by person" type="LEND" color="#0ea5e9" />
              <PartyChart title="Borrowed by person" type="BORROW" color="#f97316" />
            </div>
            {partyBalances.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs text-slate-500"><tr>
                    <th className="px-3 py-2 text-xs font-medium">Person</th>
                    <th className="px-3 py-2 text-right text-xs font-medium">Balance</th>
                    <th className="px-3 py-2 text-right text-xs font-medium">Pending</th>
                    <th className="px-3 py-2 text-right text-xs font-medium">Settled / offset</th>
                  </tr></thead>
                  <tbody>{partyBalances.map((party) => (
                    <tr key={party.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">{party.name}</td>
                      <td className={`px-3 py-2.5 text-right text-xs font-semibold ${party.balance > 0 ? 'text-emerald-600 dark:text-emerald-400' : party.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                        {party.balance > 0 ? `Owes you ${money(party.balance)}` : party.balance < 0 ? `You owe ${money(Math.abs(party.balance))}` : 'Settled'}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs text-slate-600 dark:text-slate-300">{money(party.pending)}</td>
                      <td className="px-3 py-2.5 text-right text-xs text-slate-600 dark:text-slate-300">{money(party.settled)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="py-5 text-center text-sm text-slate-500">No lending or borrowing records yet.</p>}
          </section>
        </>
      )}
    </main>
  );
};
