"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  CreditCard,
  Download,
  FileText,
  Landmark,
  LineChart,
  Loader2,
  PiggyBank,
  RefreshCw,
  Scale,
  Wallet,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/components/providers/settings-provider";
import {
  downloadReportCsv,
  getAccountSpendingReport,
  getBudgetPerformanceReport,
  getCardSpendingReport,
  getCashFlowReport,
  getCategorySpendingReport,
  getIncomeExpenseReport,
  getNetWorthReport,
  getReceivablesReport,
  type BudgetPerformanceReport,
  type CashFlowReport,
  type IncomeExpenseReport,
  type NetWorthReport,
  type ReceivableReport,
  type ReportFilters,
  type SpendingReport,
} from "@/lib/api/reports";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);
const monthStart = today.slice(0, 8) + "01";

type ReportKey =
  | "income"
  | "cash-flow"
  | "category"
  | "account"
  | "card"
  | "budget"
  | "receivables"
  | "net-worth";

const reportOptions: Array<{
  key: ReportKey;
  label: string;
  description: string;
  exportPath?: string;
  filename?: string;
  icon: typeof FileText;
}> = [
  {
    key: "income",
    label: "Income vs Expense",
    description: "Period income, spending, refunds, and savings trend.",
    exportPath: "/reports/income-expense",
    filename: "income-expense.csv",
    icon: BarChart3,
  },
  {
    key: "category",
    label: "Category Spending",
    description: "Expense split by category for the selected period.",
    exportPath: "/reports/category-spending",
    filename: "category-spending.csv",
    icon: PiggyBank,
  },
  {
    key: "account",
    label: "Account Spending",
    description: "Where cash left from each account.",
    exportPath: "/reports/account-spending",
    filename: "account-spending.csv",
    icon: Landmark,
  },
  {
    key: "cash-flow",
    label: "Cash Flow",
    description: "Opening balance, net flow, and ending cash.",
    exportPath: "/reports/cash-flow",
    filename: "cash-flow.csv",
    icon: Wallet,
  },
  {
    key: "card",
    label: "Card Spending",
    description: "Credit card spending and refunds.",
    exportPath: "/reports/card-spending",
    filename: "card-spending.csv",
    icon: CreditCard,
  },
  {
    key: "budget",
    label: "Budget Performance",
    description: "Budget usage and remaining amount.",
    exportPath: "/reports/budget-performance",
    filename: "budget-performance.csv",
    icon: Scale,
  },
  {
    key: "receivables",
    label: "Receivables",
    description: "Open receivables, repayments, and outstanding balances.",
    exportPath: "/reports/receivables",
    filename: "receivables.csv",
    icon: Banknote,
  },
  {
    key: "net-worth",
    label: "Net Worth",
    description: "Assets, liabilities, investments, and receivables.",
    icon: LineChart,
  },
];

export function ReportsPanel() {
  const { formatDate } = useSettings();
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [selectedReport, setSelectedReport] = useState<ReportKey>("income");
  const [incomeExpense, setIncomeExpense] =
    useState<IncomeExpenseReport | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [categorySpending, setCategorySpending] =
    useState<SpendingReport | null>(null);
  const [accountSpending, setAccountSpending] = useState<SpendingReport | null>(
    null,
  );
  const [cardSpending, setCardSpending] = useState<SpendingReport | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthReport | null>(null);
  const [receivables, setReceivables] = useState<ReceivableReport | null>(null);
  const [budgetPerformance, setBudgetPerformance] =
    useState<BudgetPerformanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const currency =
    incomeExpense?.totals.currency ?? netWorth?.currency ?? "INR";
  const selectedOption = reportOptions.find(
    (option) => option.key === selectedReport,
  );
  const savingsRate = Number(incomeExpense?.totals.savings_rate_percent ?? 0);
  const rows = useMemo(
    () =>
      buildRows({
        accountSpending,
        budgetPerformance,
        cardSpending,
        cashFlow,
        categorySpending,
        currency,
        formatDate,
        incomeExpense,
        netWorth,
        receivables,
        selectedReport,
      }),
    [
      accountSpending,
      budgetPerformance,
      cardSpending,
      cashFlow,
      categorySpending,
      currency,
      formatDate,
      incomeExpense,
      netWorth,
      receivables,
      selectedReport,
    ],
  );

  async function loadReports() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to view reports.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const filters = currentFilters();
    const [
      incomeResponse,
      cashFlowResponse,
      categoryResponse,
      accountResponse,
      cardResponse,
      netWorthResponse,
      receivableResponse,
      budgetResponse,
    ] = await Promise.all([
      getIncomeExpenseReport(accessToken, filters).catch(() => null),
      getCashFlowReport(accessToken, filters).catch(() => null),
      getCategorySpendingReport(accessToken, filters).catch(() => null),
      getAccountSpendingReport(accessToken, filters).catch(() => null),
      getCardSpendingReport(accessToken, filters).catch(() => null),
      getNetWorthReport(accessToken).catch(() => null),
      getReceivablesReport(accessToken).catch(() => null),
      getBudgetPerformanceReport(accessToken).catch(() => null),
    ]);
    setIncomeExpense(incomeResponse?.data ?? null);
    setCashFlow(cashFlowResponse?.data ?? null);
    setCategorySpending(categoryResponse?.data ?? null);
    setAccountSpending(accountResponse?.data ?? null);
    setCardSpending(cardResponse?.data ?? null);
    setNetWorth(netWorthResponse?.data ?? null);
    setReceivables(receivableResponse?.data ?? null);
    setBudgetPerformance(budgetResponse?.data ?? null);
    setLoading(false);
  }

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    Promise.resolve().then(() => void loadReports());
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  function currentFilters(): ReportFilters {
    return { startDate, endDate };
  }

  async function handleRefresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadReports();
  }

  async function handleExport() {
    const accessToken = getAccessToken();
    if (
      !accessToken ||
      !selectedOption?.exportPath ||
      !selectedOption.filename
    ) {
      return;
    }
    setExporting(true);
    setError("");
    await downloadReportCsv(
      accessToken,
      selectedOption.exportPath,
      selectedOption.filename,
      currentFilters(),
    ).catch(() => setError("Unable to export CSV."));
    setExporting(false);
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
          <p className="text-xs font-bold uppercase text-[#d6ff63]">Reports</p>
          <h1 className="mt-2 text-2xl font-bold">Analytics workspace</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Review spending, savings, cash flow, budget usage, receivables, and
            net worth from one focused report view.
          </p>
        </div>
        <form
          className="grid gap-2 sm:grid-cols-[150px_150px_auto]"
          onSubmit={handleRefresh}
        >
          <DarkLabel>
            Start
            <Input
              className="border-[#304039] bg-[#17211c] text-[#f7fbf5]"
              onChange={(event) => setStartDate(event.target.value)}
              type="date"
              value={startDate}
            />
          </DarkLabel>
          <DarkLabel>
            End
            <Input
              className="border-[#304039] bg-[#17211c] text-[#f7fbf5]"
              onChange={(event) => setEndDate(event.target.value)}
              type="date"
              value={endDate}
            />
          </DarkLabel>
          <Button
            className="self-end bg-[#d6ff63] text-[#101512]"
            type="submit"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </form>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <Metric
          icon={ArrowUpRight}
          label="Income"
          value={formatMoney(incomeExpense?.totals.income ?? "0.00", currency)}
        />
        <Metric
          icon={ArrowDownRight}
          label="Net expenses"
          tone="negative"
          value={formatMoney(
            incomeExpense?.totals.net_expenses ?? "0.00",
            currency,
          )}
        />
        <Metric
          icon={PiggyBank}
          label="Savings"
          value={formatMoney(incomeExpense?.totals.savings ?? "0.00", currency)}
        />
        <Metric
          icon={LineChart}
          label="Net worth"
          value={formatMoney(netWorth?.net_worth ?? "0.00", currency)}
        />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.72fr_1.28fr]">
        <section className="grid content-start gap-3">
          {reportOptions.map((option) => (
            <ReportSelector
              isSelected={selectedReport === option.key}
              key={option.key}
              option={option}
              summary={getReportSummary(option.key, {
                accountSpending,
                budgetPerformance,
                cardSpending,
                cashFlow,
                categorySpending,
                currency,
                incomeExpense,
                netWorth,
                receivables,
              })}
              onClick={() => setSelectedReport(option.key)}
            />
          ))}
        </section>

        <section className="grid content-start gap-5">
          {error ? <Alert>{error}</Alert> : null}

          <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
            <div className="relative min-h-56 p-5">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
              <div className="relative grid min-h-48 content-between gap-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase text-[#d6ff63]">
                      {startDate} to {endDate}
                    </p>
                    <h2 className="mt-2 text-2xl font-bold">
                      {selectedOption?.label}
                    </h2>
                    <p className="mt-1 max-w-xl text-sm text-[#9eb1a5]">
                      {selectedOption?.description}
                    </p>
                  </div>
                  {selectedOption?.exportPath ? (
                    <Button
                      className="border border-[#304039] bg-[#101512] text-[#f7fbf5]"
                      disabled={exporting}
                      onClick={handleExport}
                      type="button"
                    >
                      {exporting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      CSV
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Fact
                    label="Primary"
                    value={getHeroPrimary(selectedReport, {
                      budgetPerformance,
                      cashFlow,
                      categorySpending,
                      currency,
                      incomeExpense,
                      netWorth,
                      receivables,
                    })}
                  />
                  <Fact label="Rows" value={String(rows.length)} />
                  <Fact
                    label="Savings rate"
                    value={`${savingsRate.toFixed(1)}%`}
                  />
                </div>
              </div>
            </div>
          </div>

          <ReportDetail reportKey={selectedReport} rows={rows} />
        </section>
      </div>
    </div>
  );
}

function ReportSelector({
  isSelected,
  onClick,
  option,
  summary,
}: {
  isSelected: boolean;
  onClick: () => void;
  option: (typeof reportOptions)[number];
  summary: string;
}) {
  const Icon = option.icon;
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
        <div className="flex min-w-0 gap-3">
          <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#d6ff63]" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{option.label}</p>
            <p className="mt-1 line-clamp-2 text-xs text-[#9eb1a5]">
              {option.description}
            </p>
          </div>
        </div>
        {option.exportPath ? (
          <Badge className="shrink-0 bg-[#101512] text-[#d6ff63]">CSV</Badge>
        ) : null}
      </div>
      <p className="text-sm font-semibold">{summary}</p>
    </button>
  );
}

function ReportDetail({
  reportKey,
  rows,
}: {
  reportKey: ReportKey;
  rows: ReportRow[];
}) {
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div>
        <h2 className="text-lg font-bold">{getDetailTitle(reportKey)}</h2>
        <p className="text-sm text-[#9eb1a5]">
          {getDetailDescription(reportKey)}
        </p>
      </div>
      {rows.length ? (
        <div className="grid gap-3">
          {rows.slice(0, 12).map((row) => (
            <VisualRow key={`${row.label}-${row.meta}`} row={row} />
          ))}
        </div>
      ) : (
        <EmptyState>
          <FileText className="mx-auto h-7 w-7 text-[#d6ff63]" />
          <p className="mt-3 font-semibold">No rows for this report.</p>
        </EmptyState>
      )}
    </div>
  );
}

function VisualRow({ row }: { row: ReportRow }) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{row.label}</p>
          <p className="mt-1 text-xs text-[#9eb1a5]">{row.meta}</p>
        </div>
        <span
          className={cn(
            "shrink-0 text-sm font-bold",
            row.tone === "negative" ? "text-[#ffb19d]" : "text-[#f7fbf5]",
          )}
        >
          {row.value}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#304039]">
        <div
          className={cn(
            "h-full rounded-full",
            row.tone === "negative" ? "bg-[#ff7a59]" : "bg-[#d6ff63]",
          )}
          style={{ width: `${Math.max(3, Math.min(row.percent, 100))}%` }}
        />
      </div>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  tone = "positive",
  value,
}: {
  icon: typeof FileText;
  label: string;
  tone?: "positive" | "negative";
  value: ReactNode;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <Icon
        className={cn(
          "h-5 w-5",
          tone === "negative" ? "text-[#ffb19d]" : "text-[#d6ff63]",
        )}
      />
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

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#9eb1a5]">
      {children}
    </Label>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-[#6d3427] bg-[#3a2a26] px-4 py-3 text-sm font-semibold text-[#ffb19d]">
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

type ReportRow = {
  label: string;
  meta: string;
  value: string;
  percent: number;
  tone?: "positive" | "negative";
};

function buildRows({
  accountSpending,
  budgetPerformance,
  cardSpending,
  cashFlow,
  categorySpending,
  currency,
  formatDate,
  incomeExpense,
  netWorth,
  receivables,
  selectedReport,
}: {
  accountSpending: SpendingReport | null;
  budgetPerformance: BudgetPerformanceReport | null;
  cardSpending: SpendingReport | null;
  cashFlow: CashFlowReport | null;
  categorySpending: SpendingReport | null;
  currency: string;
  formatDate: (value: string | null | undefined) => string;
  incomeExpense: IncomeExpenseReport | null;
  netWorth: NetWorthReport | null;
  receivables: ReceivableReport | null;
  selectedReport: ReportKey;
}): ReportRow[] {
  if (selectedReport === "income") {
    const max = Math.max(
      ...((incomeExpense?.periods ?? []).map(
        (row) => Number(row.income) + Number(row.net_expenses),
      ) || [0]),
      1,
    );
    return (incomeExpense?.periods ?? []).map((row) => ({
      label: row.period,
      meta: `Income ${formatMoney(row.income, currency)} / savings ${formatMoney(row.savings, currency)}`,
      value: formatMoney(row.net_expenses, currency),
      percent: ((Number(row.income) + Number(row.net_expenses)) / max) * 100,
      tone: "negative",
    }));
  }

  if (selectedReport === "cash-flow" && cashFlow) {
    const max = Math.max(
      Number(cashFlow.opening_balance),
      Number(cashFlow.ending_balance),
      Math.abs(Number(cashFlow.net_cash_flow)),
      1,
    );
    return [
      {
        label: "Opening balance",
        meta: `As of ${formatDate(cashFlow.start_date)}`,
        value: formatMoney(cashFlow.opening_balance, cashFlow.currency),
        percent: (Number(cashFlow.opening_balance) / max) * 100,
      },
      {
        label: "Net cash flow",
        meta: `Income ${formatMoney(cashFlow.income, cashFlow.currency)} / expense ${formatMoney(cashFlow.expenses, cashFlow.currency)}`,
        value: formatMoney(cashFlow.net_cash_flow, cashFlow.currency),
        percent: (Math.abs(Number(cashFlow.net_cash_flow)) / max) * 100,
        tone: Number(cashFlow.net_cash_flow) < 0 ? "negative" : "positive",
      },
      {
        label: "Ending balance",
        meta: `As of ${formatDate(cashFlow.end_date)}`,
        value: formatMoney(cashFlow.ending_balance, cashFlow.currency),
        percent: (Number(cashFlow.ending_balance) / max) * 100,
      },
    ];
  }

  if (selectedReport === "category") return spendingRows(categorySpending);
  if (selectedReport === "account") return spendingRows(accountSpending);
  if (selectedReport === "card") return spendingRows(cardSpending);

  if (selectedReport === "budget") {
    return (budgetPerformance?.rows ?? []).map((row) => ({
      label: row.name,
      meta: `${formatMoney(row.spent_amount, row.currency)} spent / ${Number(row.usage_percent).toFixed(1)}% used`,
      value: formatMoney(row.remaining_amount, row.currency),
      percent: Number(row.usage_percent),
      tone: Number(row.remaining_amount) < 0 ? "negative" : "positive",
    }));
  }

  if (selectedReport === "receivables" && receivables) {
    const max = Math.max(
      Number(receivables.principal),
      Number(receivables.outstanding),
      Number(receivables.repaid),
      1,
    );
    return [
      {
        label: "Principal",
        meta: `${receivables.open_count} open items`,
        value: formatMoney(receivables.principal, receivables.currency),
        percent: (Number(receivables.principal) / max) * 100,
      },
      {
        label: "Repaid",
        meta: "Settled receivable amount",
        value: formatMoney(receivables.repaid, receivables.currency),
        percent: (Number(receivables.repaid) / max) * 100,
      },
      {
        label: "Outstanding",
        meta: "Still open",
        value: formatMoney(receivables.outstanding, receivables.currency),
        percent: (Number(receivables.outstanding) / max) * 100,
        tone: "negative",
      },
    ];
  }

  if (selectedReport === "net-worth" && netWorth) {
    const max = Math.max(
      Number(netWorth.assets),
      Number(netWorth.liabilities),
      Number(netWorth.net_worth),
      1,
    );
    return [
      {
        label: "Assets",
        meta: `Bank ${formatMoney(netWorth.bank_balance, netWorth.currency)} / investments ${formatMoney(netWorth.investment_value, netWorth.currency)}`,
        value: formatMoney(netWorth.assets, netWorth.currency),
        percent: (Number(netWorth.assets) / max) * 100,
      },
      {
        label: "Liabilities",
        meta: `Cards ${formatMoney(netWorth.credit_card_outstanding, netWorth.currency)}`,
        value: formatMoney(netWorth.liabilities, netWorth.currency),
        percent: (Number(netWorth.liabilities) / max) * 100,
        tone: "negative",
      },
      {
        label: "Net worth",
        meta: `Receivables ${formatMoney(netWorth.receivables, netWorth.currency)}`,
        value: formatMoney(netWorth.net_worth, netWorth.currency),
        percent: (Number(netWorth.net_worth) / max) * 100,
      },
    ];
  }

  return [];
}

function spendingRows(report: SpendingReport | null): ReportRow[] {
  const rows = report?.rows ?? [];
  const max = Math.max(...rows.map((row) => Number(row.net_amount)), 1);
  return rows.map((row) => ({
    label: row.name,
    meta: `${row.transaction_count} transactions / refunds ${formatMoney(row.refunds, row.currency)}`,
    value: formatMoney(row.net_amount, row.currency),
    percent: (Number(row.net_amount) / max) * 100,
    tone: "negative",
  }));
}

function getReportSummary(
  key: ReportKey,
  data: {
    accountSpending: SpendingReport | null;
    budgetPerformance: BudgetPerformanceReport | null;
    cardSpending: SpendingReport | null;
    cashFlow: CashFlowReport | null;
    categorySpending: SpendingReport | null;
    currency: string;
    incomeExpense: IncomeExpenseReport | null;
    netWorth: NetWorthReport | null;
    receivables: ReceivableReport | null;
  },
) {
  if (key === "income") {
    return formatMoney(
      data.incomeExpense?.totals.savings ?? "0.00",
      data.currency,
    );
  }
  if (key === "category") {
    return formatMoney(data.categorySpending?.total ?? "0.00", data.currency);
  }
  if (key === "account") {
    return `${data.accountSpending?.rows.length ?? 0} accounts`;
  }
  if (key === "cash-flow") {
    return formatMoney(data.cashFlow?.net_cash_flow ?? "0.00", data.currency);
  }
  if (key === "card") {
    return `${data.cardSpending?.rows.length ?? 0} cards`;
  }
  if (key === "budget") {
    return `${data.budgetPerformance?.rows.length ?? 0} budgets`;
  }
  if (key === "receivables") {
    return formatMoney(data.receivables?.outstanding ?? "0.00", data.currency);
  }
  return formatMoney(data.netWorth?.net_worth ?? "0.00", data.currency);
}

function getHeroPrimary(
  key: ReportKey,
  data: {
    budgetPerformance: BudgetPerformanceReport | null;
    cashFlow: CashFlowReport | null;
    categorySpending: SpendingReport | null;
    currency: string;
    incomeExpense: IncomeExpenseReport | null;
    netWorth: NetWorthReport | null;
    receivables: ReceivableReport | null;
  },
) {
  if (key === "income") {
    return formatMoney(
      data.incomeExpense?.totals.income ?? "0.00",
      data.currency,
    );
  }
  if (key === "category") {
    return formatMoney(data.categorySpending?.total ?? "0.00", data.currency);
  }
  if (key === "cash-flow") {
    return formatMoney(data.cashFlow?.ending_balance ?? "0.00", data.currency);
  }
  if (key === "budget") {
    return `${data.budgetPerformance?.rows.length ?? 0} budgets`;
  }
  if (key === "receivables") {
    return `${data.receivables?.open_count ?? 0} open`;
  }
  if (key === "net-worth") {
    return formatMoney(data.netWorth?.assets ?? "0.00", data.currency);
  }
  return formatMoney("0.00", data.currency);
}

function getDetailTitle(key: ReportKey) {
  return reportOptions.find((option) => option.key === key)?.label ?? "Report";
}

function getDetailDescription(key: ReportKey) {
  if (key === "income") return "Monthly rows show income against net expenses.";
  if (key === "cash-flow")
    return "Cash movement between opening and ending balance.";
  if (key === "budget")
    return "Usage bars compare spending against each budget.";
  if (key === "receivables") return "Outstanding balances are highlighted.";
  if (key === "net-worth") return "Assets and liabilities roll into net worth.";
  return "Rows are sorted by contribution to the selected report.";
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
