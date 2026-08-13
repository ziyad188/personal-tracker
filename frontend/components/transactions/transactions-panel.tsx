"use client";

import {
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUpRight,
  IndianRupee,
  Loader2,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Store,
  Tags,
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
import { getAccessToken } from "@/lib/auth/token-store";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import {
  createCategory,
  createExpense,
  createIncome,
  createMerchant,
  createRefund,
  createTransfer,
  listCategories,
  listMerchants,
  listMoneyTransactions,
  reverseMoneyTransaction,
  type Category,
  type CategoryType,
  type Merchant,
  type MoneyTransaction,
  type WorkflowTransactionType,
} from "@/lib/api/transactions";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);

const modes: Array<{
  value: WorkflowTransactionType;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "EXPENSE", label: "Expense", icon: ArrowUpRight },
  { value: "INCOME", label: "Income", icon: ArrowDownLeft },
  { value: "TRANSFER", label: "Transfer", icon: ArrowDownUp },
  { value: "REFUND", label: "Refund", icon: RotateCcw },
];

type PanelMode = "details" | "transaction" | "category" | "merchant";
type TypeFilter = "ALL" | WorkflowTransactionType;

export function TransactionsPanel() {
  const confirm = useConfirm();
  const toast = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [transactions, setTransactions] = useState<MoneyTransaction[]>([]);
  const [selectedTransactionId, setSelectedTransactionId] = useState<
    string | null
  >(null);
  const [panelMode, setPanelMode] = useState<PanelMode>("details");
  const [mode, setMode] = useState<WorkflowTransactionType>("EXPENSE");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [accountId, setAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [description, setDescription] = useState("");
  const [transactionDate, setTransactionDate] = useState(today);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] =
    useState<CategoryType>("EXPENSE");
  const [newMerchantName, setNewMerchantName] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const filteredCategories = useMemo(() => {
    const expectedType = mode === "INCOME" ? "INCOME" : "EXPENSE";
    return categories.filter(
      (category) => category.category_type === expectedType,
    );
  }, [categories, mode]);

  const selectedAccount = accounts.find((account) => account.id === accountId);
  const selectedDestination = accounts.find(
    (account) => account.id === destinationAccountId,
  );
  const selectedTransaction = useMemo(
    () =>
      transactions.find(
        (item) => item.transaction.id === selectedTransactionId,
      ) ??
      transactions[0] ??
      null,
    [selectedTransactionId, transactions],
  );

  const totals = useMemo(() => {
    return transactions.reduce(
      (current, item) => {
        const split = primarySplit(item);
        const amount = Number(split?.amount ?? 0);
        if (split?.split_type === "INCOME") current.income += amount;
        if (split?.split_type === "EXPENSE") current.expenses += amount;
        if (split?.split_type === "REFUND") current.refunds += amount;
        return current;
      },
      { expenses: 0, income: 0, refunds: 0 },
    );
  }, [transactions]);

  const debouncedQuery = useDebouncedValue(query, 400);

  useEffect(() => {
    void loadWorkspace(debouncedQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, categoryFilter, debouncedQuery]);

  async function loadWorkspace(searchOverride = query) {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage transactions.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [
      accountsResponse,
      categoriesResponse,
      merchantsResponse,
      transactionsResponse,
    ] = await Promise.all([
      listAccounts(accessToken, false).catch(() => null),
      listCategories(accessToken).catch(() => null),
      listMerchants(accessToken).catch(() => null),
      listMoneyTransactions(accessToken, {
        categoryId: categoryFilter === "ALL" ? undefined : categoryFilter,
        search: searchOverride.trim() || undefined,
        transactionType: typeFilter === "ALL" ? undefined : typeFilter,
      }).catch(() => null),
    ]);

    if (accountsResponse?.data) {
      const activeAccounts = accountsResponse.data.accounts;
      setAccounts(activeAccounts);
      setAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : (activeAccounts[0]?.id ?? ""),
      );
      setDestinationAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : (activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? ""),
      );
    } else {
      setError("Unable to load accounts.");
    }
    if (categoriesResponse?.data) {
      const categoryData = categoriesResponse.data;
      setCategories(categoryData);
      setCategoryId((currentId) =>
        categoryData.some((category) => category.id === currentId)
          ? currentId
          : (categoryData[0]?.id ?? ""),
      );
    }
    if (merchantsResponse?.data) {
      setMerchants(merchantsResponse.data);
    }
    if (transactionsResponse?.data) {
      const nextTransactions = transactionsResponse.data.transactions;
      setTransactions(nextTransactions);
      setSelectedTransactionId((currentId) =>
        nextTransactions.some((item) => item.transaction.id === currentId)
          ? currentId
          : (nextTransactions[0]?.transaction.id ?? null),
      );
    } else {
      setError((current) => current || "Unable to load transactions.");
    }
    setLoading(false);
  }

  async function handleTransactionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !selectedAccount) {
      setError("Select an account first.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");

    const basePayload = {
      amount,
      currency: selectedAccount.currency,
      transaction_date: transactionDate,
      description: description.trim(),
    };
    let response: { data: MoneyTransaction | null } | null = null;

    if (mode === "INCOME") {
      response = await createIncome(accessToken, {
        ...basePayload,
        account_id: selectedAccount.id,
        category_id: categoryId || null,
        merchant_id: merchantId || null,
      }).catch(() => null);
    } else if (mode === "EXPENSE") {
      if (!categoryId) {
        setError("Expense category is required.");
        setSubmitting(false);
        return;
      }
      response = await createExpense(accessToken, {
        ...basePayload,
        account_id: selectedAccount.id,
        category_id: categoryId,
        merchant_id: merchantId || null,
      }).catch(() => null);
    } else if (mode === "TRANSFER") {
      if (
        !selectedDestination ||
        selectedDestination.id === selectedAccount.id
      ) {
        setError("Select a different destination account.");
        setSubmitting(false);
        return;
      }
      response = await createTransfer(accessToken, {
        ...basePayload,
        source_account_id: selectedAccount.id,
        destination_account_id: selectedDestination.id,
      }).catch(() => null);
    } else {
      response = await createRefund(accessToken, {
        ...basePayload,
        account_id: selectedAccount.id,
        category_id: categoryId || null,
        merchant_id: merchantId || null,
      }).catch(() => null);
    }

    if (response?.data) {
      setStatus(`${mode.toLowerCase()} posted.`);
      setDescription("");
      setAmount("0.00");
      setPanelMode("details");
      setSelectedTransactionId(response.data.transaction.id);
      await loadWorkspace();
    } else {
      setError("Unable to post transaction.");
    }
    setSubmitting(false);
  }

  async function handleCategorySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !newCategoryName.trim()) return;
    setSubmitting(true);
    setError("");
    const response = await createCategory(accessToken, {
      name: newCategoryName.trim(),
      category_type: newCategoryType,
    }).catch(() => null);
    if (response?.data) {
      setNewCategoryName("");
      setCategoryId(response.data.id);
      setPanelMode("transaction");
      setStatus("Category created.");
      await loadWorkspace();
    } else {
      setError("Unable to create category.");
    }
    setSubmitting(false);
  }

  async function handleMerchantSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !newMerchantName.trim()) return;
    setSubmitting(true);
    setError("");
    const response = await createMerchant(accessToken, {
      name: newMerchantName.trim(),
    }).catch(() => null);
    if (response?.data) {
      setNewMerchantName("");
      setMerchantId(response.data.id);
      setPanelMode("transaction");
      setStatus("Merchant created.");
      await loadWorkspace();
    } else {
      setError("Unable to create merchant.");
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
    let lastError: unknown = null;
    const response = await reverseMoneyTransaction(
      accessToken,
      transactionId,
    ).catch((err) => {
      lastError = err;
      return null;
    });
    if (response?.data) {
      toast.success("Transaction reversed.");
      setSelectedTransactionId(response.data.transaction.id);
      await loadWorkspace();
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
            Transactions
          </p>
          <h1 className="mt-2 text-2xl font-bold">Money movement workspace</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Scan recent records first, then post income, expenses, transfers,
            refunds, categories, and merchants from focused actions.
          </p>
        </div>
        <Button
          className="self-start bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
          onClick={() => setPanelMode("transaction")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          Add transaction
        </Button>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <MetricBlock
          icon={ReceiptText}
          label="Visible records"
          value={String(transactions.length)}
        />
        <MetricBlock
          icon={ArrowUpRight}
          label="Expenses"
          tone="negative"
          value={formatMoney(String(totals.expenses))}
        />
        <MetricBlock
          icon={ArrowDownLeft}
          label="Income"
          value={formatMoney(String(totals.income))}
        />
        <MetricBlock
          icon={RotateCcw}
          label="Refunds"
          value={formatMoney(String(totals.refunds))}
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
                Transaction listing
              </h2>
              <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
                Filter by type, category, and search text.
              </p>
            </div>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#24362e] px-3 text-sm font-bold text-[#d9ff63] hover:bg-[#304039]"
              onClick={() => setPanelMode("transaction")}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <form
              className="grid min-w-[200px] flex-1 gap-2 text-sm font-semibold text-[#e8f1e8]"
              onSubmit={(event) => {
                event.preventDefault();
                void loadWorkspace();
              }}
            >
              Search
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
                <Input
                  className="h-11 border-[#304039] bg-[#111b16] pl-10 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Description, category, merchant"
                  value={query}
                />
              </div>
            </form>
            <div className="min-w-[150px] flex-1">
              <DarkSelect
                label="Type filter"
                onChange={(value) => setTypeFilter(value as TypeFilter)}
                value={typeFilter}
              >
                <option value="ALL">All types</option>
                {modes.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </DarkSelect>
            </div>
            <div className="min-w-[180px] flex-1">
              <DarkSelect
                label="Category filter"
                onChange={setCategoryFilter}
                value={categoryFilter}
              >
                <option value="ALL">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </DarkSelect>
            </div>
          </div>

          {transactions.length === 0 ? (
            <EmptyState>
              <ReceiptText className="h-6 w-6 text-[#d9ff63]" />
              <span className="mt-3 block text-sm font-semibold">
                No transactions found.
              </span>
              <span className="mt-1 block text-sm text-[#9eb1a5]">
                Post a transaction or adjust the filters.
              </span>
              <button
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#d9ff63] px-4 text-sm font-bold text-[#111b16]"
                onClick={() => setPanelMode("transaction")}
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add transaction
              </button>
            </EmptyState>
          ) : (
            <div className="grid gap-1">
              {transactions.map((item) => (
                <TransactionRow
                  item={item}
                  key={item.transaction.id}
                  onReverse={() =>
                    void handleReverse(
                      item.transaction.id,
                      item.transaction.description,
                    )
                  }
                  onSelect={() => {
                    setSelectedTransactionId(item.transaction.id);
                    setPanelMode("details");
                  }}
                  reversing={reversingId === item.transaction.id}
                  selected={
                    selectedTransaction?.transaction.id === item.transaction.id
                  }
                />
              ))}
            </div>
          )}
        </div>

        <aside className="grid min-w-0 content-start gap-5">
          {panelMode === "transaction" ? (
            <TransactionComposer
              accounts={accounts}
              amount={amount}
              categoryId={categoryId}
              destinationAccountId={destinationAccountId}
              description={description}
              filteredCategories={filteredCategories}
              merchantId={merchantId}
              merchants={merchants}
              mode={mode}
              onClose={() => setPanelMode("details")}
              onSubmit={handleTransactionSubmit}
              selectedAccountId={accountId}
              setAccountId={setAccountId}
              setAmount={setAmount}
              setCategoryId={setCategoryId}
              setDestinationAccountId={setDestinationAccountId}
              setDescription={setDescription}
              setMerchantId={setMerchantId}
              setMode={setMode}
              setPanelMode={setPanelMode}
              setTransactionDate={setTransactionDate}
              submitting={submitting}
              transactionDate={transactionDate}
            />
          ) : panelMode === "category" ? (
            <CategoryPanel
              newCategoryName={newCategoryName}
              newCategoryType={newCategoryType}
              onClose={() => setPanelMode("transaction")}
              onSubmit={handleCategorySubmit}
              setNewCategoryName={setNewCategoryName}
              setNewCategoryType={setNewCategoryType}
              submitting={submitting}
            />
          ) : panelMode === "merchant" ? (
            <MerchantPanel
              newMerchantName={newMerchantName}
              onClose={() => setPanelMode("transaction")}
              onSubmit={handleMerchantSubmit}
              setNewMerchantName={setNewMerchantName}
              submitting={submitting}
            />
          ) : (
            <TransactionDetail
              item={selectedTransaction}
              onReverse={() =>
                selectedTransaction
                  ? void handleReverse(
                      selectedTransaction.transaction.id,
                      selectedTransaction.transaction.description,
                    )
                  : undefined
              }
              reversing={reversingId === selectedTransaction?.transaction.id}
            />
          )}

          <section className="min-w-0 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]">
            <div className="mb-5 flex min-w-0 items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase text-[#d9ff63]">
                  Workspace
                </p>
                <h3 className="mt-1 text-xl font-semibold tracking-normal">
                  Quick actions
                </h3>
              </div>
              <IndianRupee className="h-5 w-5 text-[#d9ff63]" />
            </div>
            <div className="grid gap-2">
              <QuickAction
                icon={ReceiptText}
                label="Post transaction"
                onClick={() => setPanelMode("transaction")}
              />
              <QuickAction
                icon={Tags}
                label="Add category"
                onClick={() => setPanelMode("category")}
              />
              <QuickAction
                icon={Store}
                label="Add merchant"
                onClick={() => setPanelMode("merchant")}
              />
            </div>
          </section>
        </aside>
      </section>
    </div>
  );
}

function TransactionRow({
  item,
  onReverse,
  onSelect,
  reversing,
  selected,
}: {
  item: MoneyTransaction;
  onReverse: () => void;
  onSelect: () => void;
  reversing: boolean;
  selected: boolean;
}) {
  const { formatDate } = useSettings();
  const split = primarySplit(item);
  const mode = split?.split_type ?? "TRANSFER";
  const modeMeta =
    modes.find((candidate) => candidate.value === mode) ?? modes[0];
  const Icon = modeMeta.icon;
  const amount = split?.amount ?? item.transaction.entries[0]?.amount ?? "0.00";
  const currency =
    split?.currency ?? item.transaction.entries[0]?.currency ?? "INR";

  return (
    <div
      className={cn(
        "grid gap-3 rounded-lg border p-4 transition md:grid-cols-[minmax(0,1fr)_auto]",
        selected
          ? "border-[#d9ff63] bg-[#253229]"
          : "border-[#304039] bg-[#101512] hover:border-[#d9ff63]/60",
      )}
    >
      <button
        className="flex min-w-0 items-center gap-3 text-left"
        onClick={onSelect}
        type="button"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#24362e] text-[#d9ff63]">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-[#f7fbf5]">
            {item.transaction.description}
          </span>
          <span className="mt-1 block truncate text-xs font-medium text-[#9eb1a5]">
            {formatDate(item.transaction.transaction_date)}
            {` · ${modeMeta.label}`}
            {split?.category ? ` · ${split.category.name}` : ""}
            {split?.merchant ? ` · ${split.merchant.name}` : ""}
          </span>
        </span>
      </button>

      <div className="flex items-center gap-2 md:justify-end">
        <button
          className="text-left text-sm font-bold text-[#f7fbf5] md:text-right"
          onClick={onSelect}
          type="button"
        >
          {formatMoney(amount, currency)}
        </button>
        <span
          className={cn(
            "rounded-lg px-2 py-1 text-xs font-bold",
            item.transaction.status === "POSTED"
              ? "bg-[#d9ff63] text-[#111b16]"
              : "bg-[#304039] text-[#9eb1a5]",
          )}
        >
          {item.transaction.status}
        </span>
        {item.transaction.status === "POSTED" ? (
          <button
            aria-label={`Reverse ${item.transaction.description}`}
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

function TransactionComposer({
  accounts,
  amount,
  categoryId,
  destinationAccountId,
  description,
  filteredCategories,
  merchantId,
  merchants,
  mode,
  onClose,
  onSubmit,
  selectedAccountId,
  setAccountId,
  setAmount,
  setCategoryId,
  setDestinationAccountId,
  setDescription,
  setMerchantId,
  setMode,
  setPanelMode,
  setTransactionDate,
  submitting,
  transactionDate,
}: {
  accounts: Account[];
  amount: string;
  categoryId: string;
  destinationAccountId: string;
  description: string;
  filteredCategories: Category[];
  merchantId: string;
  merchants: Merchant[];
  mode: WorkflowTransactionType;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  selectedAccountId: string;
  setAccountId: (value: string) => void;
  setAmount: (value: string) => void;
  setCategoryId: (value: string) => void;
  setDestinationAccountId: (value: string) => void;
  setDescription: (value: string) => void;
  setMerchantId: (value: string) => void;
  setMode: (value: WorkflowTransactionType) => void;
  setPanelMode: (value: PanelMode) => void;
  setTransactionDate: (value: string) => void;
  submitting: boolean;
  transactionDate: string;
}) {
  return (
    <form
      className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]"
      onSubmit={onSubmit}
    >
      <div className="mb-1 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            New transaction
          </p>
          <h3 className="mt-1 text-xl font-bold tracking-normal">
            Post money movement
          </h3>
        </div>
        <button
          aria-label="Close transaction form"
          className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#9eb1a5] hover:bg-[#304039] hover:text-[#f7fbf5]"
          onClick={onClose}
          type="button"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {modes.map((item) => (
          <button
            className={cn(
              "flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold",
              mode === item.value
                ? "bg-[#d9ff63] text-[#111b16]"
                : "bg-[#111b16] text-[#9eb1a5] hover:bg-[#24362e] hover:text-[#f7fbf5]",
            )}
            key={item.value}
            onClick={() => setMode(item.value)}
            type="button"
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </button>
        ))}
      </div>

      <DarkLabel>
        Description
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Groceries, salary, ATM cash"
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
        <DarkLabel>
          Amount
          <Input
            className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
            inputMode="decimal"
            onChange={(event) => setAmount(event.target.value)}
            value={amount}
          />
        </DarkLabel>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AccountSelect
          accounts={accounts}
          label={mode === "TRANSFER" ? "Source account" : "Account"}
          onChange={setAccountId}
          value={selectedAccountId}
        />
        {mode === "TRANSFER" ? (
          <AccountSelect
            accounts={accounts}
            label="Destination account"
            onChange={setDestinationAccountId}
            value={destinationAccountId}
          />
        ) : (
          <DarkSelect
            label="Category"
            onChange={setCategoryId}
            value={categoryId}
          >
            <option value="">No category</option>
            {filteredCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </DarkSelect>
        )}
      </div>

      {mode !== "TRANSFER" ? (
        <DarkSelect
          label="Merchant"
          onChange={setMerchantId}
          value={merchantId}
        >
          <option value="">No merchant</option>
          {merchants.map((merchant) => (
            <option key={merchant.id} value={merchant.id}>
              {merchant.name}
            </option>
          ))}
        </DarkSelect>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          className="h-10 rounded-lg bg-[#24362e] text-sm font-bold text-[#d9ff63] hover:bg-[#304039]"
          onClick={() => setPanelMode("category")}
          type="button"
        >
          Add category
        </button>
        <button
          className="h-10 rounded-lg bg-[#24362e] text-sm font-bold text-[#d9ff63] hover:bg-[#304039]"
          onClick={() => setPanelMode("merchant")}
          type="button"
        >
          Add merchant
        </button>
      </div>

      <Button
        className="h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
        disabled={submitting || accounts.length === 0}
        type="submit"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        Post {mode.toLowerCase()}
      </Button>
    </form>
  );
}

function TransactionDetail({
  item,
  onReverse,
  reversing,
}: {
  item: MoneyTransaction | null;
  onReverse: () => void;
  reversing: boolean;
}) {
  const { formatDate } = useSettings();
  if (!item) {
    return <EmptyState>Select a transaction to see details.</EmptyState>;
  }
  const split = primarySplit(item);
  const amount = split?.amount ?? item.transaction.entries[0]?.amount ?? "0.00";
  const currency =
    split?.currency ?? item.transaction.entries[0]?.currency ?? "INR";

  return (
    <section className="min-w-0 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]">
      <div className="mb-6 flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            Selected transaction
          </p>
          <h3 className="mt-1 truncate text-xl font-bold tracking-normal">
            {item.transaction.description}
          </h3>
          <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
            {formatDate(item.transaction.transaction_date)}
            {split?.category ? ` · ${split.category.name}` : ""}
          </p>
        </div>
        <span className="rounded-lg bg-[#d9ff63] px-2 py-1 text-xs font-bold text-[#111b16]">
          {split?.split_type ?? item.transaction.status}
        </span>
      </div>

      <div className="mb-7">
        <p className="text-xs font-bold uppercase text-[#9eb1a5]">Amount</p>
        <p className="mt-1 text-3xl font-bold">
          {formatMoney(amount, currency)}
        </p>
      </div>

      <dl className="grid gap-4">
        <Detail label="Merchant">{split?.merchant?.name ?? "Not set"}</Detail>
        <Detail label="Status">{item.transaction.status}</Detail>
        <Detail label="Tags">
          {item.tags.length ? item.tags.join(", ") : "None"}
        </Detail>
        <Detail label="Ledger lines">
          {String(item.transaction.entries.length)}
        </Detail>
      </dl>

      {item.transaction.status === "POSTED" ? (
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

function CategoryPanel({
  newCategoryName,
  newCategoryType,
  onClose,
  onSubmit,
  setNewCategoryName,
  setNewCategoryType,
  submitting,
}: {
  newCategoryName: string;
  newCategoryType: CategoryType;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setNewCategoryName: (value: string) => void;
  setNewCategoryType: (value: CategoryType) => void;
  submitting: boolean;
}) {
  return (
    <form
      className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]"
      onSubmit={onSubmit}
    >
      <PanelTitle onClose={onClose} title="Add category" />
      <DarkLabel>
        Category name
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) => setNewCategoryName(event.target.value)}
          placeholder="Food, salary"
          value={newCategoryName}
        />
      </DarkLabel>
      <DarkSelect
        label="Category type"
        onChange={(value) => setNewCategoryType(value as CategoryType)}
        value={newCategoryType}
      >
        <option value="EXPENSE">Expense</option>
        <option value="INCOME">Income</option>
      </DarkSelect>
      <Button
        className="h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
        disabled={submitting}
        type="submit"
      >
        <Tags className="h-4 w-4" />
        Create category
      </Button>
    </form>
  );
}

function MerchantPanel({
  newMerchantName,
  onClose,
  onSubmit,
  setNewMerchantName,
  submitting,
}: {
  newMerchantName: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setNewMerchantName: (value: string) => void;
  submitting: boolean;
}) {
  return (
    <form
      className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5 text-[#f7fbf5]"
      onSubmit={onSubmit}
    >
      <PanelTitle onClose={onClose} title="Add merchant" />
      <DarkLabel>
        Merchant name
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) => setNewMerchantName(event.target.value)}
          placeholder="Store or payer"
          value={newMerchantName}
        />
      </DarkLabel>
      <Button
        className="h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
        disabled={submitting}
        type="submit"
      >
        <Store className="h-4 w-4" />
        Create merchant
      </Button>
    </form>
  );
}

function PanelTitle({
  onClose,
  title,
}: {
  onClose: () => void;
  title: string;
}) {
  return (
    <div className="mb-1 flex items-start justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase text-[#d9ff63]">
          Transactions
        </p>
        <h3 className="mt-1 text-xl font-bold tracking-normal">{title}</h3>
      </div>
      <button
        aria-label="Close panel"
        className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#9eb1a5] hover:bg-[#304039] hover:text-[#f7fbf5]"
        onClick={onClose}
        type="button"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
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

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0">
      <dt className="shrink-0 text-xs font-bold uppercase text-[#9eb1a5]">
        {label}
      </dt>
      <dd className="min-w-0 break-words text-right text-sm font-semibold text-[#f7fbf5]">
        {children}
      </dd>
    </div>
  );
}

function QuickAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="flex h-11 items-center justify-between gap-3 rounded-lg bg-[#111b16] px-3 text-sm font-semibold text-[#f7fbf5] hover:bg-[#24362e]"
      onClick={onClick}
      type="button"
    >
      <span className="inline-flex items-center gap-3">
        <Icon className="h-4 w-4 text-[#d9ff63]" />
        {label}
      </span>
      <Plus className="h-4 w-4 text-[#9eb1a5]" />
    </button>
  );
}

function MetricBlock({
  icon: Icon,
  label,
  tone = "positive",
  value,
}: {
  icon: LucideIcon;
  label: string;
  tone?: "positive" | "negative";
  value: string;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17231e] p-4">
      <Icon
        className={cn(
          "h-5 w-5",
          tone === "negative" ? "text-[#ffb19d]" : "text-[#d9ff63]",
        )}
      />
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

function primarySplit(item: MoneyTransaction) {
  return item.splits[0] ?? null;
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
