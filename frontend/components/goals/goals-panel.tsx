"use client";

import {
  CalendarClock,
  CheckCircle2,
  Gauge,
  Loader2,
  PiggyBank,
  Plus,
  Search,
  ShieldCheck,
  Target,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/components/providers/settings-provider";
import { listAccounts, type Account } from "@/lib/api/accounts";
import { getSafeToSpend, type SafeToSpend } from "@/lib/api/budgets";
import {
  addGoalContribution,
  createGoal,
  createPlannedExpense,
  getEmergencyFund,
  listGoals,
  listPlannedExpenses,
  type EmergencyFund,
  type Goal,
  type GoalStatus,
  type GoalType,
  type PlannedExpense,
} from "@/lib/api/goals";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);
const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);
type PanelMode =
  | "overview"
  | "new-goal"
  | "contribution"
  | "emergency"
  | "planned";
type GoalFilter = "ALL" | GoalStatus;

export function GoalsPanel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [plannedExpenses, setPlannedExpenses] = useState<PlannedExpense[]>([]);
  const [emergencyFund, setEmergencyFund] = useState<EmergencyFund | null>(
    null,
  );
  const [safeToSpend, setSafeToSpend] = useState<SafeToSpend | null>(null);
  const [selectedGoalId, setSelectedGoalId] = useState("");
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [filter, setFilter] = useState<GoalFilter>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const [currency, setCurrency] = useState("INR");
  const [goalName, setGoalName] = useState("Emergency fund");
  const [goalType, setGoalType] = useState<GoalType>("EMERGENCY_FUND");
  const [targetAmount, setTargetAmount] = useState("3000.00");
  const [currentAmount, setCurrentAmount] = useState("0.00");
  const [targetDate, setTargetDate] = useState(nextMonth);
  const [monthlyContribution, setMonthlyContribution] = useState("250.00");
  const [linkedAccountId, setLinkedAccountId] = useState("");
  const [contributionAmount, setContributionAmount] = useState("100.00");

  const [monthlyEssentialExpense, setMonthlyEssentialExpense] =
    useState("1000.00");
  const [expenseName, setExpenseName] = useState("Insurance renewal");
  const [expectedAmount, setExpectedAmount] = useState("500.00");
  const [savedAmount, setSavedAmount] = useState("0.00");
  const [expectedDate, setExpectedDate] = useState(nextMonth);
  const [monthlyAllocation, setMonthlyAllocation] = useState("100.00");
  const [reservePlannedExpense, setReservePlannedExpense] = useState(true);

  const selectedGoal =
    goals.find((goal) => goal.id === selectedGoalId) ?? goals[0] ?? null;
  const activeGoals = goals.filter((goal) => goal.status === "ACTIVE");
  const averageProgress = activeGoals.length
    ? activeGoals.reduce(
        (sum, goal) => sum + Number(goal.progress.progress_percent),
        0,
      ) / activeGoals.length
    : 0;
  const plannedReserve = safeToSpend?.planned_expense_reserve_amount ?? "0.00";
  const filteredGoals = useMemo(
    () =>
      goals.filter((goal) => {
        const matchesSearch = `${goal.name} ${goal.goal_type}`
          .toLowerCase()
          .includes(search.toLowerCase());
        const matchesFilter = filter === "ALL" || goal.status === filter;
        return matchesSearch && matchesFilter;
      }),
    [filter, goals, search],
  );

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage goals.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [
      accountResponse,
      goalsResponse,
      expensesResponse,
      emergencyResponse,
      safeResponse,
    ] = await Promise.all([
      listAccounts(accessToken, false).catch(() => null),
      listGoals(accessToken).catch(() => null),
      listPlannedExpenses(accessToken).catch(() => null),
      getEmergencyFund(accessToken, monthlyEssentialExpense).catch(() => null),
      getSafeToSpend(accessToken).catch(() => null),
    ]);
    const loadedAccounts = accountResponse?.data?.accounts ?? [];
    const loadedGoals = goalsResponse?.data ?? [];
    setAccounts(loadedAccounts);
    setGoals(loadedGoals);
    setPlannedExpenses(expensesResponse?.data ?? []);
    setEmergencyFund(emergencyResponse?.data ?? null);
    setSafeToSpend(safeResponse?.data ?? null);
    setLinkedAccountId((current) => current || loadedAccounts[0]?.id || "");
    setSelectedGoalId((current) => current || loadedGoals[0]?.id || "");
    setLoading(false);
  }

  async function handleCreateGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !goalName.trim()) return;
    await runMutation("Goal created.", async () => {
      await createGoal(accessToken, {
        name: goalName.trim(),
        goal_type: goalType,
        target_amount: targetAmount,
        current_amount: currentAmount,
        currency,
        target_date: targetDate,
        monthly_contribution: monthlyContribution,
        priority: 3,
        include_linked_balances: true,
        linked_account_ids: linkedAccountId ? [linkedAccountId] : [],
      });
    });
    setPanelMode("overview");
  }

  async function handleContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    const goalId = selectedGoalId || selectedGoal?.id;
    if (!accessToken || !goalId) {
      setError("Select a goal.");
      return;
    }
    await runMutation("Contribution added.", async () => {
      await addGoalContribution(accessToken, goalId, {
        amount: contributionAmount,
        currency: selectedGoal?.currency ?? currency,
        contribution_date: today,
        account_id: linkedAccountId || null,
      });
    });
  }

  async function handlePlannedExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !expenseName.trim()) return;
    await runMutation("Planned expense created.", async () => {
      await createPlannedExpense(accessToken, {
        name: expenseName.trim(),
        expected_amount: expectedAmount,
        saved_amount: savedAmount,
        currency,
        expected_date: expectedDate,
        priority: 3,
        linked_account_id: linkedAccountId || null,
        monthly_allocation: monthlyAllocation,
        include_in_safe_to_spend: reservePlannedExpense,
      });
    });
  }

  async function handleEmergencyRefresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runMutation("Emergency fund refreshed.", async () => undefined);
  }

  async function runMutation(
    successMessage: string,
    action: () => Promise<void>,
  ) {
    setSubmitting(true);
    setError("");
    setStatus("");
    try {
      await action();
      setStatus(successMessage);
      await loadWorkspace();
    } catch {
      setError("Unable to complete goals action.");
    } finally {
      setSubmitting(false);
    }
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
          <p className="text-xs font-bold uppercase text-[#d6ff63]">Goals</p>
          <h1 className="mt-2 text-2xl font-bold">Goal planning workspace</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Track financial targets, emergency coverage, planned reserves, and
            contributions from one focused view.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            onClick={() => setPanelMode("new-goal")}
            type="button"
          >
            <Plus className="h-4 w-4" />
            New goal
          </Button>
          <Button
            className="border border-[#304039] bg-[#17211c] text-[#f7fbf5]"
            onClick={() => setPanelMode("planned")}
            type="button"
          >
            <CalendarClock className="h-4 w-4" />
            Planned expense
          </Button>
        </div>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <Metric icon={Target} label="Active goals" value={activeGoals.length} />
        <Metric
          icon={Gauge}
          label="Avg progress"
          value={`${averageProgress.toFixed(0)}%`}
        />
        <Metric
          icon={ShieldCheck}
          label="Emergency months"
          value={Number(emergencyFund?.months_covered ?? 0).toFixed(1)}
        />
        <Metric
          icon={PiggyBank}
          label="Planned reserve"
          value={formatMoney(plannedReserve, safeToSpend?.currency)}
        />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.76fr_1.24fr]">
        <section className="grid content-start gap-4">
          <div className="flex min-h-11 items-center gap-2 rounded-lg border border-[#304039] bg-[#17211c] px-3">
            <Search className="h-4 w-4 text-[#9eb1a5]" />
            <input
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[#f7fbf5] outline-none placeholder:text-[#66766c]"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search goals"
              value={search}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              ["ALL", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"] as const
            ).map((item) => (
              <FilterButton
                isActive={filter === item}
                key={item}
                label={item}
                onClick={() => setFilter(item)}
              />
            ))}
          </div>

          <div className="grid gap-2">
            {filteredGoals.length ? (
              filteredGoals.map((goal) => (
                <GoalRow
                  goal={goal}
                  isSelected={goal.id === selectedGoal?.id}
                  key={goal.id}
                  onClick={() => {
                    setSelectedGoalId(goal.id);
                    setPanelMode("overview");
                  }}
                />
              ))
            ) : (
              <EmptyState>
                <Target className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 font-semibold">No matching goals.</p>
              </EmptyState>
            )}
          </div>

          <section className="grid gap-2 border-t border-[#304039] pt-4">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <h2 className="text-sm font-bold">Planned expenses</h2>
              <Badge className="bg-[#253229] text-[#d6ff63]">
                {plannedExpenses.length}
              </Badge>
            </div>
            {plannedExpenses.length ? (
              plannedExpenses.map((expense) => (
                <PlannedExpenseRow expense={expense} key={expense.id} />
              ))
            ) : (
              <p className="rounded-lg border border-dashed border-[#304039] px-4 py-5 text-center text-sm text-[#9eb1a5]">
                No planned expenses yet.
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

          {selectedGoal && panelMode === "overview" ? (
            <GoalHero goal={selectedGoal} />
          ) : null}

          <WorkspacePanel
            accounts={accounts}
            contributionAmount={contributionAmount}
            currency={currency}
            currentAmount={currentAmount}
            emergencyFund={emergencyFund}
            expectedAmount={expectedAmount}
            expectedDate={expectedDate}
            expenseName={expenseName}
            goalName={goalName}
            goals={goals}
            goalType={goalType}
            linkedAccountId={linkedAccountId}
            monthlyAllocation={monthlyAllocation}
            monthlyContribution={monthlyContribution}
            monthlyEssentialExpense={monthlyEssentialExpense}
            panelMode={panelMode}
            reservePlannedExpense={reservePlannedExpense}
            savedAmount={savedAmount}
            selectedGoal={selectedGoal}
            selectedGoalId={selectedGoalId}
            setContributionAmount={setContributionAmount}
            setCurrency={setCurrency}
            setCurrentAmount={setCurrentAmount}
            setExpectedAmount={setExpectedAmount}
            setExpectedDate={setExpectedDate}
            setExpenseName={setExpenseName}
            setGoalName={setGoalName}
            setGoalType={setGoalType}
            setLinkedAccountId={setLinkedAccountId}
            setMonthlyAllocation={setMonthlyAllocation}
            setMonthlyContribution={setMonthlyContribution}
            setMonthlyEssentialExpense={setMonthlyEssentialExpense}
            setPanelMode={setPanelMode}
            setReservePlannedExpense={setReservePlannedExpense}
            setSavedAmount={setSavedAmount}
            setSelectedGoalId={setSelectedGoalId}
            setTargetAmount={setTargetAmount}
            setTargetDate={setTargetDate}
            submitting={submitting}
            targetAmount={targetAmount}
            targetDate={targetDate}
            onContribution={handleContribution}
            onCreateGoal={handleCreateGoal}
            onEmergencyRefresh={handleEmergencyRefresh}
            onPlannedExpense={handlePlannedExpense}
          />
        </section>
      </div>
    </div>
  );
}

function WorkspacePanel({
  accounts,
  contributionAmount,
  currency,
  currentAmount,
  emergencyFund,
  expectedAmount,
  expectedDate,
  expenseName,
  goalName,
  goals,
  goalType,
  linkedAccountId,
  monthlyAllocation,
  monthlyContribution,
  monthlyEssentialExpense,
  panelMode,
  reservePlannedExpense,
  savedAmount,
  selectedGoal,
  selectedGoalId,
  setContributionAmount,
  setCurrency,
  setCurrentAmount,
  setExpectedAmount,
  setExpectedDate,
  setExpenseName,
  setGoalName,
  setGoalType,
  setLinkedAccountId,
  setMonthlyAllocation,
  setMonthlyContribution,
  setMonthlyEssentialExpense,
  setPanelMode,
  setReservePlannedExpense,
  setSavedAmount,
  setSelectedGoalId,
  setTargetAmount,
  setTargetDate,
  submitting,
  targetAmount,
  targetDate,
  onContribution,
  onCreateGoal,
  onEmergencyRefresh,
  onPlannedExpense,
}: WorkspacePanelProps) {
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{getPanelTitle(panelMode)}</h2>
          <p className="text-sm text-[#9eb1a5]">
            {getPanelDescription(panelMode)}
          </p>
        </div>
        <Button
          className="bg-[#d6ff63] text-[#101512]"
          onClick={() => setPanelMode("new-goal")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          New goal
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
        <ModeButton
          icon={Gauge}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={Target}
          isActive={panelMode === "new-goal"}
          label="Goal"
          onClick={() => setPanelMode("new-goal")}
        />
        <ModeButton
          icon={CheckCircle2}
          isActive={panelMode === "contribution"}
          label="Add"
          onClick={() => setPanelMode("contribution")}
        />
        <ModeButton
          icon={ShieldCheck}
          isActive={panelMode === "emergency"}
          label="Emergency"
          onClick={() => setPanelMode("emergency")}
        />
        <ModeButton
          icon={CalendarClock}
          isActive={panelMode === "planned"}
          label="Planned"
          onClick={() => setPanelMode("planned")}
        />
      </div>

      {panelMode === "overview" && selectedGoal ? (
        <GoalDetails goal={selectedGoal} />
      ) : null}

      {panelMode === "overview" && !selectedGoal ? (
        <EmptyState>
          <Target className="mx-auto h-7 w-7 text-[#d6ff63]" />
          <p className="mt-3 font-semibold">Create a goal to start planning.</p>
        </EmptyState>
      ) : null}

      {panelMode === "new-goal" ? (
        <form className="grid gap-5" onSubmit={onCreateGoal}>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Name
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setGoalName(event.target.value)}
                value={goalName}
              />
            </DarkLabel>
            <DarkSelect
              label="Type"
              onChange={(value) => setGoalType(value as GoalType)}
              value={goalType}
            >
              <option value="EMERGENCY_FUND">EMERGENCY FUND</option>
              <option value="TRAVEL">TRAVEL</option>
              <option value="CAR">CAR</option>
              <option value="HOUSE">HOUSE</option>
              <option value="MARRIAGE">MARRIAGE</option>
              <option value="BUSINESS">BUSINESS</option>
              <option value="LAPTOP">LAPTOP</option>
              <option value="EDUCATION">EDUCATION</option>
              <option value="RETIREMENT">RETIREMENT</option>
              <option value="CUSTOM">CUSTOM</option>
            </DarkSelect>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Target
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setTargetAmount(event.target.value)}
                value={targetAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Current
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setCurrentAmount(event.target.value)}
                value={currentAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Monthly
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setMonthlyContribution(event.target.value)}
                value={monthlyContribution}
              />
            </DarkLabel>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Target date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setTargetDate(event.target.value)}
                type="date"
                value={targetDate}
              />
            </DarkLabel>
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
            <DarkSelect
              label="Linked account"
              onChange={setLinkedAccountId}
              value={linkedAccountId}
            >
              <option value="">None</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </DarkSelect>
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
            Create goal
          </Button>
        </form>
      ) : null}

      {panelMode === "contribution" ? (
        <form className="grid gap-5" onSubmit={onContribution}>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkSelect
              label="Goal"
              onChange={setSelectedGoalId}
              value={selectedGoalId || selectedGoal?.id || ""}
            >
              <option value="">Select goal</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.name}
                </option>
              ))}
            </DarkSelect>
            <DarkLabel>
              Amount
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setContributionAmount(event.target.value)}
                value={contributionAmount}
              />
            </DarkLabel>
            <DarkSelect
              label="Account"
              onChange={setLinkedAccountId}
              value={linkedAccountId}
            >
              <option value="">None</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </DarkSelect>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <CheckCircle2 className="h-4 w-4" />
            Add contribution
          </Button>
        </form>
      ) : null}

      {panelMode === "emergency" ? (
        <form className="grid gap-5" onSubmit={onEmergencyRefresh}>
          <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
            <DarkLabel>
              Monthly essentials
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) =>
                  setMonthlyEssentialExpense(event.target.value)
                }
                value={monthlyEssentialExpense}
              />
            </DarkLabel>
            <div className="grid gap-2 rounded-lg border border-[#304039] bg-[#101512] p-4">
              <Detail label="Current">
                {formatMoney(
                  emergencyFund?.current_amount ?? "0.00",
                  emergencyFund?.currency,
                )}
              </Detail>
              <Detail label="Target">
                {formatMoney(
                  emergencyFund?.target_amount ?? "0.00",
                  emergencyFund?.currency,
                )}
              </Detail>
              <Detail label="Months covered">
                {Number(emergencyFund?.months_covered ?? 0).toFixed(1)}
              </Detail>
            </div>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <ShieldCheck className="h-4 w-4" />
            Refresh coverage
          </Button>
        </form>
      ) : null}

      {panelMode === "planned" ? (
        <form className="grid gap-5" onSubmit={onPlannedExpense}>
          <DarkLabel>
            Name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setExpenseName(event.target.value)}
              value={expenseName}
            />
          </DarkLabel>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Expected
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setExpectedAmount(event.target.value)}
                value={expectedAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Saved
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setSavedAmount(event.target.value)}
                value={savedAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Monthly
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setMonthlyAllocation(event.target.value)}
                value={monthlyAllocation}
              />
            </DarkLabel>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Expected date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setExpectedDate(event.target.value)}
                type="date"
                value={expectedDate}
              />
            </DarkLabel>
            <DarkSelect
              label="Linked account"
              onChange={setLinkedAccountId}
              value={linkedAccountId}
            >
              <option value="">None</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </DarkSelect>
            <label className="grid content-end gap-2 text-sm font-semibold text-[#9eb1a5]">
              <span>Safe-to-spend</span>
              <span className="flex h-10 items-center gap-2 rounded-lg border border-[#304039] bg-[#101512] px-3 text-[#f7fbf5]">
                <input
                  checked={reservePlannedExpense}
                  onChange={(event) =>
                    setReservePlannedExpense(event.target.checked)
                  }
                  type="checkbox"
                />
                Reserve amount
              </span>
            </label>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <CalendarClock className="h-4 w-4" />
            Create planned expense
          </Button>
        </form>
      ) : null}
    </div>
  );
}

type WorkspacePanelProps = {
  accounts: Account[];
  contributionAmount: string;
  currency: string;
  currentAmount: string;
  emergencyFund: EmergencyFund | null;
  expectedAmount: string;
  expectedDate: string;
  expenseName: string;
  goalName: string;
  goals: Goal[];
  goalType: GoalType;
  linkedAccountId: string;
  monthlyAllocation: string;
  monthlyContribution: string;
  monthlyEssentialExpense: string;
  panelMode: PanelMode;
  reservePlannedExpense: boolean;
  savedAmount: string;
  selectedGoal: Goal | null;
  selectedGoalId: string;
  submitting: boolean;
  targetAmount: string;
  targetDate: string;
  setContributionAmount: (value: string) => void;
  setCurrency: (value: string) => void;
  setCurrentAmount: (value: string) => void;
  setExpectedAmount: (value: string) => void;
  setExpectedDate: (value: string) => void;
  setExpenseName: (value: string) => void;
  setGoalName: (value: string) => void;
  setGoalType: (value: GoalType) => void;
  setLinkedAccountId: (value: string) => void;
  setMonthlyAllocation: (value: string) => void;
  setMonthlyContribution: (value: string) => void;
  setMonthlyEssentialExpense: (value: string) => void;
  setPanelMode: (value: PanelMode) => void;
  setReservePlannedExpense: (value: boolean) => void;
  setSavedAmount: (value: string) => void;
  setSelectedGoalId: (value: string) => void;
  setTargetAmount: (value: string) => void;
  setTargetDate: (value: string) => void;
  onContribution: (event: FormEvent<HTMLFormElement>) => void;
  onCreateGoal: (event: FormEvent<HTMLFormElement>) => void;
  onEmergencyRefresh: (event: FormEvent<HTMLFormElement>) => void;
  onPlannedExpense: (event: FormEvent<HTMLFormElement>) => void;
};

function GoalHero({ goal }: { goal: Goal }) {
  const { formatDate } = useSettings();
  return (
    <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
      <div className="relative min-h-56 p-5">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
        <div className="relative grid min-h-48 content-between gap-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-[#d6ff63]">
                {goal.goal_type}
              </p>
              <h2 className="mt-2 text-2xl font-bold">{goal.name}</h2>
              <p className="mt-1 text-sm text-[#9eb1a5]">
                Target {formatDate(goal.target_date)} / priority {goal.priority}
              </p>
            </div>
            <Badge
              className={cn(
                "bg-[#253229] text-[#d6ff63]",
                goal.status !== "ACTIVE" && "bg-[#3a2a26] text-[#ffb19d]",
              )}
            >
              {goal.status}
            </Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Fact
              label="Saved"
              value={formatMoney(goal.progress.current_amount, goal.currency)}
            />
            <Fact
              label="Remaining"
              value={formatMoney(goal.progress.remaining_amount, goal.currency)}
            />
            <Fact
              label="Required/month"
              value={formatMoney(
                goal.progress.required_monthly_contribution,
                goal.currency,
              )}
            />
          </div>
          <ProgressBar value={Number(goal.progress.progress_percent)} />
        </div>
      </div>
    </div>
  );
}

function GoalDetails({ goal }: { goal: Goal }) {
  const { formatDate } = useSettings();
  return (
    <div className="grid gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
          <Detail label="Target">
            {formatMoney(goal.target_amount, goal.currency)}
          </Detail>
          <Detail label="Manual saved">
            {formatMoney(goal.progress.manual_current_amount, goal.currency)}
          </Detail>
          <Detail label="Contributions">
            {formatMoney(goal.progress.contribution_amount, goal.currency)}
          </Detail>
          <Detail label="Linked balance">
            {formatMoney(goal.progress.linked_balance_amount, goal.currency)}
          </Detail>
        </div>
        <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
          <Detail label="Monthly plan">
            {formatMoney(goal.monthly_contribution, goal.currency)}
          </Detail>
          <Detail label="Months left">{goal.progress.months_remaining}</Detail>
          <Detail label="Estimated done">
            {goal.progress.estimated_completion_date
              ? formatDate(goal.progress.estimated_completion_date)
              : "Not estimated"}
          </Detail>
          <Detail label="Linked accounts">{goal.linked_accounts.length}</Detail>
        </div>
      </div>
      {goal.contributions.length ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-bold">Recent contributions</h3>
          {goal.contributions.slice(0, 4).map((item) => (
            <div
              className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#304039] bg-[#101512] px-4 py-3 text-sm"
              key={item.id}
            >
              <span className="text-[#9eb1a5]">
                {formatDate(item.contribution_date)}
              </span>
              <span className="font-bold">
                {formatMoney(item.amount, item.currency)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function GoalRow({
  goal,
  isSelected,
  onClick,
}: {
  goal: Goal;
  isSelected: boolean;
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
          <p className="truncate text-sm font-bold">{goal.name}</p>
          <p className="mt-1 truncate text-xs text-[#9eb1a5]">
            {formatDate(goal.target_date)} / {goal.goal_type}
          </p>
        </div>
        <Badge className="bg-[#101512] text-[#d6ff63]">{goal.status}</Badge>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="font-bold">
          {formatMoney(goal.progress.current_amount, goal.currency)}
        </span>
        <span className="text-[#9eb1a5]">
          {Number(goal.progress.progress_percent).toFixed(0)}%
        </span>
      </div>
      <ProgressBar value={Number(goal.progress.progress_percent)} />
    </button>
  );
}

function PlannedExpenseRow({ expense }: { expense: PlannedExpense }) {
  const { formatDate } = useSettings();
  const percent = Math.min(
    (Number(expense.saved_amount) / Number(expense.expected_amount)) * 100,
    100,
  );
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{expense.name}</p>
          <p className="mt-1 text-xs text-[#9eb1a5]">
            {formatDate(expense.expected_date)} / {expense.status}
          </p>
        </div>
        <span className="text-sm font-bold">
          {formatMoney(expense.remaining_amount, expense.currency)}
        </span>
      </div>
      <ProgressBar value={Number.isFinite(percent) ? percent : 0} />
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Target;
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

function ProgressBar({ value }: { value: number }) {
  const percent = Math.max(0, Math.min(value, 100));
  return (
    <div className="h-2 overflow-hidden rounded-full bg-[#304039]">
      <div
        className="h-full rounded-full bg-[#d6ff63]"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function ModeButton({
  icon: Icon,
  isActive,
  label,
  onClick,
}: {
  icon: typeof Target;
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
  if (panelMode === "new-goal") return "New financial goal";
  if (panelMode === "contribution") return "Add contribution";
  if (panelMode === "emergency") return "Emergency fund";
  if (panelMode === "planned") return "Planned expense";
  return "Goal details";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "new-goal") {
    return "Create a target with monthly plan and optional linked account.";
  }
  if (panelMode === "contribution") {
    return "Record money added against the selected goal.";
  }
  if (panelMode === "emergency") {
    return "Refresh coverage based on monthly essential expenses.";
  }
  if (panelMode === "planned") {
    return "Reserve for upcoming expenses inside safe-to-spend.";
  }
  return "Review progress, remaining amount, and contribution history.";
}

function formatMoney(amount: string, currency = "INR") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${currency} ${amount}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}
