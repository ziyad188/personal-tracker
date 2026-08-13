"use client";

import {
  Gauge,
  IndianRupee,
  Loader2,
  PiggyBank,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useSettings } from "@/components/providers/settings-provider";
import { useToast } from "@/components/providers/toast-provider";
import { getErrorMessage } from "@/lib/api/error";
import {
  createBudget,
  getCurrentBudget,
  getSafeToSpend,
  listBudgets,
  updateBudget,
  type Budget,
  type BudgetCategory,
  type BudgetPeriodType,
  type SafeToSpend,
} from "@/lib/api/budgets";
import { listCategories, type Category } from "@/lib/api/transactions";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);

type CategoryDraft = {
  categoryId: string;
  amount: string;
};

type PanelMode = "overview" | "new-budget";
type BudgetFilter = "ALL" | "ACTIVE" | "INACTIVE";

export function BudgetsPanel() {
  const confirm = useConfirm();
  const toast = useToast();
  const { formatDate } = useSettings();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [currentBudget, setCurrentBudget] = useState<Budget | null>(null);
  const [safeToSpend, setSafeToSpend] = useState<SafeToSpend | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedBudgetId, setSelectedBudgetId] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [filter, setFilter] = useState<BudgetFilter>("ALL");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("Monthly budget");
  const [currency, setCurrency] = useState("INR");
  const [periodType, setPeriodType] = useState<BudgetPeriodType>("MONTHLY");
  const [startDate, setStartDate] = useState(today.slice(0, 8) + "01");
  const [endDate, setEndDate] = useState(today);
  const [amount, setAmount] = useState("0.00");
  const [reservedEmergencyAmount, setReservedEmergencyAmount] =
    useState("0.00");
  const [categoryDrafts, setCategoryDrafts] = useState<CategoryDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectedBudget = useMemo(
    () =>
      budgets.find((budget) => budget.id === selectedBudgetId) ??
      currentBudget ??
      budgets[0] ??
      null,
    [budgets, currentBudget, selectedBudgetId],
  );

  const filteredBudgets = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return budgets.filter((budget) => {
      if (filter === "ACTIVE" && !budget.is_active) return false;
      if (filter === "INACTIVE" && budget.is_active) return false;
      if (!normalizedQuery) return true;
      return [
        budget.name,
        budget.currency,
        budget.period_type,
        budget.start_date,
        budget.end_date,
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [budgets, filter, query]);

  const activeBudgets = budgets.filter((budget) => budget.is_active);
  const totalPlanned = budgets.reduce(
    (sum, budget) => sum + Number(budget.amount),
    0,
  );
  const totalUsed = budgets.reduce(
    (sum, budget) => sum + Number(budget.net_usage_amount),
    0,
  );
  const selectedUsagePercent = Number(selectedBudget?.usage_percent ?? 0);
  const categoryDraftTotal = categoryDrafts.reduce(
    (sum, draft) => sum + Number(draft.amount || 0),
    0,
  );

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage budgets.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [budgetsResponse, currentResponse, safeResponse, categoriesResponse] =
      await Promise.all([
        listBudgets(accessToken).catch(() => null),
        getCurrentBudget(accessToken).catch(() => null),
        getSafeToSpend(accessToken).catch(() => null),
        listCategories(accessToken, "EXPENSE").catch(() => null),
      ]);

    if (budgetsResponse?.data) {
      const budgetData = budgetsResponse.data;
      setBudgets(budgetData);
      setSelectedBudgetId((currentId) => {
        if (budgetData.some((budget) => budget.id === currentId)) {
          return currentId;
        }
        return (
          currentResponse?.data?.id ??
          budgetData.find((budget) => budget.is_active)?.id ??
          budgetData[0]?.id ??
          null
        );
      });
    } else {
      setError("Unable to load budgets.");
    }

    if (currentResponse) setCurrentBudget(currentResponse.data);
    if (safeResponse?.data) setSafeToSpend(safeResponse.data);

    if (categoriesResponse?.data) {
      const categoryData = categoriesResponse.data;
      setCategories(categoryData);
      setCategoryDrafts((current) =>
        current.length > 0
          ? current
          : [{ categoryId: categoryData[0]?.id ?? "", amount: "0.00" }],
      );
    }

    setLoading(false);
  }

  async function handleCreateBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to create budgets.");
      return;
    }
    if (!name.trim()) {
      setError("Budget name is required.");
      return;
    }

    const categoryPayload = categoryDrafts.filter(
      (item) => item.categoryId && Number(item.amount) > 0,
    );
    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createBudget(accessToken, {
      name: name.trim(),
      currency: currency.toUpperCase(),
      period_type: periodType,
      start_date: startDate,
      end_date: endDate,
      amount,
      reserved_emergency_amount: reservedEmergencyAmount,
      categories: categoryPayload.map((item) => ({
        category_id: item.categoryId,
        amount: item.amount,
      })),
      alert_thresholds: ["80.00", "100.00"],
    }).catch(() => null);

    if (response?.data) {
      setStatus("Budget created.");
      setSelectedBudgetId(response.data.id);
      setPanelMode("overview");
      await loadWorkspace();
    } else {
      setError("Unable to create budget.");
    }
    setSubmitting(false);
  }

  async function handleDeactivateBudget() {
    const accessToken = getAccessToken();
    if (!accessToken || !selectedBudget) return;

    const confirmed = await confirm({
      title: `Deactivate "${selectedBudget.name}"?`,
      description:
        "This budget will stop tracking usage. You can create a new one anytime.",
      confirmLabel: "Deactivate",
      destructive: true,
    });
    if (!confirmed) return;

    setDeactivating(true);
    setError("");
    setStatus("");
    let lastError: unknown = null;
    const response = await updateBudget(accessToken, selectedBudget.id, {
      is_active: false,
    }).catch((err) => {
      lastError = err;
      return null;
    });

    if (response?.data) {
      toast.success(`${selectedBudget.name} deactivated.`);
      await loadWorkspace();
    } else {
      toast.error(getErrorMessage(lastError, "Unable to deactivate budget."));
    }
    setDeactivating(false);
  }

  function updateCategoryDraft(index: number, patch: Partial<CategoryDraft>) {
    setCategoryDrafts((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  }

  function removeCategoryDraft(index: number) {
    setCategoryDrafts((current) =>
      current.length === 1
        ? current
        : current.filter((_, itemIndex) => itemIndex !== index),
    );
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6">
        <PanelSkeleton />
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <section className="overflow-hidden rounded-lg border border-[#2b3a33] bg-[#17211c]">
        <div className="grid gap-6 p-5 lg:grid-cols-[1.25fr_0.75fr] lg:p-7">
          <div className="grid content-between gap-8">
            <div>
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-[#d6ff63] text-[#101512]">
                <PiggyBank className="h-5 w-5" />
              </div>
              <h1 className="max-w-3xl text-3xl font-bold tracking-normal text-[#f7fbf5] sm:text-4xl">
                Budgets
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#9eb1a5]">
                Plan spending, watch category usage, and keep emergency reserves
                separated from safe-to-spend money.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric
                icon={Gauge}
                label="Used"
                value={`${currentBudget?.usage_percent ?? "0.00"}%`}
              />
              <Metric
                icon={PiggyBank}
                label="Remaining"
                value={formatMoney(
                  currentBudget?.remaining_amount ?? "0.00",
                  currentBudget?.currency,
                )}
              />
              <Metric
                icon={ShieldCheck}
                label="Safe"
                value={formatMoney(
                  safeToSpend?.safe_to_spend ?? "0.00",
                  safeToSpend?.currency,
                )}
              />
            </div>
          </div>
          <div className="grid content-between gap-5 rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
            <div className="flex min-w-0 items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase text-[#9eb1a5]">
                  Planned volume
                </p>
                <p className="mt-2 text-3xl font-bold text-[#f7fbf5]">
                  {formatMoney(String(totalPlanned))}
                </p>
              </div>
              <Badge className="bg-[#ff7a59] text-[#101512]">
                {activeBudgets.length} active
              </Badge>
            </div>
            <UsageBar
              value={totalPlanned ? (totalUsed / totalPlanned) * 100 : 0}
            />
            <div className="grid grid-cols-2 gap-3 text-sm">
              <HeroStat label="Used" value={formatMoney(String(totalUsed))} />
              <HeroStat
                label="Reserve"
                value={formatMoney(
                  safeToSpend?.reserved_emergency_amount ?? "0.00",
                  safeToSpend?.currency,
                )}
              />
            </div>
          </div>
        </div>
      </section>

      {error ? (
        <Notice tone="error" onDismiss={() => setError("")}>
          {error}
        </Notice>
      ) : null}
      {status ? (
        <Notice tone="success" onDismiss={() => setStatus("")}>
          {status}
        </Notice>
      ) : null}

      <section className="grid gap-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#f7fbf5]">Plans</h2>
              <p className="text-sm text-[#9eb1a5]">
                Search and select a budget period.
              </p>
            </div>
            <IconButton
              label="New budget"
              onClick={() => setPanelMode("new-budget")}
            >
              <Plus className="h-4 w-4" />
            </IconButton>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9eb1a5]" />
            <Input
              className="h-11 border-[#304039] bg-[#17211c] pl-9 text-[#f7fbf5] placeholder:text-[#6d7f74]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search budget, period, currency"
              value={query}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {(["ALL", "ACTIVE", "INACTIVE"] as BudgetFilter[]).map((item) => (
              <ModeButton
                icon={SlidersHorizontal}
                isActive={filter === item}
                key={item}
                label={item.toLowerCase()}
                onClick={() => setFilter(item)}
              />
            ))}
          </div>

          {filteredBudgets.length === 0 ? (
            <EmptyState>
              <PiggyBank className="mx-auto h-7 w-7 text-[#d6ff63]" />
              <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                No budgets found.
              </p>
              <Button
                className="mt-4 bg-[#d6ff63] text-[#101512]"
                onClick={() => setPanelMode("new-budget")}
                type="button"
              >
                <Plus className="h-4 w-4" />
                New budget
              </Button>
            </EmptyState>
          ) : (
            <div className="grid gap-3">
              {filteredBudgets.map((budget) => (
                <BudgetRow
                  budget={budget}
                  isSelected={budget.id === selectedBudget?.id}
                  key={budget.id}
                  onClick={() => {
                    setSelectedBudgetId(budget.id);
                    setPanelMode("overview");
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="grid content-start gap-5">
          {selectedBudget ? (
            <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
              <div className="relative min-h-56 p-5">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(214,255,99,0.16),transparent_35%),radial-gradient(circle_at_90%_10%,rgba(255,122,89,0.18),transparent_32%)]" />
                <div className="relative grid min-h-48 content-between gap-8">
                  <div className="flex min-w-0 items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase text-[#d6ff63]">
                        {selectedBudget.period_type}
                      </p>
                      <h2 className="mt-2 text-2xl font-bold text-[#f7fbf5]">
                        {selectedBudget.name}
                      </h2>
                      <p className="mt-1 text-sm text-[#9eb1a5]">
                        {formatDate(selectedBudget.start_date)} to{" "}
                        {formatDate(selectedBudget.end_date)}
                      </p>
                    </div>
                    <Badge
                      className={cn(
                        "bg-[#253229] text-[#d6ff63]",
                        !selectedBudget.is_active &&
                          "bg-[#3a2a26] text-[#ffb19d]",
                      )}
                    >
                      {selectedBudget.is_active ? "ACTIVE" : "INACTIVE"}
                    </Badge>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <CardFact
                      label="Budget"
                      value={formatMoney(
                        selectedBudget.amount,
                        selectedBudget.currency,
                      )}
                    />
                    <CardFact
                      label="Used"
                      value={formatMoney(
                        selectedBudget.net_usage_amount,
                        selectedBudget.currency,
                      )}
                    />
                    <CardFact
                      label="Remaining"
                      value={formatMoney(
                        selectedBudget.remaining_amount,
                        selectedBudget.currency,
                      )}
                    />
                  </div>
                  <UsageBar value={selectedUsagePercent} />
                </div>
              </div>
            </div>
          ) : panelMode === "new-budget" ? null : (
            <EmptyState>
              <PiggyBank className="mx-auto h-7 w-7 text-[#d6ff63]" />
              <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                Create a budget to start planning.
              </p>
              <Button
                className="mt-4 bg-[#d6ff63] text-[#101512]"
                onClick={() => setPanelMode("new-budget")}
                type="button"
              >
                <Plus className="h-4 w-4" />
                New budget
              </Button>
            </EmptyState>
          )}

          {selectedBudget || panelMode === "new-budget" ? (
            <WorkspacePanel
              amount={amount}
              categories={categories}
              categoryDrafts={categoryDrafts}
              categoryDraftTotal={categoryDraftTotal}
              currency={currency}
              deactivating={deactivating}
              endDate={endDate}
              name={name}
              panelMode={panelMode}
              periodType={periodType}
              reservedEmergencyAmount={reservedEmergencyAmount}
              selectedBudget={selectedBudget}
              setAmount={setAmount}
              setCategoryDrafts={setCategoryDrafts}
              setCurrency={setCurrency}
              setEndDate={setEndDate}
              setName={setName}
              setPanelMode={setPanelMode}
              setPeriodType={setPeriodType}
              setReservedEmergencyAmount={setReservedEmergencyAmount}
              setStartDate={setStartDate}
              startDate={startDate}
              submitting={submitting}
              updateCategoryDraft={updateCategoryDraft}
              onCreateBudget={handleCreateBudget}
              onDeactivateBudget={handleDeactivateBudget}
              onRemoveCategoryDraft={removeCategoryDraft}
            />
          ) : null}
        </div>
      </section>
    </div>
  );
}

function WorkspacePanel({
  amount,
  categories,
  categoryDrafts,
  categoryDraftTotal,
  currency,
  deactivating,
  endDate,
  name,
  panelMode,
  periodType,
  reservedEmergencyAmount,
  selectedBudget,
  setAmount,
  setCategoryDrafts,
  setCurrency,
  setEndDate,
  setName,
  setPanelMode,
  setPeriodType,
  setReservedEmergencyAmount,
  setStartDate,
  startDate,
  submitting,
  updateCategoryDraft,
  onCreateBudget,
  onDeactivateBudget,
  onRemoveCategoryDraft,
}: WorkspacePanelProps) {
  const { formatDate } = useSettings();
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#f7fbf5]">
            {getPanelTitle(panelMode)}
          </h2>
          <p className="text-sm text-[#9eb1a5]">
            {getPanelDescription(panelMode)}
          </p>
        </div>
        <Button
          className="bg-[#d6ff63] text-[#101512]"
          onClick={() => setPanelMode("new-budget")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          New budget
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <ModeButton
          icon={Gauge}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={Plus}
          isActive={panelMode === "new-budget"}
          label="New budget"
          onClick={() => setPanelMode("new-budget")}
        />
      </div>

      {panelMode === "overview" && selectedBudget ? (
        <div className="grid gap-5">
          <div className="grid gap-3 md:grid-cols-3">
            <MiniMetric
              label="Forecast"
              value={formatMoney(
                selectedBudget.forecast_amount,
                selectedBudget.currency,
              )}
            />
            <MiniMetric
              label="Refunded"
              value={formatMoney(
                selectedBudget.refunded_amount,
                selectedBudget.currency,
              )}
            />
            <MiniMetric
              label="Emergency"
              value={formatMoney(
                selectedBudget.reserved_emergency_amount,
                selectedBudget.currency,
              )}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[0.7fr_1.3fr]">
            <div className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#101512] p-4">
              <DetailRow label="Period">{selectedBudget.period_type}</DetailRow>
              <DetailRow label="Start">
                {formatDate(selectedBudget.start_date)}
              </DetailRow>
              <DetailRow label="End">
                {formatDate(selectedBudget.end_date)}
              </DetailRow>
              <DetailRow label="Alerts">
                {selectedBudget.alerts.length || "None"}
              </DetailRow>
              <Button
                className="bg-[#3a2a26] text-[#ffb19d]"
                disabled={deactivating || !selectedBudget.is_active}
                onClick={onDeactivateBudget}
                type="button"
              >
                {deactivating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <X className="h-4 w-4" />
                )}
                Deactivate
              </Button>
            </div>
            <CategoryUsageList
              categories={selectedBudget.categories}
              currency={selectedBudget.currency}
            />
          </div>

          {selectedBudget.alerts.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedBudget.alerts.map((alert) => (
                <Badge
                  className={cn(
                    "bg-[#253229] text-[#d6ff63]",
                    alert.status !== "OK" && "bg-[#3a2a26] text-[#ffb19d]",
                  )}
                  key={alert.id}
                >
                  {alert.threshold_percent}% {alert.status}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {panelMode === "overview" && !selectedBudget ? (
        <EmptyState>
          <PiggyBank className="mx-auto h-7 w-7 text-[#d6ff63]" />
          <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
            Select an active budget or create a new one.
          </p>
        </EmptyState>
      ) : null}

      {panelMode === "new-budget" ? (
        <form className="grid gap-5" onSubmit={onCreateBudget}>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Name
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </DarkLabel>
            <DarkSelect
              label="Period"
              onChange={(value) => setPeriodType(value as BudgetPeriodType)}
              value={periodType}
            >
              <option value="MONTHLY">MONTHLY</option>
              <option value="WEEKLY">WEEKLY</option>
            </DarkSelect>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Currency
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                maxLength={3}
                onChange={(event) =>
                  setCurrency(event.target.value.toUpperCase())
                }
                value={currency}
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
            <DarkLabel>
              Emergency reserve
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) =>
                  setReservedEmergencyAmount(event.target.value)
                }
                value={reservedEmergencyAmount}
              />
            </DarkLabel>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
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
              End
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setEndDate(event.target.value)}
                type="date"
                value={endDate}
              />
            </DarkLabel>
          </div>

          <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#f7fbf5]">
                  Category limits
                </h3>
                <p className="text-sm text-[#9eb1a5]">
                  Planned categories {formatMoney(String(categoryDraftTotal))}
                </p>
              </div>
              <Button
                className="bg-[#253229] text-[#d6ff63]"
                onClick={() =>
                  setCategoryDrafts((current) => [
                    ...current,
                    { categoryId: categories[0]?.id ?? "", amount: "0.00" },
                  ])
                }
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add category
              </Button>
            </div>
            <div className="grid gap-3">
              {categoryDrafts.map((item, index) => (
                <div
                  className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-3 md:grid-cols-[1fr_0.5fr_auto]"
                  key={`${item.categoryId}-${index}`}
                >
                  <DarkSelect
                    label="Category"
                    onChange={(value) =>
                      updateCategoryDraft(index, { categoryId: value })
                    }
                    value={item.categoryId}
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </DarkSelect>
                  <DarkLabel>
                    Amount
                    <Input
                      className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                      inputMode="decimal"
                      onChange={(event) =>
                        updateCategoryDraft(index, {
                          amount: event.target.value,
                        })
                      }
                      value={item.amount}
                    />
                  </DarkLabel>
                  <IconButton
                    label="Remove category"
                    onClick={() => onRemoveCategoryDraft(index)}
                  >
                    <X className="h-4 w-4" />
                  </IconButton>
                </div>
              ))}
            </div>
          </div>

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
            Create budget
          </Button>
        </form>
      ) : null}
    </div>
  );
}

type WorkspacePanelProps = {
  amount: string;
  categories: Category[];
  categoryDrafts: CategoryDraft[];
  categoryDraftTotal: number;
  currency: string;
  deactivating: boolean;
  endDate: string;
  name: string;
  panelMode: PanelMode;
  periodType: BudgetPeriodType;
  reservedEmergencyAmount: string;
  selectedBudget: Budget | null;
  startDate: string;
  submitting: boolean;
  setAmount: (value: string) => void;
  setCategoryDrafts: (value: React.SetStateAction<CategoryDraft[]>) => void;
  setCurrency: (value: string) => void;
  setEndDate: (value: string) => void;
  setName: (value: string) => void;
  setPanelMode: (value: PanelMode) => void;
  setPeriodType: (value: BudgetPeriodType) => void;
  setReservedEmergencyAmount: (value: string) => void;
  setStartDate: (value: string) => void;
  updateCategoryDraft: (index: number, patch: Partial<CategoryDraft>) => void;
  onCreateBudget: (event: FormEvent<HTMLFormElement>) => void;
  onDeactivateBudget: () => void;
  onRemoveCategoryDraft: (index: number) => void;
};

function BudgetRow({
  budget,
  isSelected,
  onClick,
}: {
  budget: Budget;
  isSelected: boolean;
  onClick: () => void;
}) {
  const { formatDate } = useSettings();
  return (
    <button
      className={cn(
        "grid w-full gap-4 rounded-lg border border-[#304039] bg-[#17211c] p-4 text-left transition hover:border-[#d6ff63]/60",
        isSelected && "border-[#d6ff63] bg-[#1d2a22]",
      )}
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-[#f7fbf5]">
            {budget.name}
          </p>
          <p className="mt-1 truncate text-sm text-[#9eb1a5]">
            {formatDate(budget.start_date)} to {formatDate(budget.end_date)}
          </p>
        </div>
        <span
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-bold",
            budget.is_active
              ? "bg-[#253229] text-[#d6ff63]"
              : "bg-[#3a2a26] text-[#ffb19d]",
          )}
        >
          {budget.is_active ? "ACTIVE" : "INACTIVE"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MiniMetric
          label="Used"
          value={formatMoney(budget.net_usage_amount, budget.currency)}
        />
        <MiniMetric label="Usage" value={`${budget.usage_percent}%`} />
      </div>
    </button>
  );
}

function CategoryUsageList({
  categories,
  currency,
}: {
  categories: BudgetCategory[];
  currency: string;
}) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512] p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#f7fbf5]">Category usage</h3>
          <p className="text-sm text-[#9eb1a5]">
            Planned, spent, and remaining per category.
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">
          {categories.length}
        </Badge>
      </div>
      {categories.length === 0 ? (
        <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center text-sm font-semibold text-[#9eb1a5]">
          No category limits.
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3">
          {categories.map((category) => (
            <div
              className="grid min-w-0 grid-cols-1 gap-2 border-t border-[#304039] py-3 first:border-t-0 first:pt-0 last:pb-0"
              key={category.id}
            >
              <div className="flex min-w-0 items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#f7fbf5]">
                    {category.category?.name ?? "Category"}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#9eb1a5]">
                    {formatMoney(category.spent_amount, currency)} of{" "}
                    {formatMoney(category.amount, currency)}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm font-bold text-[#f7fbf5]">
                  {formatMoney(category.remaining_amount, currency)}
                </p>
              </div>
              <UsageBar value={Number(category.usage_percent)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
      <Icon className="h-4 w-4 text-[#d6ff63]" />
      <p className="mt-4 text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-xl font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512] p-3">
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function CardFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-base font-bold text-[#f7fbf5]">
        {value}
      </p>
    </div>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-[#304039] pt-3">
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function UsageBar({ value }: { value: number }) {
  const normalized = Math.max(0, Math.min(value, 100));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase text-[#9eb1a5]">
        <span>Usage</span>
        <span>{normalized.toFixed(1)}%</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-[#253229]">
        <div
          className={cn(
            "h-full rounded-full",
            normalized >= 100 ? "bg-[#ff7a59]" : "bg-[#d6ff63]",
          )}
          style={{ width: `${normalized}%` }}
        />
      </div>
    </div>
  );
}

function ModeButton({
  icon: Icon,
  isActive,
  label,
  onClick,
}: {
  icon: LucideIcon;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg border border-[#304039] bg-[#101512] px-2 text-xs font-bold text-[#9eb1a5] transition hover:border-[#d6ff63]/70",
        isActive && "border-[#d6ff63] bg-[#253229] text-[#d6ff63]",
      )}
      onClick={onClick}
      type="button"
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#304039] bg-[#17211c] text-[#d6ff63] transition hover:border-[#d6ff63]"
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#e8f1e8]">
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
        className="h-10 rounded-lg border border-[#304039] bg-[#101512] px-3 text-sm font-semibold text-[#f7fbf5] outline-none transition focus:border-[#d6ff63] focus:ring-2 focus:ring-[#d6ff63]/20"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </DarkLabel>
  );
}

function Notice({
  children,
  onDismiss,
  tone,
}: {
  children: ReactNode;
  onDismiss: () => void;
  tone: "error" | "success";
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-semibold",
        tone === "error"
          ? "border-[#ff7a59]/50 bg-[#3a2a26] text-[#ffb19d]"
          : "border-[#d6ff63]/40 bg-[#253229] text-[#d6ff63]",
      )}
    >
      <span>{children}</span>
      <button
        aria-label="Dismiss"
        className="rounded-lg p-1 transition hover:bg-[#101512]/50"
        onClick={onDismiss}
        type="button"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function DetailRow({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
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

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-72 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center">
      <div>{children}</div>
    </div>
  );
}

function getPanelTitle(panelMode: PanelMode) {
  if (panelMode === "new-budget") return "New budget";
  return "Budget overview";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "new-budget") {
    return "Create a spending plan with optional category limits.";
  }
  return "Usage, category limits, alerts, and budget controls.";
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
