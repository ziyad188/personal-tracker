"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  Landmark,
  LineChart,
  Loader2,
  PiggyBank,
  Plus,
  ReceiptText,
  ShieldCheck,
  Split,
  Target,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  getDashboardAlerts,
  getDashboardBudgetStatus,
  getDashboardCashFlow,
  getDashboardNetWorth,
  getDashboardRecentTransactions,
  getDashboardSummary,
  getDashboardUpcoming,
  type DashboardAlert,
  type DashboardBudgetStatus,
  type DashboardCashFlow,
  type DashboardNetWorth,
  type DashboardRecentTransactions,
  type DashboardSummary,
  type DashboardUpcomingItem,
} from "@/lib/api/dashboard";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/components/providers/settings-provider";
import type { LedgerTransaction } from "@/lib/api/ledger";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

export function DashboardPanel() {
  const { formatDate } = useSettings();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [netWorth, setNetWorth] = useState<DashboardNetWorth | null>(null);
  const [cashFlow, setCashFlow] = useState<DashboardCashFlow | null>(null);
  const [upcoming, setUpcoming] = useState<DashboardUpcomingItem[]>([]);
  const [recent, setRecent] = useState<DashboardRecentTransactions | null>(
    null,
  );
  const [budgetStatus, setBudgetStatus] =
    useState<DashboardBudgetStatus | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadDashboard() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to view the dashboard.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [
      summaryResponse,
      netWorthResponse,
      cashFlowResponse,
      upcomingResponse,
      recentResponse,
      budgetResponse,
      alertResponse,
    ] = await Promise.all([
      getDashboardSummary(accessToken).catch(() => null),
      getDashboardNetWorth(accessToken).catch(() => null),
      getDashboardCashFlow(accessToken).catch(() => null),
      getDashboardUpcoming(accessToken).catch(() => null),
      getDashboardRecentTransactions(accessToken).catch(() => null),
      getDashboardBudgetStatus(accessToken).catch(() => null),
      getDashboardAlerts(accessToken).catch(() => null),
    ]);
    setSummary(summaryResponse?.data ?? null);
    setNetWorth(netWorthResponse?.data ?? null);
    setCashFlow(cashFlowResponse?.data ?? null);
    setUpcoming(upcomingResponse?.data ?? []);
    setRecent(recentResponse?.data ?? null);
    setBudgetStatus(budgetResponse?.data ?? null);
    setAlerts(alertResponse?.data?.alerts ?? []);
    setLoading(false);
  }

  useEffect(() => {
    Promise.resolve().then(() => void loadDashboard());
  }, []);

  const currency = summary?.currency ?? netWorth?.currency ?? "INR";
  const recentTransactions = recent?.transactions ?? [];
  const assets = toNumber(netWorth?.assets);
  const liabilities = toNumber(netWorth?.liabilities);
  const budgetUsage = toNumber(summary?.budget_usage_percent);
  const savingsRate = toNumber(cashFlow?.savings_rate_percent);
  const attentionItems = useMemo(
    () =>
      buildAttentionItems({
        alerts,
        budgetStatus,
        currency,
        formatDate,
        upcoming,
      }),
    [alerts, budgetStatus, currency, formatDate, upcoming],
  );
  const allocation = [
    {
      color: "#d9ff63",
      label: "Bank",
      value: toNumber(netWorth?.bank_balance),
    },
    {
      color: "#f8ffe2",
      label: "Cash",
      value:
        toNumber(netWorth?.cash_balance) + toNumber(netWorth?.wallet_balance),
    },
    {
      color: "#ff7a59",
      label: "Investments",
      value: toNumber(netWorth?.investment_value),
    },
    {
      color: "#8fb59c",
      label: "Receivables",
      value: toNumber(netWorth?.receivables),
    },
  ].filter((item) => item.value > 0);

  if (loading) {
    return (
      <div className="p-4 sm:p-6">
        <PanelSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af]">
        {error}
      </div>
    );
  }

  return (
    <div className="min-h-full rounded-lg bg-[#101512] text-[#f7fbf5]">
      <section className="grid gap-4 border-b border-[#304039] px-4 py-5 sm:px-6 xl:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            Dashboard
          </p>
          <h1 className="mt-2 text-2xl font-bold">Money command center</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Start with what needs attention, then scan cash flow, budget health,
            upcoming dues, and recent movement.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <QuickLink href="/transactions" icon={Plus} label="Transaction" />
          <QuickLink href="/budgets" icon={PiggyBank} label="Budget" />
          <QuickLink href="/shared-expenses" icon={Split} label="Split" />
        </div>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <MetricBlock
          icon={LineChart}
          label="Net worth"
          value={formatMoney(summary?.net_worth ?? "0.00", currency)}
        />
        <MetricBlock
          icon={ShieldCheck}
          label="Safe to spend"
          value={formatMoney(summary?.safe_to_spend ?? "0.00", currency)}
        />
        <MetricBlock
          icon={PiggyBank}
          label="Budget used"
          tone={budgetUsage >= 90 ? "negative" : "positive"}
          value={`${budgetUsage.toFixed(0)}%`}
        />
        <MetricBlock
          icon={AlertTriangle}
          label="Needs attention"
          tone={attentionItems.length ? "negative" : "positive"}
          value={String(attentionItems.length)}
        />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.82fr_1.18fr]">
        <section className="grid content-start gap-5">
          <AttentionPanel items={attentionItems} />

          <section className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17231e] p-5">
            <PanelHeader
              eyebrow="This month"
              title="Cash flow"
              value={`${savingsRate.toFixed(1)}% saved`}
            />
            <CashFlowBars cashFlow={cashFlow} currency={currency} />
            <div className="grid gap-3 sm:grid-cols-3">
              <InlineMetric
                icon={ArrowUpRight}
                label="Income"
                value={formatMoney(cashFlow?.income ?? "0.00", currency)}
              />
              <InlineMetric
                icon={ArrowDownRight}
                label="Expenses"
                tone="negative"
                value={formatMoney(cashFlow?.expenses ?? "0.00", currency)}
              />
              <InlineMetric
                icon={PiggyBank}
                label="Savings"
                value={formatMoney(cashFlow?.savings ?? "0.00", currency)}
              />
            </div>
          </section>

          <section className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17231e] p-5">
            <PanelHeader
              eyebrow="Budget"
              title={budgetStatus?.budget?.name ?? "No active budget"}
              value={`${budgetUsage.toFixed(0)}%`}
            />
            <BudgetMeter usage={budgetUsage} />
            <div className="grid gap-3 sm:grid-cols-2">
              <InlineMetric
                icon={ShieldCheck}
                label="Safe amount"
                value={formatMoney(
                  budgetStatus?.safe_to_spend.safe_to_spend ?? "0.00",
                  budgetStatus?.safe_to_spend.currency ?? currency,
                )}
              />
              <InlineMetric
                icon={CalendarClock}
                label="Remaining"
                value={formatMoney(
                  budgetStatus?.budget?.remaining_amount ?? "0.00",
                  budgetStatus?.budget?.currency ?? currency,
                )}
              />
            </div>
          </section>
        </section>

        <section className="grid content-start gap-5">
          <section className="overflow-hidden rounded-lg border border-[#304039] bg-[#17231e]">
            <div className="relative min-h-56 p-5">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
              <div className="relative grid min-h-48 content-between gap-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase text-[#d9ff63]">
                      Net position
                    </p>
                    <h2 className="mt-2 text-2xl font-bold">
                      {formatMoney(netWorth?.net_worth ?? "0.00", currency)}
                    </h2>
                    <p className="mt-1 text-sm text-[#9eb1a5]">
                      Assets minus card balances, borrowings, and other
                      liabilities.
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-lg px-3 py-1 text-xs font-bold",
                      toNumber(netWorth?.net_worth) >= 0
                        ? "bg-[#253229] text-[#d9ff63]"
                        : "bg-[#3a2a26] text-[#ffb19d]",
                    )}
                  >
                    {toNumber(netWorth?.net_worth) >= 0 ? "POSITIVE" : "DEBT"}
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Fact
                    label="Assets"
                    value={formatMoney(String(assets), currency)}
                  />
                  <Fact
                    label="Liabilities"
                    value={formatMoney(String(liabilities), currency)}
                  />
                  <Fact
                    label="Investments"
                    value={formatMoney(
                      netWorth?.investment_value ?? "0.00",
                      currency,
                    )}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-5 lg:grid-cols-[1fr_0.95fr]">
            <section className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17231e] p-5">
              <PanelHeader
                eyebrow="Allocation"
                title="Where money sits"
                value={formatMoney(String(assets), currency)}
              />
              <AllocationStrip items={allocation} total={assets} />
            </section>

            <BalancePanel
              assets={assets}
              currency={currency}
              liabilities={liabilities}
            />
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <TimelinePanel
              empty="No upcoming payments."
              icon={CalendarClock}
              items={upcoming.slice(0, 6).map((item) => ({
                id: `${item.source}-${item.title}-${item.due_date}`,
                meta: `${formatDate(item.due_date)} / ${item.source} / ${item.status}`,
                title: item.title,
                tone: isDueSoon(item.due_date) ? "negative" : "positive",
                value: formatMoney(item.amount, item.currency),
              }))}
              title="Upcoming"
            />

            <TimelinePanel
              empty="No recent transactions."
              icon={ReceiptText}
              items={recentTransactions
                .slice(0, 7)
                .map((transaction) =>
                  recentTransactionItem(transaction, currency, formatDate),
                )}
              title="Recent movement"
            />
          </section>
        </section>
      </div>
    </div>
  );
}

function QuickLink({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <Link
      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#d9ff63] px-3 text-sm font-bold text-[#111b16] hover:bg-[#c9ef59]"
      href={href}
    >
      <Icon className="h-4 w-4" />
      {label}
    </Link>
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

function AttentionPanel({ items }: { items: AttentionItem[] }) {
  return (
    <section className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5">
      <PanelHeader
        eyebrow="Priority"
        title="Needs attention"
        value={String(items.length)}
      />
      {items.length ? (
        <div className="grid gap-3">
          {items.slice(0, 5).map((item) => (
            <div
              className="grid gap-2 rounded-lg border border-[#3a2a26] bg-[#101512] p-4"
              key={`${item.title}-${item.meta}`}
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{item.title}</p>
                  <p className="mt-1 text-xs text-[#9eb1a5]">{item.meta}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-lg px-2 py-1 text-xs font-bold",
                    item.tone === "negative"
                      ? "bg-[#3a2a26] text-[#ffb19d]"
                      : "bg-[#253229] text-[#d9ff63]",
                  )}
                >
                  {item.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState>No urgent items right now.</EmptyState>
      )}
    </section>
  );
}

function PanelHeader({
  eyebrow,
  title,
  value,
}: {
  eyebrow: string;
  title: string;
  value?: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase text-[#d9ff63]">{eyebrow}</p>
        <h3 className="mt-1 text-xl font-bold tracking-normal">{title}</h3>
      </div>
      {value ? (
        <span className="rounded-lg bg-[#253229] px-3 py-1 text-sm font-bold text-[#d9ff63]">
          {value}
        </span>
      ) : null}
    </div>
  );
}

function InlineMetric({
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
    <div className="flex min-w-0 items-center gap-3 rounded-lg border border-[#304039] bg-[#101512] p-3">
      <span
        className={cn(
          "grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#24362e]",
          tone === "negative" ? "text-[#ffb19d]" : "text-[#d9ff63]",
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-bold uppercase text-[#9eb1a5]">
          {label}
        </span>
        <span className="mt-1 block truncate text-sm font-bold text-[#f7fbf5]">
          {value}
        </span>
      </span>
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

function CashFlowBars({
  cashFlow,
  currency,
}: {
  cashFlow: DashboardCashFlow | null;
  currency: string;
}) {
  const rows = [
    { color: "#d9ff63", label: "Income", value: toNumber(cashFlow?.income) },
    {
      color: "#ff7a59",
      label: "Expenses",
      value: toNumber(cashFlow?.expenses),
    },
    { color: "#f8ffe2", label: "Savings", value: toNumber(cashFlow?.savings) },
  ];
  const max = Math.max(...rows.map((row) => row.value), 1);

  return (
    <div className="grid gap-4">
      {rows.map((row) => (
        <div className="grid gap-2" key={row.label}>
          <div className="flex min-w-0 items-center justify-between gap-3 text-xs font-bold uppercase text-[#9eb1a5]">
            <span>{row.label}</span>
            <span>{formatMoney(String(row.value), currency)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-[#24362e]">
            <div
              className="h-full rounded-full"
              style={{
                backgroundColor: row.color,
                width: `${Math.max((row.value / max) * 100, row.value ? 4 : 0)}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function BudgetMeter({ usage }: { usage: number }) {
  const cappedUsage = Math.min(Math.max(usage, 0), 100);
  const overBudget = usage > 100;

  return (
    <div className="grid gap-3">
      <div className="h-4 overflow-hidden rounded-full bg-[#24362e]">
        <div
          className="h-full rounded-full"
          style={{
            backgroundColor: overBudget ? "#ff7a59" : "#d9ff63",
            width: `${cappedUsage}%`,
          }}
        />
      </div>
      <div className="flex min-w-0 items-center justify-between text-xs font-bold uppercase text-[#9eb1a5]">
        <span>0%</span>
        <span>50%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

function AllocationStrip({
  items,
  total,
}: {
  items: Array<{ color: string; label: string; value: number }>;
  total: number;
}) {
  if (!items.length || total <= 0) {
    return <EmptyState>No account balances yet.</EmptyState>;
  }

  return (
    <div className="grid gap-4">
      <div className="flex h-5 overflow-hidden rounded-full bg-[#24362e]">
        {items.map((item) => (
          <span
            className="h-full"
            key={item.label}
            style={{
              backgroundColor: item.color,
              width: `${Math.max((item.value / total) * 100, 2)}%`,
            }}
          />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <div
            className="flex min-w-0 items-center gap-2 rounded-lg border border-[#304039] bg-[#101512] p-3"
            key={item.label}
          >
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span className="truncate text-sm font-semibold text-[#dce7de]">
              {item.label}
            </span>
            <span className="ml-auto text-xs font-bold text-[#9eb1a5]">
              {((item.value / total) * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BalancePanel({
  assets,
  currency,
  liabilities,
}: {
  assets: number;
  currency: string;
  liabilities: number;
}) {
  const max = Math.max(assets, liabilities, 1);
  return (
    <section className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17231e] p-5">
      <PanelHeader eyebrow="Balance" title="Assets vs debt" />
      <BalanceRow
        color="#d9ff63"
        label="Assets"
        max={max}
        value={assets}
        valueLabel={formatMoney(String(assets), currency)}
      />
      <BalanceRow
        color="#ff7a59"
        label="Liabilities"
        max={max}
        value={liabilities}
        valueLabel={formatMoney(String(liabilities), currency)}
      />
    </section>
  );
}

function BalanceRow({
  color,
  label,
  max,
  value,
  valueLabel,
}: {
  color: string;
  label: string;
  max: number;
  value: number;
  valueLabel: string;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm font-bold">
        <span>{label}</span>
        <span>{valueLabel}</span>
      </div>
      <div className="h-10 overflow-hidden rounded-lg bg-[#24362e]">
        <div
          className="h-full rounded-lg"
          style={{
            backgroundColor: color,
            width: `${Math.max((value / max) * 100, value ? 5 : 0)}%`,
          }}
        />
      </div>
    </div>
  );
}

function TimelinePanel({
  empty,
  icon: Icon,
  items,
  title,
}: {
  empty: string;
  icon: LucideIcon;
  items: Array<{
    id: string;
    meta: string;
    title: string;
    tone?: "positive" | "negative";
    value: string;
  }>;
  title: string;
}) {
  return (
    <section className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#17231e] p-5">
      <PanelHeader title={title} eyebrow="Queue" value={String(items.length)} />
      <div className="grid gap-2">
        {items.length ? (
          items.map((item) => (
            <div
              className="grid min-h-16 grid-cols-[1fr_auto] items-center gap-4 rounded-lg border border-[#304039] bg-[#101512] px-4 py-3"
              key={item.id}
            >
              <div className="flex min-w-0 items-start gap-3">
                <Icon
                  className={cn(
                    "mt-1 h-4 w-4 shrink-0",
                    item.tone === "negative"
                      ? "text-[#ffb19d]"
                      : "text-[#d9ff63]",
                  )}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{item.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs font-medium text-[#9eb1a5]">
                    {item.meta}
                  </p>
                </div>
              </div>
              <span
                className={cn(
                  "text-right text-xs font-bold uppercase",
                  item.tone === "negative"
                    ? "text-[#ffb19d]"
                    : "text-[#d9ff63]",
                )}
              >
                {item.value}
              </span>
            </div>
          ))
        ) : (
          <EmptyState>{empty}</EmptyState>
        )}
      </div>
    </section>
  );
}

type AttentionItem = {
  meta: string;
  title: string;
  tone: "positive" | "negative";
  value: string;
};

function buildAttentionItems({
  alerts,
  budgetStatus,
  currency,
  formatDate,
  upcoming,
}: {
  alerts: DashboardAlert[];
  budgetStatus: DashboardBudgetStatus | null;
  currency: string;
  formatDate: (value: string | null | undefined) => string;
  upcoming: DashboardUpcomingItem[];
}): AttentionItem[] {
  const items: AttentionItem[] = alerts.map((alert) => ({
    meta: alert.due_date
      ? `${alert.message} / ${formatDate(alert.due_date)}`
      : alert.message,
    title: alert.title,
    tone: alert.severity === "INFO" ? "positive" : "negative",
    value: alert.severity,
  }));

  if (
    budgetStatus?.budget &&
    toNumber(budgetStatus.budget.usage_percent) >= 80
  ) {
    items.push({
      meta: `${formatMoney(
        budgetStatus.budget.remaining_amount,
        budgetStatus.budget.currency,
      )} remaining`,
      title: `${budgetStatus.budget.name} budget`,
      tone:
        toNumber(budgetStatus.budget.usage_percent) >= 100
          ? "negative"
          : "positive",
      value: `${toNumber(budgetStatus.budget.usage_percent).toFixed(0)}%`,
    });
  }

  upcoming
    .filter((item) => isDueSoon(item.due_date))
    .slice(0, 3)
    .forEach((item) => {
      items.push({
        meta: `${formatDate(item.due_date)} / ${item.source}`,
        title: item.title,
        tone: "negative",
        value: formatMoney(item.amount, item.currency || currency),
      });
    });

  return items.slice(0, 6);
}

function recentTransactionItem(
  transaction: LedgerTransaction,
  fallbackCurrency: string,
  formatDate: (value: string | null | undefined) => string,
): {
  id: string;
  meta: string;
  title: string;
  tone: "positive" | "negative";
  value: string;
} {
  const debit = transaction.entries.find((entry) => entry.side === "DEBIT");
  const credit = transaction.entries.find((entry) => entry.side === "CREDIT");
  const primary = debit ?? transaction.entries[0];
  return {
    id: transaction.id,
    meta: `${formatDate(transaction.transaction_date)} / ${transaction.status} / ${
      debit?.account?.name ?? "Debit"
    } to ${credit?.account?.name ?? "Credit"}`,
    title: transaction.description,
    tone: transaction.status === "REVERSED" ? "negative" : "positive",
    value: primary
      ? formatMoney(primary.amount, primary.currency)
      : formatMoney("0.00", fallbackCurrency),
  };
}

function isDueSoon(dateValue: string | null) {
  if (!dateValue) return false;
  const dueTime = new Date(dateValue).getTime();
  if (!Number.isFinite(dueTime)) return false;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const limit = todayStart.getTime() + 1000 * 60 * 60 * 24 * 7;
  return dueTime <= limit;
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-[#304039] bg-[#101512] p-4 text-sm font-medium text-[#9eb1a5]">
      {children}
    </p>
  );
}

function toNumber(value: string | number | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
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
