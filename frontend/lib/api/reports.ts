import { apiClient, bearerHeaders } from "@/lib/api/client";

export type ReportTotals = {
  currency: string;
  income: string;
  expenses: string;
  refunds: string;
  net_expenses: string;
  savings: string;
  savings_rate_percent: string;
};

export type PeriodAmount = {
  period: string;
  income: string;
  expenses: string;
  refunds: string;
  net_expenses: string;
  savings: string;
};

export type IncomeExpenseReport = {
  start_date: string;
  end_date: string;
  totals: ReportTotals;
  periods: PeriodAmount[];
};

export type CashFlowReport = {
  start_date: string;
  end_date: string;
  opening_balance: string;
  income: string;
  expenses: string;
  refunds: string;
  net_cash_flow: string;
  ending_balance: string;
  savings_rate_percent: string;
  currency: string;
};

export type SpendingRow = {
  id: string | null;
  name: string;
  amount: string;
  refunds: string;
  net_amount: string;
  transaction_count: number;
  currency: string;
};

export type SpendingReport = {
  start_date: string;
  end_date: string;
  total: string;
  rows: SpendingRow[];
};

export type NetWorthReport = {
  as_of: string;
  currency: string;
  assets: string;
  liabilities: string;
  net_worth: string;
  bank_balance: string;
  investment_value: string;
  receivables: string;
  credit_card_outstanding: string;
};

export type ReceivableReport = {
  principal: string;
  repaid: string;
  written_off: string;
  outstanding: string;
  currency: string;
  open_count: number;
};

export type BudgetPerformanceRow = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  budgeted_amount: string;
  spent_amount: string;
  remaining_amount: string;
  usage_percent: string;
  currency: string;
};

export type BudgetPerformanceReport = {
  rows: BudgetPerformanceRow[];
};

export type ReportFilters = {
  startDate: string;
  endDate: string;
  categoryId?: string;
  accountId?: string;
};

function periodParams(filters: ReportFilters) {
  const params = new URLSearchParams();
  if (filters.startDate) params.set("start_date", filters.startDate);
  if (filters.endDate) params.set("end_date", filters.endDate);
  if (filters.categoryId) params.set("category_id", filters.categoryId);
  if (filters.accountId) params.set("account_id", filters.accountId);
  return params;
}

export function getIncomeExpenseReport(
  accessToken: string,
  filters: ReportFilters,
) {
  return apiClient<IncomeExpenseReport>(
    `/reports/income-expense?${periodParams(filters).toString()}`,
    { headers: bearerHeaders(accessToken) },
  );
}

export function getCashFlowReport(accessToken: string, filters: ReportFilters) {
  return apiClient<CashFlowReport>(
    `/reports/cash-flow?${periodParams(filters).toString()}`,
    { headers: bearerHeaders(accessToken) },
  );
}

export function getCategorySpendingReport(
  accessToken: string,
  filters: ReportFilters,
) {
  return apiClient<SpendingReport>(
    `/reports/category-spending?${periodParams(filters).toString()}`,
    { headers: bearerHeaders(accessToken) },
  );
}

export function getAccountSpendingReport(
  accessToken: string,
  filters: ReportFilters,
) {
  return apiClient<SpendingReport>(
    `/reports/account-spending?${periodParams(filters).toString()}`,
    { headers: bearerHeaders(accessToken) },
  );
}

export function getCardSpendingReport(
  accessToken: string,
  filters: ReportFilters,
) {
  return apiClient<SpendingReport>(
    `/reports/card-spending?${periodParams(filters).toString()}`,
    { headers: bearerHeaders(accessToken) },
  );
}

export function getNetWorthReport(accessToken: string) {
  return apiClient<NetWorthReport>("/reports/net-worth", {
    headers: bearerHeaders(accessToken),
  });
}

export function getReceivablesReport(accessToken: string) {
  return apiClient<ReceivableReport>("/reports/receivables", {
    headers: bearerHeaders(accessToken),
  });
}

export function getBudgetPerformanceReport(accessToken: string) {
  return apiClient<BudgetPerformanceReport>("/reports/budget-performance", {
    headers: bearerHeaders(accessToken),
  });
}

export async function downloadReportCsv(
  accessToken: string,
  path: string,
  filename: string,
  filters?: ReportFilters,
) {
  const params = filters ? periodParams(filters) : new URLSearchParams();
  params.set("export", "csv");
  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  const response = await fetch(`${baseUrl}${path}?${params.toString()}`, {
    headers: bearerHeaders(accessToken),
  });
  if (!response.ok) throw new Error("CSV export failed");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
