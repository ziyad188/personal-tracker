"use client";

import {
  CalendarClock,
  CheckCircle2,
  Gauge,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  SkipForward,
  WalletCards,
} from "lucide-react";
import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/components/providers/settings-provider";
import { listAccounts, type Account } from "@/lib/api/accounts";
import {
  createRecurringTransaction,
  createSubscription,
  generateDueOccurrences,
  listRecurringTransactions,
  listSubscriptions,
  pauseRecurringTransaction,
  resumeRecurringTransaction,
  skipRecurringTransaction,
  type RecurrenceFrequency,
  type RecurringMode,
  type RecurringStatus,
  type RecurringTransaction,
  type Subscription,
  type WorkflowTransactionType,
} from "@/lib/api/recurring";
import {
  listCategories,
  listMerchants,
  type Category,
  type Merchant,
} from "@/lib/api/transactions";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);
const frequencies: RecurrenceFrequency[] = [
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "YEARLY",
];
const transactionTypes: WorkflowTransactionType[] = [
  "EXPENSE",
  "INCOME",
  "TRANSFER",
];
type PanelMode = "overview" | "new-recurring" | "new-subscription";
type RecurringFilter = "ALL" | RecurringStatus | "MISSED";

export function RecurringPanel() {
  const { formatDate } = useSettings();
  const [recurring, setRecurring] = useState<RecurringTransaction[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [selectedRecurringId, setSelectedRecurringId] = useState("");
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [filter, setFilter] = useState<RecurringFilter>("ALL");
  const [search, setSearch] = useState("");

  const [name, setName] = useState("Monthly bill");
  const [transactionType, setTransactionType] =
    useState<WorkflowTransactionType>("EXPENSE");
  const [mode, setMode] = useState<RecurringMode>("REMINDER");
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("MONTHLY");
  const [intervalCount, setIntervalCount] = useState(1);
  const [startDate, setStartDate] = useState(today);
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [currency, setCurrency] = useState("INR");
  const [description, setDescription] = useState("Monthly bill");

  const [subscriptionName, setSubscriptionName] = useState("Subscription");
  const [subscriptionAmount, setSubscriptionAmount] = useState("0.00");
  const [subscriptionNextDue, setSubscriptionNextDue] = useState(today);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const moneyAccounts = useMemo(
    () =>
      accounts.filter(
        (account) =>
          account.account_type !== "CREDIT_CARD" &&
          account.account_type !== "RECEIVABLE" &&
          account.account_type !== "LIABILITY",
      ),
    [accounts],
  );
  const selectedRecurring =
    recurring.find((item) => item.id === selectedRecurringId) ??
    recurring[0] ??
    null;
  const activeCount = recurring.filter(
    (item) => item.status === "ACTIVE",
  ).length;
  const missedCount = recurring.filter((item) => item.is_missed).length;
  const dueSoonCount = recurring.filter((item) => {
    if (!item.next_due_date) return false;
    const dueTime = new Date(item.next_due_date).getTime();
    const limit = Date.now() + 1000 * 60 * 60 * 24 * 14;
    return dueTime <= limit && item.status === "ACTIVE";
  }).length;
  const annualSubscriptions = subscriptions.reduce(
    (sum, item) => sum + Number(item.annual_cost),
    0,
  );
  const filteredRecurring = recurring.filter((item) => {
    const matchesSearch =
      `${item.name} ${item.description} ${item.category?.name ?? ""} ${item.merchant?.name ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase());
    const matchesFilter =
      filter === "ALL" ||
      (filter === "MISSED" ? item.is_missed : item.status === filter);
    return matchesSearch && matchesFilter;
  });

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage recurring transactions.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [
      recurringResponse,
      subscriptionResponse,
      accountsResponse,
      categoriesResponse,
      merchantsResponse,
    ] = await Promise.all([
      listRecurringTransactions(accessToken).catch(() => null),
      listSubscriptions(accessToken).catch(() => null),
      listAccounts(accessToken, false).catch(() => null),
      listCategories(accessToken, "EXPENSE").catch(() => null),
      listMerchants(accessToken).catch(() => null),
    ]);
    const loadedRecurring = recurringResponse?.data ?? [];
    setRecurring(loadedRecurring);
    setSelectedRecurringId(
      (current) => current || loadedRecurring[0]?.id || "",
    );
    if (subscriptionResponse?.data) setSubscriptions(subscriptionResponse.data);
    if (accountsResponse?.data) {
      setAccounts(accountsResponse.data.accounts);
      const first = accountsResponse.data.accounts.find(
        (account) => account.account_type !== "CREDIT_CARD",
      );
      setSourceAccountId((current) => current || first?.id || "");
      setDestinationAccountId((current) => current || first?.id || "");
      setCurrency(first?.currency ?? "INR");
    }
    const loadedCategories = categoriesResponse?.data ?? [];
    if (loadedCategories.length) {
      setCategories(loadedCategories);
      setCategoryId((current) => current || loadedCategories[0]?.id || "");
    }
    if (merchantsResponse?.data) setMerchants(merchantsResponse.data);
    setLoading(false);
  }

  async function handleCreateRecurring(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !name.trim() || !description.trim()) return;
    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createRecurringTransaction(accessToken, {
      name: name.trim(),
      transaction_type: transactionType,
      mode,
      frequency,
      interval_count: intervalCount,
      start_date: startDate,
      source_account_id:
        transactionType === "INCOME" ? null : sourceAccountId || null,
      destination_account_id:
        transactionType === "EXPENSE" ? null : destinationAccountId || null,
      category_id: transactionType === "EXPENSE" ? categoryId || null : null,
      merchant_id: transactionType === "EXPENSE" ? merchantId || null : null,
      amount,
      currency,
      description: description.trim(),
    }).catch(() => null);
    if (response?.data) {
      setSelectedRecurringId(response.data.id);
      setPanelMode("overview");
      setStatus("Recurring transaction created.");
      await loadWorkspace();
    } else {
      setError("Unable to create recurring transaction.");
    }
    setSubmitting(false);
  }

  async function handleCreateSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !subscriptionName.trim() || !sourceAccountId) return;
    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createSubscription(accessToken, {
      name: subscriptionName.trim(),
      account_id: sourceAccountId,
      category_id: categoryId || null,
      amount: subscriptionAmount,
      currency,
      frequency,
      started_on: startDate,
      next_due_date: subscriptionNextDue,
    }).catch(() => null);
    if (response?.data) {
      setPanelMode("overview");
      setStatus("Subscription created.");
      await loadWorkspace();
    } else {
      setError("Unable to create subscription.");
    }
    setSubmitting(false);
  }

  async function runAction(action: () => Promise<unknown>, message: string) {
    setSubmitting(true);
    setError("");
    setStatus("");
    try {
      await action();
      setStatus(message);
      await loadWorkspace();
    } catch {
      setError("Unable to update recurring item.");
    }
    setSubmitting(false);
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
          <p className="text-xs font-bold uppercase text-[#d6ff63]">
            Recurring money
          </p>
          <h1 className="mt-2 text-2xl font-bold">
            Schedule and subscriptions
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Track fixed payments, reminders, missed dues, and subscriptions from
            one focused workspace.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            onClick={() => setPanelMode("new-recurring")}
            type="button"
          >
            <Plus className="h-4 w-4" />
            New recurring
          </Button>
          <Button
            className="border border-[#304039] bg-[#17211c] text-[#f7fbf5]"
            onClick={() => setPanelMode("new-subscription")}
            type="button"
          >
            <WalletCards className="h-4 w-4" />
            Subscription
          </Button>
        </div>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <Metric label="Active" value={activeCount} icon={CalendarClock} />
        <Metric label="Due soon" value={dueSoonCount} icon={Gauge} />
        <Metric label="Missed" value={missedCount} icon={SkipForward} />
        <Metric
          label="Subscriptions/year"
          value={formatMoney(String(annualSubscriptions), currency)}
          icon={WalletCards}
        />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.74fr_1.26fr]">
        <section className="grid content-start gap-4">
          <div className="flex min-h-11 items-center gap-2 rounded-lg border border-[#304039] bg-[#17211c] px-3">
            <Search className="h-4 w-4 text-[#9eb1a5]" />
            <input
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[#f7fbf5] outline-none placeholder:text-[#66766c]"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search schedule"
              value={search}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(["ALL", "ACTIVE", "PAUSED", "ENDED", "MISSED"] as const).map(
              (item) => (
                <FilterButton
                  isActive={filter === item}
                  key={item}
                  label={item}
                  onClick={() => setFilter(item)}
                />
              ),
            )}
          </div>

          <div className="grid gap-2">
            {filteredRecurring.length ? (
              filteredRecurring.map((item) => (
                <RecurringRow
                  isSelected={item.id === selectedRecurring?.id}
                  item={item}
                  key={item.id}
                  onClick={() => {
                    setSelectedRecurringId(item.id);
                    setPanelMode("overview");
                  }}
                />
              ))
            ) : (
              <EmptyState>
                <CalendarClock className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 font-semibold">No matching schedule.</p>
              </EmptyState>
            )}
          </div>

          <section className="grid gap-2 border-t border-[#304039] pt-4">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <h2 className="text-sm font-bold">Subscriptions</h2>
              <Badge className="bg-[#253229] text-[#d6ff63]">
                {subscriptions.length}
              </Badge>
            </div>
            {subscriptions.length ? (
              subscriptions.map((item) => (
                <SubscriptionRow item={item} key={item.id} />
              ))
            ) : (
              <p className="rounded-lg border border-dashed border-[#304039] px-4 py-5 text-center text-sm text-[#9eb1a5]">
                No subscriptions yet.
              </p>
            )}
          </section>
        </section>

        <section className="grid content-start gap-5">
          {error ? (
            <Alert tone="danger">{error}</Alert>
          ) : status ? (
            <Alert tone="success">{status}</Alert>
          ) : null}

          {selectedRecurring && panelMode === "overview" ? (
            <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
              <div className="relative min-h-56 p-5">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
                <div className="relative grid min-h-48 content-between gap-8">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase text-[#d6ff63]">
                        {selectedRecurring.transaction_type} /{" "}
                        {selectedRecurring.mode}
                      </p>
                      <h2 className="mt-2 text-2xl font-bold">
                        {selectedRecurring.name}
                      </h2>
                      <p className="mt-1 max-w-xl text-sm text-[#9eb1a5]">
                        {selectedRecurring.description}
                      </p>
                    </div>
                    <StatusBadge
                      isMissed={selectedRecurring.is_missed}
                      status={selectedRecurring.status}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Fact
                      label="Amount"
                      value={formatMoney(
                        selectedRecurring.amount,
                        selectedRecurring.currency,
                      )}
                    />
                    <Fact
                      label="Next due"
                      value={
                        selectedRecurring.next_due_date
                          ? formatDate(selectedRecurring.next_due_date)
                          : "Not planned"
                      }
                    />
                    <Fact
                      label="Frequency"
                      value={`${selectedRecurring.interval_count}x ${selectedRecurring.frequency}`}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <WorkspacePanel
            accounts={moneyAccounts}
            amount={amount}
            categories={categories}
            categoryId={categoryId}
            currency={currency}
            description={description}
            destinationAccountId={destinationAccountId}
            frequency={frequency}
            intervalCount={intervalCount}
            merchants={merchants}
            merchantId={merchantId}
            mode={mode}
            name={name}
            panelMode={panelMode}
            selectedRecurring={selectedRecurring}
            setAmount={setAmount}
            setCategoryId={setCategoryId}
            setCurrency={setCurrency}
            setDescription={setDescription}
            setDestinationAccountId={setDestinationAccountId}
            setFrequency={setFrequency}
            setIntervalCount={setIntervalCount}
            setMerchantId={setMerchantId}
            setMode={setMode}
            setName={setName}
            setPanelMode={setPanelMode}
            setSourceAccountId={setSourceAccountId}
            setStartDate={setStartDate}
            setSubscriptionAmount={setSubscriptionAmount}
            setSubscriptionName={setSubscriptionName}
            setSubscriptionNextDue={setSubscriptionNextDue}
            setTransactionType={setTransactionType}
            sourceAccountId={sourceAccountId}
            startDate={startDate}
            submitting={submitting}
            subscriptionAmount={subscriptionAmount}
            subscriptionName={subscriptionName}
            subscriptionNextDue={subscriptionNextDue}
            transactionType={transactionType}
            onCreateRecurring={handleCreateRecurring}
            onCreateSubscription={handleCreateSubscription}
            onGenerateDue={() =>
              runAction(
                () => generateDueOccurrences(getAccessToken() ?? ""),
                "Due recurring transactions generated.",
              )
            }
            onPause={(id) =>
              runAction(
                () => pauseRecurringTransaction(getAccessToken() ?? "", id),
                "Recurring transaction paused.",
              )
            }
            onResume={(id) =>
              runAction(
                () => resumeRecurringTransaction(getAccessToken() ?? "", id),
                "Recurring transaction resumed.",
              )
            }
            onSkip={(id) =>
              runAction(
                () => skipRecurringTransaction(getAccessToken() ?? "", id),
                "Next occurrence skipped.",
              )
            }
          />
        </section>
      </div>
    </div>
  );
}

function WorkspacePanel({
  accounts,
  amount,
  categories,
  categoryId,
  currency,
  description,
  destinationAccountId,
  frequency,
  intervalCount,
  merchants,
  merchantId,
  mode,
  name,
  panelMode,
  selectedRecurring,
  setAmount,
  setCategoryId,
  setCurrency,
  setDescription,
  setDestinationAccountId,
  setFrequency,
  setIntervalCount,
  setMerchantId,
  setMode,
  setName,
  setPanelMode,
  setSourceAccountId,
  setStartDate,
  setSubscriptionAmount,
  setSubscriptionName,
  setSubscriptionNextDue,
  setTransactionType,
  sourceAccountId,
  startDate,
  submitting,
  subscriptionAmount,
  subscriptionName,
  subscriptionNextDue,
  transactionType,
  onCreateRecurring,
  onCreateSubscription,
  onGenerateDue,
  onPause,
  onResume,
  onSkip,
}: WorkspacePanelProps) {
  const { formatDate } = useSettings();
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{getPanelTitle(panelMode)}</h2>
          <p className="text-sm text-[#9eb1a5]">
            {getPanelDescription(panelMode)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            className="border border-[#304039] bg-[#101512] text-[#f7fbf5]"
            disabled={submitting}
            onClick={onGenerateDue}
            type="button"
          >
            <Play className="h-4 w-4" />
            Generate due
          </Button>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            onClick={() => setPanelMode("new-recurring")}
            type="button"
          >
            <Plus className="h-4 w-4" />
            New
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <ModeButton
          icon={Gauge}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={CalendarClock}
          isActive={panelMode === "new-recurring"}
          label="Recurring"
          onClick={() => setPanelMode("new-recurring")}
        />
        <ModeButton
          icon={WalletCards}
          isActive={panelMode === "new-subscription"}
          label="Subscription"
          onClick={() => setPanelMode("new-subscription")}
        />
      </div>

      {panelMode === "overview" && selectedRecurring ? (
        <div className="grid gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
              <Detail label="Source">
                {selectedRecurring.source_account?.name ?? "Not set"}
              </Detail>
              <Detail label="Destination">
                {selectedRecurring.destination_account?.name ?? "Not set"}
              </Detail>
              <Detail label="Category">
                {selectedRecurring.category?.name ?? "None"}
              </Detail>
              <Detail label="Merchant">
                {selectedRecurring.merchant?.name ?? "None"}
              </Detail>
            </div>
            <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
              <Detail label="Start">
                {formatDate(selectedRecurring.start_date)}
              </Detail>
              <Detail label="End">
                {selectedRecurring.end_date
                  ? formatDate(selectedRecurring.end_date)
                  : "Open"}
              </Detail>
              <Detail label="Occurrences">
                {selectedRecurring.occurrences.length}
              </Detail>
              <Detail label="Updated">
                {new Date(selectedRecurring.updated_at).toLocaleDateString(
                  "en-IN",
                )}
              </Detail>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedRecurring.status === "PAUSED" ? (
              <Button
                className="bg-[#d6ff63] text-[#101512]"
                disabled={submitting}
                onClick={() => onResume(selectedRecurring.id)}
                type="button"
              >
                <Play className="h-4 w-4" />
                Resume
              </Button>
            ) : (
              <Button
                className="border border-[#304039] bg-[#101512] text-[#f7fbf5]"
                disabled={submitting}
                onClick={() => onPause(selectedRecurring.id)}
                type="button"
              >
                <Pause className="h-4 w-4" />
                Pause
              </Button>
            )}
            <Button
              className="border border-[#3a2a26] bg-[#3a2a26] text-[#ffb19d]"
              disabled={submitting || selectedRecurring.status !== "ACTIVE"}
              onClick={() => onSkip(selectedRecurring.id)}
              type="button"
            >
              <SkipForward className="h-4 w-4" />
              Skip next
            </Button>
          </div>
        </div>
      ) : null}

      {panelMode === "overview" && !selectedRecurring ? (
        <EmptyState>
          <CalendarClock className="mx-auto h-7 w-7 text-[#d6ff63]" />
          <p className="mt-3 font-semibold">
            Create a recurring item to start this schedule.
          </p>
        </EmptyState>
      ) : null}

      {panelMode === "new-recurring" ? (
        <form className="grid gap-5" onSubmit={onCreateRecurring}>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Name
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </DarkLabel>
            <DarkLabel>
              Description
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setDescription(event.target.value)}
                value={description}
              />
            </DarkLabel>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkSelect
              label="Type"
              onChange={(value) =>
                setTransactionType(value as WorkflowTransactionType)
              }
              value={transactionType}
            >
              {transactionTypes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </DarkSelect>
            <DarkSelect
              label="Mode"
              onChange={(value) => setMode(value as RecurringMode)}
              value={mode}
            >
              <option value="REMINDER">REMINDER</option>
              <option value="AUTO_CREATE">AUTO_CREATE</option>
            </DarkSelect>
            <DarkSelect
              label="Frequency"
              onChange={(value) => setFrequency(value as RecurrenceFrequency)}
              value={frequency}
            >
              {frequencies.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </DarkSelect>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Start
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setStartDate(event.target.value)}
                type="date"
                value={startDate}
              />
            </DarkLabel>
            <DarkLabel>
              Every
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                min={1}
                onChange={(event) =>
                  setIntervalCount(Number(event.target.value))
                }
                type="number"
                value={intervalCount}
              />
            </DarkLabel>
            <DarkLabel>
              Amount
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setAmount(event.target.value)}
                value={amount}
              />
            </DarkLabel>
          </div>
          <DarkSelect
            label={
              transactionType === "INCOME"
                ? "Destination account"
                : "Source account"
            }
            onChange={(value) => {
              setSourceAccountId(value);
              setDestinationAccountId(value);
              setCurrency(
                accounts.find((account) => account.id === value)?.currency ??
                  currency,
              );
            }}
            value={
              transactionType === "INCOME"
                ? destinationAccountId
                : sourceAccountId
            }
          >
            <option value="">Select account</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} - {account.currency}
              </option>
            ))}
          </DarkSelect>
          {transactionType === "TRANSFER" ? (
            <DarkSelect
              label="Destination account"
              onChange={setDestinationAccountId}
              value={destinationAccountId}
            >
              <option value="">Select account</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} - {account.currency}
                </option>
              ))}
            </DarkSelect>
          ) : null}
          {transactionType === "EXPENSE" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <DarkSelect
                label="Category"
                onChange={setCategoryId}
                value={categoryId}
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </DarkSelect>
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
            </div>
          ) : null}
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Create recurring
          </Button>
        </form>
      ) : null}

      {panelMode === "new-subscription" ? (
        <form className="grid gap-5" onSubmit={onCreateSubscription}>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Name
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setSubscriptionName(event.target.value)}
                value={subscriptionName}
              />
            </DarkLabel>
            <DarkLabel>
              Amount
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setSubscriptionAmount(event.target.value)}
                value={subscriptionAmount}
              />
            </DarkLabel>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkSelect
              label="Account"
              onChange={setSourceAccountId}
              value={sourceAccountId}
            >
              <option value="">Select account</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} - {account.currency}
                </option>
              ))}
            </DarkSelect>
            <DarkSelect
              label="Frequency"
              onChange={(value) => setFrequency(value as RecurrenceFrequency)}
              value={frequency}
            >
              {frequencies.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </DarkSelect>
            <DarkLabel>
              Next due
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setSubscriptionNextDue(event.target.value)}
                type="date"
                value={subscriptionNextDue}
              />
            </DarkLabel>
          </div>
          <DarkSelect
            label="Category"
            onChange={setCategoryId}
            value={categoryId}
          >
            <option value="">No category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </DarkSelect>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Create subscription
          </Button>
        </form>
      ) : null}
    </div>
  );
}

type WorkspacePanelProps = {
  accounts: Account[];
  amount: string;
  categories: Category[];
  categoryId: string;
  currency: string;
  description: string;
  destinationAccountId: string;
  frequency: RecurrenceFrequency;
  intervalCount: number;
  merchants: Merchant[];
  merchantId: string;
  mode: RecurringMode;
  name: string;
  panelMode: PanelMode;
  selectedRecurring: RecurringTransaction | null;
  sourceAccountId: string;
  startDate: string;
  submitting: boolean;
  subscriptionAmount: string;
  subscriptionName: string;
  subscriptionNextDue: string;
  transactionType: WorkflowTransactionType;
  setAmount: (value: string) => void;
  setCategoryId: (value: string) => void;
  setCurrency: (value: string) => void;
  setDescription: (value: string) => void;
  setDestinationAccountId: (value: string) => void;
  setFrequency: (value: RecurrenceFrequency) => void;
  setIntervalCount: (value: number) => void;
  setMerchantId: (value: string) => void;
  setMode: (value: RecurringMode) => void;
  setName: (value: string) => void;
  setPanelMode: (value: PanelMode) => void;
  setSourceAccountId: (value: string) => void;
  setStartDate: (value: string) => void;
  setSubscriptionAmount: (value: string) => void;
  setSubscriptionName: (value: string) => void;
  setSubscriptionNextDue: (value: string) => void;
  setTransactionType: (value: WorkflowTransactionType) => void;
  onCreateRecurring: (event: FormEvent<HTMLFormElement>) => void;
  onCreateSubscription: (event: FormEvent<HTMLFormElement>) => void;
  onGenerateDue: () => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onSkip: (id: string) => void;
};

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarClock;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <Icon className="h-5 w-5 text-[#d6ff63]" />
      <div>
        <p className="text-xs font-semibold uppercase text-[#9eb1a5]">
          {label}
        </p>
        <p className="mt-1 text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}

function RecurringRow({
  isSelected,
  item,
  onClick,
}: {
  isSelected: boolean;
  item: RecurringTransaction;
  onClick: () => void;
}) {
  const { formatDate } = useSettings();
  return (
    <button
      className={cn(
        "grid gap-3 rounded-lg border p-4 text-left transition hover:border-[#d6ff63]/60",
        isSelected
          ? "border-[#d6ff63] bg-[#253229]"
          : "border-[#304039] bg-[#17211c]",
      )}
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{item.name}</p>
          <p className="mt-1 truncate text-xs text-[#9eb1a5]">
            {item.next_due_date
              ? `Next ${formatDate(item.next_due_date)}`
              : "No next date"}{" "}
            / {item.frequency}
          </p>
        </div>
        <StatusBadge isMissed={item.is_missed} status={item.status} />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="text-[#9eb1a5]">{item.transaction_type}</span>
        <span className="font-bold">
          {formatMoney(item.amount, item.currency)}
        </span>
      </div>
    </button>
  );
}

function SubscriptionRow({ item }: { item: Subscription }) {
  const { formatDate } = useSettings();
  return (
    <div className="grid gap-2 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{item.name}</p>
          <p className="mt-1 text-xs text-[#9eb1a5]">
            Next {formatDate(item.next_due_date)} / {item.frequency}
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">{item.status}</Badge>
      </div>
      <p className="text-sm font-bold">
        {formatMoney(item.annual_cost, item.currency)} / year
      </p>
    </div>
  );
}

function StatusBadge({
  isMissed,
  status,
}: {
  isMissed: boolean;
  status: RecurringStatus;
}) {
  return (
    <Badge
      className={cn(
        "shrink-0 bg-[#253229] text-[#d6ff63]",
        (isMissed || status !== "ACTIVE") && "bg-[#3a2a26] text-[#ffb19d]",
      )}
    >
      {isMissed ? "MISSED" : status}
    </Badge>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}

function Detail({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
      <span className="shrink-0 text-[#9eb1a5]">{label}</span>
      <span className="min-w-0 break-words text-right font-semibold text-[#f7fbf5]">
        {children}
      </span>
    </div>
  );
}

function ModeButton({
  icon: Icon,
  isActive,
  label,
  onClick,
}: {
  icon: typeof CalendarClock;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "flex h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold",
        isActive
          ? "border-[#d6ff63] bg-[#253229] text-[#d6ff63]"
          : "border-[#304039] bg-[#101512] text-[#9eb1a5]",
      )}
      onClick={onClick}
      type="button"
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function FilterButton({
  isActive,
  label,
  onClick,
}: {
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "h-9 rounded-full border px-3 text-xs font-bold",
        isActive
          ? "border-[#d6ff63] bg-[#253229] text-[#d6ff63]"
          : "border-[#304039] bg-[#17211c] text-[#9eb1a5]",
      )}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#9eb1a5]">
      {children}
    </Label>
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
    <DarkLabel>
      {label}
      <select
        className="h-10 rounded-lg border border-[#304039] bg-[#101512] px-3 text-sm font-medium text-[#f7fbf5] outline-none focus:border-[#d6ff63]"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </DarkLabel>
  );
}

function Alert({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "danger" | "success";
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-3 text-sm font-semibold",
        tone === "danger"
          ? "border-[#6d3427] bg-[#3a2a26] text-[#ffb19d]"
          : "border-[#465530] bg-[#253229] text-[#d6ff63]",
      )}
    >
      {children}
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[#304039] bg-[#101512] px-4 py-8 text-center text-sm text-[#9eb1a5]">
      {children}
    </div>
  );
}

function getPanelTitle(panelMode: PanelMode) {
  if (panelMode === "new-recurring") return "New recurring transaction";
  if (panelMode === "new-subscription") return "New subscription";
  return "Schedule details";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "new-recurring") {
    return "Create a fixed income, expense, or transfer schedule.";
  }
  if (panelMode === "new-subscription") {
    return "Capture subscription cost and next due date separately.";
  }
  return "Review due dates, linked accounts, and quick actions.";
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
