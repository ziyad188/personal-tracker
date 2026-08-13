"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpenCheck,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Send,
  X,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useSettings } from "@/components/providers/settings-provider";
import { useToast } from "@/components/providers/toast-provider";
import { getErrorMessage } from "@/lib/api/error";
import { listAccounts, type Account } from "@/lib/api/accounts";
import {
  createLedgerTransaction,
  getAccountLedgerEntries,
  listLedgerTransactions,
  postLedgerTransaction,
  reverseLedgerTransaction,
  type AccountLedgerEntriesResponse,
  type LedgerTransaction,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/api/ledger";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const transactionTypes: Array<{ value: TransactionType; label: string }> = [
  { value: "GENERAL", label: "General" },
  { value: "OPENING_BALANCE", label: "Opening balance" },
  { value: "ADJUSTMENT", label: "Adjustment" },
];

const statusFilters: Array<{
  value: "ALL" | TransactionStatus;
  label: string;
}> = [
  { value: "ALL", label: "All status" },
  { value: "DRAFT", label: "Draft" },
  { value: "POSTED", label: "Posted" },
  { value: "REVERSED", label: "Reversed" },
];

const today = new Date().toISOString().slice(0, 10);

export function LedgerPanel() {
  const confirm = useConfirm();
  const toast = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [entryAccountId, setEntryAccountId] = useState("");
  const [entries, setEntries] = useState<AccountLedgerEntriesResponse | null>(
    null,
  );
  const [selectedTransactionId, setSelectedTransactionId] = useState<
    string | null
  >(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] =
    useState<(typeof statusFilters)[number]["value"]>("ALL");
  const [query, setQuery] = useState("");
  const [description, setDescription] = useState("");
  const [transactionDate, setTransactionDate] = useState(today);
  const [transactionType, setTransactionType] =
    useState<TransactionType>("GENERAL");
  const [debitAccountId, setDebitAccountId] = useState("");
  const [creditAccountId, setCreditAccountId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectedAccount = useMemo(
    () => accounts.find((account) => account.id === entryAccountId) ?? null,
    [accounts, entryAccountId],
  );

  const selectedTransaction = useMemo(
    () =>
      transactions.find(
        (transaction) => transaction.id === selectedTransactionId,
      ) ??
      transactions[0] ??
      null,
    [transactions, selectedTransactionId],
  );

  const visibleTransactions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return transactions;
    return transactions.filter((transaction) => {
      const accountNames = transaction.entries
        .map((entry) => entry.account?.name ?? "")
        .join(" ");
      return [
        transaction.description,
        transaction.status,
        transaction.transaction_type,
        transaction.transaction_date,
        accountNames,
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [query, transactions]);

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountFilter, statusFilter]);

  useEffect(() => {
    if (entryAccountId) {
      void loadEntries(entryAccountId);
    }
  }, [entryAccountId]);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to use the ledger.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [accountsResponse, transactionResponse] = await Promise.all([
      listAccounts(accessToken, false).catch(() => null),
      listLedgerTransactions(accessToken, {
        accountId: accountFilter === "ALL" ? undefined : accountFilter,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        limit: 100,
      }).catch(() => null),
    ]);

    if (accountsResponse?.data) {
      const activeAccounts = accountsResponse.data.accounts;
      setAccounts(activeAccounts);
      setEntryAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : (activeAccounts[0]?.id ?? ""),
      );
      setDebitAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : (activeAccounts[0]?.id ?? ""),
      );
      setCreditAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : (activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? ""),
      );
    } else {
      setError("Unable to load accounts.");
    }

    if (transactionResponse?.data) {
      const nextTransactions = transactionResponse.data.transactions;
      setTransactions(nextTransactions);
      setSelectedTransactionId((currentId) =>
        nextTransactions.some((transaction) => transaction.id === currentId)
          ? currentId
          : (nextTransactions[0]?.id ?? null),
      );
    } else {
      setError((current) => current || "Unable to load ledger transactions.");
    }
    setLoading(false);
  }

  async function loadEntries(accountId: string) {
    const accessToken = getAccessToken();
    if (!accessToken) return;

    const response = await getAccountLedgerEntries(
      accessToken,
      accountId,
    ).catch(() => {
      setError("Unable to load account entries.");
      return null;
    });
    if (response?.data) {
      setEntries(response.data);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to post ledger transactions.");
      return;
    }
    const debitAccount = accounts.find(
      (account) => account.id === debitAccountId,
    );
    const creditAccount = accounts.find(
      (account) => account.id === creditAccountId,
    );
    if (!debitAccount || !creditAccount) {
      setError("Select debit and credit accounts.");
      return;
    }
    if (debitAccount.id === creditAccount.id) {
      setError("Debit and credit accounts must be different.");
      return;
    }
    if (debitAccount.currency !== creditAccount.currency) {
      setError("Both accounts must use the same currency.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const created = await createLedgerTransaction(accessToken, {
      transaction_date: transactionDate,
      description: description.trim(),
      transaction_type: transactionType,
      entries: [
        {
          account_id: debitAccount.id,
          side: "DEBIT",
          amount,
          currency: debitAccount.currency,
        },
        {
          account_id: creditAccount.id,
          side: "CREDIT",
          amount,
          currency: creditAccount.currency,
        },
      ],
    }).catch(() => {
      setError("Unable to create balanced transaction.");
      return null;
    });

    if (created?.data) {
      const posted = await postLedgerTransaction(
        accessToken,
        created.data.id,
      ).catch(() => {
        setError("Draft created, but posting failed.");
        return null;
      });
      if (posted?.data) {
        setSelectedTransactionId(posted.data.id);
        setStatus("Transaction posted.");
        setDescription("");
        setAmount("0.00");
        setComposerOpen(false);
        await loadWorkspace();
        if (entryAccountId) {
          await loadEntries(entryAccountId);
        }
      }
    }
    setSubmitting(false);
  }

  async function handleReverse(transactionId: string, description: string) {
    const accessToken = getAccessToken();
    if (!accessToken) return;

    const confirmed = await confirm({
      title: `Reverse "${description}"?`,
      description:
        "This posts an offsetting entry and cannot be undone. The original transaction stays in history as reversed.",
      confirmLabel: "Reverse",
      destructive: true,
    });
    if (!confirmed) return;

    setReversingId(transactionId);
    setError("");
    setStatus("");
    let lastError: unknown = null;
    const response = await reverseLedgerTransaction(
      accessToken,
      transactionId,
    ).catch((err) => {
      lastError = err;
      return null;
    });
    if (response?.data) {
      setSelectedTransactionId(response.data.id);
      toast.success("Reversal posted.");
      await loadWorkspace();
      if (entryAccountId) {
        await loadEntries(entryAccountId);
      }
    } else {
      toast.error(getErrorMessage(lastError, "Unable to reverse transaction."));
    }
    setReversingId(null);
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6">
        <PanelSkeleton />
      </div>
    );
  }

  return (
    <div className="min-h-full rounded-lg bg-[#101512] text-[#f7fbf5]">
      <section className="grid gap-4 border-b border-[#304039] px-4 py-5 sm:px-6 xl:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            Double-entry ledger
          </p>
          <h1 className="mt-2 text-2xl font-bold">Ledger workspace</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Review posted transactions, inspect account lines, and post balanced
            debit-credit entries without crowding the list.
          </p>
        </div>
        <Button
          className="self-start bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
          onClick={() => setComposerOpen(true)}
          type="button"
        >
          <Plus className="h-4 w-4" />
          Add transaction
        </Button>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <MetricBlock
          icon={BookOpenCheck}
          label="Running balance"
          value={formatMoney(
            entries?.running_balance ?? "0.00",
            selectedAccount?.currency ?? "INR",
          )}
        />
        <MetricBlock
          icon={Send}
          label="Transactions"
          value={String(transactions.length)}
        />
        <MetricBlock
          icon={ArrowDownLeft}
          label="Accounts"
          value={String(accounts.length)}
        />
        <MetricBlock
          icon={Search}
          label="Inspecting"
          value={selectedAccount?.name ?? "None"}
        />
      </section>

      {error ? (
        <div className="mx-4 mt-4 rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af] sm:mx-6">
          {error}
        </div>
      ) : null}
      {status ? (
        <div className="mx-4 mt-4 rounded-lg border border-[#d9ff63]/30 bg-[#17231e] px-3 py-2 text-sm font-semibold text-[#d9ff63] sm:mx-6">
          {status}
        </div>
      ) : null}

      <section className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.74fr_1.26fr]">
        <div className="grid min-w-0 content-start gap-5 rounded-lg border border-[#304039] bg-[#17231e] p-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-normal">
                Ledger listing
              </h2>
              <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
                Recent draft, posted, and reversed transactions.
              </p>
            </div>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#24362e] px-3 text-sm font-bold text-[#d9ff63] hover:bg-[#304039]"
              onClick={() => setComposerOpen(true)}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-[200px] flex-1 gap-2 text-sm font-semibold text-[#e8f1e8]">
              Search
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
                <Input
                  className="h-11 border-[#304039] bg-[#111b16] pl-10 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Transaction, account, date"
                  value={query}
                />
              </div>
            </label>
            <div className="min-w-[180px] flex-1">
              <DarkSelect
                label="Account filter"
                onChange={setAccountFilter}
                value={accountFilter}
              >
                <option value="ALL">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </DarkSelect>
            </div>
            <div className="min-w-[150px] flex-1">
              <DarkSelect
                label="Status"
                onChange={(value) =>
                  setStatusFilter(
                    value as (typeof statusFilters)[number]["value"],
                  )
                }
                value={statusFilter}
              >
                {statusFilters.map((filter) => (
                  <option key={filter.value} value={filter.value}>
                    {filter.label}
                  </option>
                ))}
              </DarkSelect>
            </div>
          </div>

          {visibleTransactions.length === 0 ? (
            <EmptyState>
              <BookOpenCheck className="h-6 w-6 text-[#d9ff63]" />
              <span className="mt-3 block text-sm font-semibold">
                No ledger transactions found.
              </span>
              <span className="mt-1 block text-sm text-[#9eb1a5]">
                Post a balanced transaction or adjust the filters.
              </span>
              <button
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#d9ff63] px-4 text-sm font-bold text-[#111b16]"
                onClick={() => setComposerOpen(true)}
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add transaction
              </button>
            </EmptyState>
          ) : (
            <div className="grid gap-1">
              {visibleTransactions.map((transaction) => (
                <LedgerRow
                  key={transaction.id}
                  onReverse={() =>
                    void handleReverse(transaction.id, transaction.description)
                  }
                  onSelect={() => setSelectedTransactionId(transaction.id)}
                  reversing={reversingId === transaction.id}
                  selected={selectedTransaction?.id === transaction.id}
                  transaction={transaction}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="grid min-w-0 content-start gap-5">
          {composerOpen ? (
            <ComposerPanel
              accounts={accounts}
              amount={amount}
              creditAccountId={creditAccountId}
              debitAccountId={debitAccountId}
              description={description}
              onClose={() => setComposerOpen(false)}
              onSubmit={handleSubmit}
              setAmount={setAmount}
              setCreditAccountId={setCreditAccountId}
              setDebitAccountId={setDebitAccountId}
              setDescription={setDescription}
              setTransactionDate={setTransactionDate}
              setTransactionType={setTransactionType}
              submitting={submitting}
              transactionDate={transactionDate}
              transactionType={transactionType}
            />
          ) : (
            <TransactionDetail
              onReverse={() =>
                selectedTransaction
                  ? void handleReverse(
                      selectedTransaction.id,
                      selectedTransaction.description,
                    )
                  : undefined
              }
              reversing={reversingId === selectedTransaction?.id}
              transaction={selectedTransaction}
            />
          )}

          <AccountEntryPanel
            accounts={accounts}
            entries={entries}
            onAccountChange={setEntryAccountId}
            selectedAccount={selectedAccount}
            selectedAccountId={entryAccountId}
          />
        </aside>
      </section>
    </div>
  );
}

function LedgerRow({
  onReverse,
  onSelect,
  reversing,
  selected,
  transaction,
}: {
  onReverse: () => void;
  onSelect: () => void;
  reversing: boolean;
  selected: boolean;
  transaction: LedgerTransaction;
}) {
  const { formatDate } = useSettings();
  const debitEntry = transaction.entries.find(
    (entry) => entry.side === "DEBIT",
  );
  const creditEntry = transaction.entries.find(
    (entry) => entry.side === "CREDIT",
  );
  const amount = debitEntry ?? transaction.entries[0];

  return (
    <div
      className={cn(
        "grid gap-3 rounded-lg border p-4 transition md:grid-cols-[minmax(0,1fr)_auto]",
        selected
          ? "border-[#d9ff63] bg-[#253229]"
          : "border-[#304039] bg-[#101512] hover:border-[#d9ff63]/60",
      )}
    >
      <button className="min-w-0 text-left" onClick={onSelect} type="button">
        <span className="block truncate text-sm font-bold text-[#f7fbf5]">
          {transaction.description}
        </span>
        <span className="mt-1 block truncate text-xs font-medium text-[#9eb1a5]">
          {formatDate(transaction.transaction_date)} ·{" "}
          {transaction.transaction_type} ·{" "}
          {debitEntry?.account?.name ?? "Debit"} to{" "}
          {creditEntry?.account?.name ?? "Credit"}
        </span>
      </button>

      <div className="flex items-center gap-2 md:justify-end">
        <button
          className="text-left text-sm font-bold text-[#f7fbf5] md:text-right"
          onClick={onSelect}
          type="button"
        >
          {amount ? formatMoney(amount.amount, amount.currency) : "Not set"}
        </button>
        <span
          className={cn(
            "rounded-lg px-2 py-1 text-xs font-bold",
            transaction.status === "POSTED"
              ? "bg-[#d9ff63] text-[#111b16]"
              : transaction.status === "REVERSED"
                ? "bg-[#304039] text-[#9eb1a5]"
                : "bg-[#24362e] text-[#f8ffe2]",
          )}
        >
          {transaction.status}
        </span>
        {transaction.status === "POSTED" ? (
          <button
            aria-label={`Reverse ${transaction.description}`}
            className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#fb7185] hover:bg-[#3a171f]"
            disabled={reversing}
            onClick={onReverse}
            type="button"
          >
            {reversing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RotateCcw className="h-4 w-4" />
            )}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ComposerPanel({
  accounts,
  amount,
  creditAccountId,
  debitAccountId,
  description,
  onClose,
  onSubmit,
  setAmount,
  setCreditAccountId,
  setDebitAccountId,
  setDescription,
  setTransactionDate,
  setTransactionType,
  submitting,
  transactionDate,
  transactionType,
}: {
  accounts: Account[];
  amount: string;
  creditAccountId: string;
  debitAccountId: string;
  description: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setAmount: (value: string) => void;
  setCreditAccountId: (value: string) => void;
  setDebitAccountId: (value: string) => void;
  setDescription: (value: string) => void;
  setTransactionDate: (value: string) => void;
  setTransactionType: (value: TransactionType) => void;
  submitting: boolean;
  transactionDate: string;
  transactionType: TransactionType;
}) {
  return (
    <form
      className="grid min-w-0 content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]"
      onSubmit={onSubmit}
    >
      <div className="mb-1 flex min-w-0 items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            New ledger entry
          </p>
          <h3 className="mt-1 text-xl font-bold tracking-normal">
            Balanced transaction
          </h3>
        </div>
        <button
          aria-label="Close composer"
          className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#9eb1a5] hover:bg-[#304039] hover:text-[#f7fbf5]"
          onClick={onClose}
          type="button"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {accounts.length < 2 ? (
        <div className="rounded-lg bg-[#111b16] p-3 text-sm font-medium text-[#9eb1a5]">
          Create at least two active accounts before posting ledger entries.
        </div>
      ) : null}

      <DarkLabel>
        Description
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Opening balance, adjustment, correction"
          value={description}
        />
      </DarkLabel>

      <div className="grid gap-4 sm:grid-cols-2">
        <DarkLabel>
          Date
          <Input
            className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] focus-visible:ring-[#d9ff63]"
            onChange={(event) => setTransactionDate(event.target.value)}
            type="date"
            value={transactionDate}
          />
        </DarkLabel>
        <DarkSelect
          label="Type"
          onChange={(value) => setTransactionType(value as TransactionType)}
          value={transactionType}
        >
          {transactionTypes.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </DarkSelect>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AccountSelect
          accounts={accounts}
          label="Debit account"
          onChange={setDebitAccountId}
          value={debitAccountId}
        />
        <AccountSelect
          accounts={accounts}
          label="Credit account"
          onChange={setCreditAccountId}
          value={creditAccountId}
        />
      </div>

      <DarkLabel>
        Amount
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          inputMode="decimal"
          onChange={(event) => setAmount(event.target.value)}
          value={amount}
        />
      </DarkLabel>

      <Button
        className="h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
        disabled={submitting || accounts.length < 2}
        type="submit"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Send className="h-4 w-4" />
        )}
        Create and post
      </Button>
    </form>
  );
}

function TransactionDetail({
  onReverse,
  reversing,
  transaction,
}: {
  onReverse: () => void;
  reversing: boolean;
  transaction: LedgerTransaction | null;
}) {
  const { formatDate } = useSettings();
  if (!transaction) {
    return <EmptyState>Select a transaction to see details.</EmptyState>;
  }

  return (
    <section className="min-w-0 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]">
      <div className="mb-6 flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            Selected transaction
          </p>
          <h3 className="mt-1 truncate text-xl font-bold tracking-normal">
            {transaction.description}
          </h3>
          <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
            {formatDate(transaction.transaction_date)} ·{" "}
            {transaction.transaction_type}
          </p>
        </div>
        <span
          className={cn(
            "rounded-lg px-2 py-1 text-xs font-bold",
            transaction.status === "POSTED"
              ? "bg-[#d9ff63] text-[#111b16]"
              : "bg-[#304039] text-[#9eb1a5]",
          )}
        >
          {transaction.status}
        </span>
      </div>

      <div className="grid gap-3">
        {transaction.entries.map((entry) => (
          <div
            className="flex min-w-0 items-center justify-between gap-4 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0"
            key={entry.id}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
                  entry.side === "DEBIT"
                    ? "bg-[#d9ff63] text-[#111b16]"
                    : "bg-[#24362e] text-[#fb7185]",
                )}
              >
                {entry.side === "DEBIT" ? (
                  <ArrowDownLeft className="h-4 w-4" />
                ) : (
                  <ArrowUpRight className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">
                  {entry.account?.name ?? "Account"}
                </span>
                <span className="mt-1 block text-xs font-bold uppercase text-[#9eb1a5]">
                  {entry.side}
                </span>
              </span>
            </div>
            <span className="text-right text-sm font-semibold">
              {formatMoney(entry.amount, entry.currency)}
            </span>
          </div>
        ))}
      </div>

      {transaction.status === "POSTED" ? (
        <Button
          className="mt-6 h-10 bg-[#24362e] text-[#fb7185] hover:bg-[#3a171f]"
          disabled={reversing}
          onClick={onReverse}
          type="button"
        >
          {reversing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RotateCcw className="h-4 w-4" />
          )}
          Reverse
        </Button>
      ) : null}
    </section>
  );
}

function AccountEntryPanel({
  accounts,
  entries,
  onAccountChange,
  selectedAccount,
  selectedAccountId,
}: {
  accounts: Account[];
  entries: AccountLedgerEntriesResponse | null;
  onAccountChange: (value: string) => void;
  selectedAccount: Account | null;
  selectedAccountId: string;
}) {
  return (
    <section className="min-w-0 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]">
      <div className="mb-5 grid gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            Account lines
          </p>
          <h3 className="mt-1 text-xl font-semibold tracking-normal">
            {selectedAccount?.name ?? "Select account"}
          </h3>
        </div>
        <AccountSelect
          accounts={accounts}
          label="Inspect account"
          onChange={onAccountChange}
          value={selectedAccountId}
        />
      </div>

      {!entries || entries.entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#304039] p-4 text-sm font-medium text-[#9eb1a5]">
          No posted entries for this account.
        </div>
      ) : (
        <div className="grid gap-1">
          {entries.entries.slice(-8).map((entry) => (
            <div
              className="flex min-w-0 items-center justify-between gap-4 border-t border-[#304039] py-3 first:border-t-0 first:pt-0"
              key={entry.id}
            >
              <div>
                <p className="text-sm font-semibold">{entry.side}</p>
                <p className="mt-1 text-xs font-medium text-[#9eb1a5]">
                  Line {entry.line_number}
                </p>
              </div>
              <span className="text-sm font-semibold">
                {formatMoney(entry.amount, entry.currency)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AccountSelect({
  accounts,
  label,
  onChange,
  value,
}: {
  accounts: Account[];
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <DarkSelect label={label} onChange={onChange} value={value}>
      {accounts.length ? (
        accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name} · {account.currency}
          </option>
        ))
      ) : (
        <option value="">No accounts</option>
      )}
    </DarkSelect>
  );
}

function DarkSelect({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <Label className="text-sm font-semibold text-[#e8f1e8]">
      {label}
      <select
        aria-label={label}
        className="h-11 w-full rounded-lg border border-[#304039] bg-[#111b16] px-3 text-sm font-semibold text-[#e8f1e8] outline-none focus:ring-2 focus:ring-[#d9ff63]"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </Label>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="text-sm font-semibold text-[#e8f1e8]">{children}</Label>
  );
}

function MetricBlock({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17231e] p-4">
      <Icon className="h-5 w-5 text-[#d9ff63]" />
      <div>
        <p className="text-xs font-semibold uppercase text-[#9eb1a5]">
          {label}
        </p>
        <p className="mt-1 truncate text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-72 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center">
      <div>{children}</div>
    </div>
  );
}

function formatMoney(value: string, currency = "INR") {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${currency} ${value}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}
