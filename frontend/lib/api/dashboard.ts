import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { Budget, SafeToSpend } from "@/lib/api/budgets";
import type { LedgerTransaction } from "@/lib/api/ledger";

export type DashboardSummary = {
  currency: string;
  net_worth: string;
  bank_balance: string;
  investment_value: string;
  credit_card_outstanding: string;
  receivables: string;
  monthly_income: string;
  monthly_expenses: string;
  monthly_savings: string;
  safe_to_spend: string;
  upcoming_payments: number;
  recent_transactions: number;
  budget_usage_percent: string;
};

export type DashboardAccountBalance = {
  account_id: string;
  name: string;
  account_type: string;
  currency: string;
  current_balance: string;
  available_balance: string | null;
};

export type DashboardNetWorth = {
  currency: string;
  net_worth: string;
  assets: string;
  liabilities: string;
  bank_balance: string;
  cash_balance: string;
  wallet_balance: string;
  investment_value: string;
  receivables: string;
  credit_card_outstanding: string;
  borrowings: string;
  account_balances: DashboardAccountBalance[];
};

export type DashboardCashFlow = {
  currency: string;
  period_start: string;
  period_end: string;
  income: string;
  expenses: string;
  refunds: string;
  savings: string;
  savings_rate_percent: string;
};

export type DashboardUpcomingItem = {
  source: string;
  title: string;
  due_date: string;
  amount: string;
  currency: string;
  status: string;
};

export type DashboardRecentTransactions = {
  transactions: LedgerTransaction[];
};

export type DashboardBudgetStatus = {
  budget: Budget | null;
  safe_to_spend: SafeToSpend;
};

export type DashboardAlert = {
  severity: string;
  title: string;
  message: string;
  due_date: string | null;
};

export type DashboardAlerts = {
  alerts: DashboardAlert[];
};

export function getDashboardSummary(accessToken: string) {
  return apiClient<DashboardSummary>("/dashboard/summary", {
    headers: bearerHeaders(accessToken),
  });
}

export function getDashboardNetWorth(accessToken: string) {
  return apiClient<DashboardNetWorth>("/dashboard/net-worth", {
    headers: bearerHeaders(accessToken),
  });
}

export function getDashboardCashFlow(accessToken: string) {
  return apiClient<DashboardCashFlow>("/dashboard/cash-flow", {
    headers: bearerHeaders(accessToken),
  });
}

export function getDashboardUpcoming(accessToken: string) {
  return apiClient<DashboardUpcomingItem[]>("/dashboard/upcoming", {
    headers: bearerHeaders(accessToken),
  });
}

export function getDashboardRecentTransactions(accessToken: string) {
  return apiClient<DashboardRecentTransactions>(
    "/dashboard/recent-transactions",
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function getDashboardBudgetStatus(accessToken: string) {
  return apiClient<DashboardBudgetStatus>("/dashboard/budget-status", {
    headers: bearerHeaders(accessToken),
  });
}

export function getDashboardAlerts(accessToken: string) {
  return apiClient<DashboardAlerts>("/dashboard/alerts", {
    headers: bearerHeaders(accessToken),
  });
}
