import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { Category } from "@/lib/api/transactions";

export type BudgetPeriodType = "MONTHLY" | "WEEKLY";
export type BudgetAlertStatus = "OK" | "WARNING" | "EXCEEDED";

export type BudgetCategory = {
  id: string;
  category_id: string;
  category: Category | null;
  amount: string;
  spent_amount: string;
  remaining_amount: string;
  usage_percent: string;
};

export type BudgetAlert = {
  id: string;
  threshold_percent: string;
  status: BudgetAlertStatus;
  triggered_at: string | null;
};

export type Budget = {
  id: string;
  name: string;
  currency: string;
  period_type: BudgetPeriodType;
  start_date: string;
  end_date: string;
  amount: string;
  spent_amount: string;
  refunded_amount: string;
  net_usage_amount: string;
  remaining_amount: string;
  usage_percent: string;
  forecast_amount: string;
  reserved_emergency_amount: string;
  is_active: boolean;
  notes: string | null;
  categories: BudgetCategory[];
  alerts: BudgetAlert[];
  created_at: string;
  updated_at: string;
};

export type SafeToSpend = {
  currency: string;
  spendable_balance: string;
  reserved_emergency_amount: string;
  planned_expense_reserve_amount: string;
  budget_remaining_amount: string;
  safe_to_spend: string;
  budget: Budget | null;
};

export function createBudget(
  accessToken: string,
  payload: {
    name: string;
    currency: string;
    period_type: BudgetPeriodType;
    start_date: string;
    end_date: string;
    amount: string;
    reserved_emergency_amount: string;
    categories: Array<{ category_id: string; amount: string }>;
    alert_thresholds: string[];
    notes?: string | null;
  },
) {
  return apiClient<Budget>("/budgets", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function updateBudget(
  accessToken: string,
  budgetId: string,
  payload: {
    name?: string;
    end_date?: string;
    amount?: string;
    reserved_emergency_amount?: string;
    is_active?: boolean;
    notes?: string | null;
  },
) {
  return apiClient<Budget>(`/budgets/${budgetId}`, {
    method: "PATCH",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listBudgets(accessToken: string) {
  return apiClient<Budget[]>("/budgets", {
    headers: bearerHeaders(accessToken),
  });
}

export function getCurrentBudget(accessToken: string) {
  return apiClient<Budget | null>("/budgets/current", {
    headers: bearerHeaders(accessToken),
  });
}

export function getSafeToSpend(accessToken: string) {
  return apiClient<SafeToSpend>("/safe-to-spend", {
    headers: bearerHeaders(accessToken),
  });
}
