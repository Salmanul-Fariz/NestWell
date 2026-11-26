import React, { useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "../../lib/api";
import {
  FormInput,
  FormSelect,
  FormTextarea,
  DatePicker,
} from "../../components/ui/FormControls";
import {
  apiErrorMessage,
  formatDateOnly,
  todayDateOnly,
  toIsoUtcDate,
} from "../../lib/utils";
import {
  Users,
  Plus,
  CheckCircle2,
  Loader2,
  History,
  Edit2,
} from "lucide-react";

interface Party {
  _id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
}

interface LendBorrowEntry {
  _id: string;
  type: "LEND" | "BORROW";
  amount: number;
  remainingAmount?: number;
  currency: string;
  note?: string;
  date: string;
  isSettlement: boolean;
}

interface LendBorrowLedger {
  _id: string;
  partyId: Party | string;
  entries: LendBorrowEntry[];
  balance: number;
  createdAt: string;
}

type PartyFilter = "all" | "settled" | "unsettled";
type LedgerSort = "name-asc" | "name-desc" | "amount-desc" | "amount-asc" | "transaction-desc" | "transaction-asc";

const ledgerStatuses = (ledger: LendBorrowLedger) => {
  if (ledger.balance === 0) return ["Settled"];
  const statuses = ledger.entries.some(
    (entry) => !entry.isSettlement && entry.remainingAmount !== undefined &&
      entry.remainingAmount > 0 && entry.remainingAmount < entry.amount,
  ) ? ["Partially settled"] : ["Unsettled"];
  return statuses;
};

export const LendBorrowScreen: React.FC = () => {
  const [ledgers, setLedgers] = useState<LendBorrowLedger[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);
  const [partyFilter, setPartyFilter] = useState<PartyFilter>("unsettled");
  const [partySearch, setPartySearch] = useState("");
  const [ledgerSort, setLedgerSort] = useState<LedgerSort>("name-asc");

  const [isPartyModalOpen, setIsPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [partyName, setPartyName] = useState("");
  const [partyPhone, setPartyPhone] = useState("");
  const [partyNotes, setPartyNotes] = useState("");
  const [partySaving, setPartySaving] = useState(false);

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<"LEND" | "BORROW">("LEND");
  const [entryAmount, setEntryAmount] = useState("");
  const [entryNote, setEntryNote] = useState("");
  const [entryDate, setEntryDate] = useState(todayDateOnly());
  const [entrySaving, setEntrySaving] = useState(false);

  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleNote, setSettleNote] = useState("Settlement payment");
  const [settleDate, setSettleDate] = useState(todayDateOnly());
  const [settleSaving, setSettleSaving] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [ledgersRes, partiesRes] = await Promise.all([
        api.get("/finance/lend-borrow"),
        api.get("/party"),
      ]);
      setLedgers(ledgersRes.data);
      setParties(partiesRes.data);
      setLoadError(null);
      if (ledgersRes.data.length > 0 && !selectedLedgerId) {
        setSelectedLedgerId(ledgersRes.data[0]._id);
      }
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Failed to load lend-borrow ledgers"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openPartyModal = (party?: Party) => {
    setEditingParty(party ?? null);
    setPartyName(party?.name ?? "");
    setPartyPhone(party?.phone ?? "");
    setPartyNotes(party?.notes ?? "");
    setIsPartyModalOpen(true);
  };

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyName.trim()) return;

    setPartySaving(true);
    try {
      const payload = {
        name: partyName.trim(),
        phone: partyPhone.trim(),
        notes: partyNotes.trim(),
      };

      if (editingParty) {
        const res = await api.patch(`/party/${editingParty._id}`, payload);
        const updated: Party = res.data;
        setParties((prev) =>
          prev.map((p) => (p._id === updated._id ? updated : p)),
        );
        // Ledgers may carry a populated party, so keep their copy in sync too.
        setLedgers((prev) =>
          prev.map((l) =>
            typeof l.partyId === "object" && l.partyId?._id === updated._id
              ? { ...l, partyId: updated }
              : l,
          ),
        );
      } else {
        const partyRes = await api.post("/party", {
          name: payload.name,
          phone: payload.phone || undefined,
          notes: payload.notes || undefined,
        });

        const ledgerRes = await api.post("/finance/lend-borrow", {
          partyId: partyRes.data._id,
        });

        setParties((prev) => [partyRes.data, ...prev]);
        setLedgers((prev) => [ledgerRes.data, ...prev]);
        setSelectedLedgerId(ledgerRes.data._id);
      }

      setIsPartyModalOpen(false);
      setEditingParty(null);
      setPartyName("");
      setPartyPhone("");
      setPartyNotes("");
    } catch (err: any) {
      alert(
        apiErrorMessage(
          err,
          editingParty ? "Failed to update party" : "Failed to create party",
        ),
      );
    } finally {
      setPartySaving(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLedgerId || !entryAmount || parseFloat(entryAmount) <= 0)
      return;

    setEntrySaving(true);
    try {
      const res = await api.post(
        `/finance/lend-borrow/${selectedLedgerId}/entry`,
        {
          type: entryType,
          amount: parseFloat(entryAmount),
          note: entryNote.trim() || undefined,
          date: toIsoUtcDate(entryDate),
        },
      );

      setLedgers((prev) =>
        prev.map((l) => (l._id === selectedLedgerId ? res.data : l)),
      );
      setIsEntryModalOpen(false);
      setEntryAmount("");
      setEntryNote("");
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to record entry"));
    } finally {
      setEntrySaving(false);
    }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLedgerId || !settleAmount || parseFloat(settleAmount) <= 0)
      return;

    setSettleSaving(true);
    try {
      const res = await api.post(
        `/finance/lend-borrow/${selectedLedgerId}/settle`,
        {
          amount: parseFloat(settleAmount),
          note: settleNote.trim() || undefined,
          date: toIsoUtcDate(settleDate),
        },
      );

      setLedgers((prev) =>
        prev.map((l) => (l._id === selectedLedgerId ? res.data : l)),
      );
      setIsSettleModalOpen(false);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to settle ledger"));
    } finally {
      setSettleSaving(false);
    }
  };

  const activeLedger = useMemo(() => {
    return ledgers.find((l) => l._id === selectedLedgerId);
  }, [ledgers, selectedLedgerId]);

  const getParty = (partyId: Party | string): Party | undefined => {
    if (typeof partyId === "object" && partyId?._id) {
      return parties.find((party) => party._id === partyId._id) ?? partyId;
    }
    return parties.find((party) => party._id === partyId);
  };
  const getPartyName = (partyId: Party | string) =>
    getParty(partyId)?.name || "Unknown Contact";

  const filteredLedgers = useMemo(() => {
    const filtered = ledgers.filter((ledger) => {
      const matchesStatus = partyFilter === "all" ||
        (partyFilter === "settled" ? ledger.balance === 0 : ledger.balance !== 0);
      return matchesStatus &&
        getPartyName(ledger.partyId).toLocaleLowerCase().includes(partySearch.trim().toLocaleLowerCase());
    });
    const mostRecentTransaction = (ledger: LendBorrowLedger) =>
      Math.max(0, ...ledger.entries.map((entry) => new Date(entry.date).getTime()));
    return filtered.sort((left, right) => {
      switch (ledgerSort) {
        case "name-desc": return getPartyName(right.partyId).localeCompare(getPartyName(left.partyId));
        case "amount-desc": return Math.abs(right.balance) - Math.abs(left.balance);
        case "amount-asc": return Math.abs(left.balance) - Math.abs(right.balance);
        case "transaction-desc": return mostRecentTransaction(right) - mostRecentTransaction(left);
        case "transaction-asc": return mostRecentTransaction(left) - mostRecentTransaction(right);
        default: return getPartyName(left.partyId).localeCompare(getPartyName(right.partyId));
      }
    });
  }, [ledgers, ledgerSort, parties, partyFilter, partySearch]);

  useEffect(() => {
    if (filteredLedgers.length === 0) {
      setSelectedLedgerId(null);
      return;
    }

    if (!filteredLedgers.some((ledger) => ledger._id === selectedLedgerId)) {
      setSelectedLedgerId(filteredLedgers[0]._id);
    }
  }, [filteredLedgers, selectedLedgerId]);

  const activeBalance = activeLedger?.balance ?? 0;
  const transactionHistory = useMemo(() => {
    if (!activeLedger) return [];
    return activeLedger.entries
      .slice()
      .sort((left, right) => {
        return new Date(right.date).getTime() - new Date(left.date).getTime();
      });
  }, [activeLedger]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            <Users className="h-5 w-5 text-violet-600 dark:text-violet-400" />
            Lend & Borrow
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Track each person’s net balance and repayments.
          </p>
        </div>

        <button
          onClick={() => openPartyModal()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add person
        </button>
      </div>

      {loadError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{loadError}</p>}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2 py-14 text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
          <span className="text-xs font-medium">Loading ledger records...</span>
        </div>
      ) : ledgers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500 dark:border-slate-800">
          <Users className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No people yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Add a person to start recording money lent or borrowed.
          </p>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.7fr)]">
          <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                People <span className="font-normal text-slate-400">({filteredLedgers.length})</span>
              </h3>
            </div>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <input
                type="search"
                aria-label="Search parties by name"
                value={partySearch}
                onChange={(event) => setPartySearch(event.target.value)}
                placeholder="Search by person name"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 placeholder:text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              />
              <FormSelect
                aria-label="Filter people by settlement status"
                value={partyFilter}
                onChange={(value) => setPartyFilter(value as PartyFilter)}
                options={[
                  { value: "all", label: "All people" },
                  { value: "unsettled", label: "Unsettled" },
                  { value: "settled", label: "Settled" },
                ]}
                className="h-[34px] rounded-lg px-2.5 py-1.5 text-xs"
              />
              <FormSelect
                aria-label="Sort parties"
                value={ledgerSort}
                onChange={(value) => setLedgerSort(value as LedgerSort)}
                options={[
                  { value: "name-asc", label: "Name: A–Z" },
                  { value: "name-desc", label: "Name: Z–A" },
                  { value: "amount-desc", label: "Amount: high to low" },
                  { value: "amount-asc", label: "Amount: low to high" },
                  { value: "transaction-desc", label: "Transaction: newest" },
                  { value: "transaction-asc", label: "Transaction: oldest" },
                ]}
                className="h-[34px] rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              {filteredLedgers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-400 dark:border-slate-800">
                  No matching people.
                </div>
              ) : (
                filteredLedgers.map((l) => {
                  const name = getPartyName(l.partyId);
                  const bal = l.balance;
                  const isSelected = selectedLedgerId === l._id;

                  return (
                    <button
                      type="button"
                      key={l._id}
                      onClick={() => setSelectedLedgerId(l._id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "border-indigo-300 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/30"
                          : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="min-w-0">
                          <h4 className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{name}</h4>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {ledgerStatuses(l).map((status) => (
                              <span key={status} className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
                                status === "Partially settled" ? "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                                  : status === "Settled" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                              }`}>{status}</span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className={`text-xs font-semibold tabular-nums ${
                            bal > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : bal < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-slate-400"
                          }`}
                        >
                          {bal > 0 ? `₹${bal.toLocaleString("en-IN")}` : bal < 0 ? `₹${Math.abs(bal).toLocaleString("en-IN")}` : "₹0"}
                        </span>
                        <p className="text-[10px] text-slate-400">
                          {bal > 0 ? "Owed to you" : bal < 0 ? "You owe" : "Settled"}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <div className="min-w-0">
            {activeLedger ? (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70 sm:p-4">
                <div className="flex flex-col gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/60 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {getPartyName(activeLedger.partyId)}
                      </h3>
                      <button
                        onClick={() => {
                          const party = getParty(activeLedger.partyId);
                          if (party) openPartyModal(party);
                        }}
                        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
                        title="Edit party details"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {getParty(activeLedger.partyId)?.phone && (
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {getParty(activeLedger.partyId)?.phone}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="sm:pr-3 sm:border-r border-slate-200 dark:border-slate-800">
                      <span className="block text-[10px] text-slate-400">
                        {activeBalance > 0 ? "Owed to you" : activeBalance < 0 ? "You owe" : "Settled"}
                      </span>
                      <span className={`font-mono text-base font-semibold ${
                          activeBalance > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : activeBalance < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-400"
                        }`}
                      >
                        ₹{Math.abs(activeBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setEntryDate(todayDateOnly());
                          setIsEntryModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add transaction</span>
                      </button>

                      {activeBalance !== 0 && (
                        <button
                          onClick={() => {
                            setSettleAmount(Math.abs(activeBalance).toString());
                            setIsSettleModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Record repayment</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <History className="h-3.5 w-3.5" /> Transaction history
                    </h4>
                  </div>

                  {transactionHistory.length ? (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {transactionHistory.map((entry) => (
                        <li key={entry._id} className="flex items-start justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`text-xs font-medium ${entry.isSettlement ? "text-violet-600 dark:text-violet-300" : entry.type === "LEND" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                                {entry.isSettlement ? "Repayment" : entry.type === "LEND" ? "Lent" : "Borrowed"}
                              </span>
                              <span className="text-[10px] text-slate-400">{formatDateOnly(entry.date)}</span>
                            </div>
                            {entry.note && <p className="mt-0.5 break-words text-[11px] text-slate-500">{entry.note}</p>}
                            {!entry.isSettlement && entry.remainingAmount !== undefined && entry.remainingAmount < entry.amount && (
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                Remaining on entry: ₹{entry.remainingAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </p>
                            )}
                          </div>
                          <span className={`shrink-0 text-xs font-medium tabular-nums ${entry.isSettlement ? "text-violet-600 dark:text-violet-300" : entry.type === "LEND" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                            {entry.type === "LEND" ? "−" : "+"}₹{entry.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No transactions recorded for this person yet.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Select a party to view their ledger.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Add Party Modal */}
      <AnimatePresence>
        {isPartyModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-5 max-h-[calc(100dvh-1.5rem)] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {editingParty ? "Edit Contact Party" : "Add Contact Party"}
                </h3>
                <button
                  onClick={() => setIsPartyModalOpen(false)}
                  className="text-slate-400"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveParty} className="space-y-4">
                <FormInput
                  label="Party / Person Name *"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="e.g. Alex, Mom, Roommate"
                />

                <FormInput
                  label="Phone Number"
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />

                <FormTextarea
                  label="Notes"
                  rows={2}
                  value={partyNotes}
                  onChange={(e) => setPartyNotes(e.target.value)}
                  placeholder="Optional context, e.g. how you know them"
                />

                <div className="flex items-center justify-end gap-2.5 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsPartyModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={partySaving}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {partySaving
                      ? editingParty
                        ? "Saving..."
                        : "Creating..."
                      : editingParty
                        ? "Save Changes"
                        : "Create Party"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Entry Modal */}
      <AnimatePresence>
        {isEntryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-5 max-h-[calc(100dvh-1.5rem)] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Record Transaction
                </h3>
                <button
                  onClick={() => setIsEntryModalOpen(false)}
                  className="text-slate-400"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleAddEntry} className="space-y-4">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEntryType("LEND")}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      entryType === "LEND"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    You Lent (Gave)
                  </button>

                  <button
                    type="button"
                    onClick={() => setEntryType("BORROW")}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      entryType === "BORROW"
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    You Borrowed (Took)
                  </button>
                </div>

                <FormInput
                  label="Amount (₹) *"
                  type="number"
                  step="0.01"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="5000"
                  className="text-base font-mono font-bold"
                />

                <FormInput
                  label="Purpose / Note"
                  value={entryNote}
                  onChange={(e) => setEntryNote(e.target.value)}
                  placeholder="e.g. Dinner split, Emergency cash"
                />

                <DatePicker
                  label="Date"
                  value={entryDate}
                  onChange={(val) => setEntryDate(val)}
                />

                <div className="flex items-center justify-end gap-2.5 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsEntryModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={entrySaving}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {entrySaving ? "Saving..." : "Add Record"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Settle Modal */}
      <AnimatePresence>
        {isSettleModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-5 max-h-[calc(100dvh-1.5rem)] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Record Settlement
                </h3>
                <button
                  onClick={() => setIsSettleModalOpen(false)}
                  className="text-slate-400"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSettle} className="space-y-4">
                <FormInput
                  label="Settlement Amount (₹) *"
                  type="number"
                  step="0.01"
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="text-base font-mono font-bold"
                />

                <FormInput
                  label="Settlement Note"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g. Paid via UPI"
                />

                <DatePicker
                  label="Settlement Date"
                  value={settleDate}
                  onChange={(val) => setSettleDate(val)}
                />

                <div className="flex items-center justify-end gap-2.5 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsSettleModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={settleSaving}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {settleSaving ? "Recording..." : "Confirm Settle"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
