import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { Account } from "@/lib/api/accounts";

export type GoalType =
  | "EMERGENCY_FUND"
  | "CAR"
  | "TRAVEL"
  | "HOUSE"
  | "MARRIAGE"
  | "BUSINESS"
  | "LAPTOP"
  | "EDUCATION"
  | "RETIREMENT"
  | "CUSTOM";

export type GoalStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";
export type PlannedExpenseStatus = "PLANNED" | "FUNDED" | "PAID" | "CANCELLED";

export type GoalProgress = {
  goal_id: string;
  currency: string;
  target_amount: string;
  manual_current_amount: string;
  contribution_amount: string;
  linked_balance_amount: string;
  current_amount: string;
  remaining_amount: string;
  progress_percent: string;
  required_monthly_contribution: string;
  planned_monthly_contribution: string;
  months_remaining: number;
  estimated_completion_date: string | null;
  is_on_track: boolean;
};

export type GoalAccount = {
  id: string;
  account_id: string;
  account: Account;
};

export type GoalContribution = {
  id: string;
  account_id: string | null;
  account: Account | null;
  contribution_date: string;
  amount: string;
  currency: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Goal = {
  id: string;
  name: string;
  goal_type: GoalType;
  target_amount: string;
  current_amount: string;
  currency: string;
  target_date: string;
  monthly_contribution: string;
  priority: number;
  status: GoalStatus;
  include_linked_balances: boolean;
  notes: string | null;
  linked_accounts: GoalAccount[];
  contributions: GoalContribution[];
  progress: GoalProgress;
  created_at: string;
  updated_at: string;
};

export type PlannedExpense = {
  id: string;
  name: string;
  expected_amount: string;
  saved_amount: string;
  remaining_amount: string;
  currency: string;
  expected_date: string;
  priority: number;
  linked_account_id: string | null;
  linked_account: Account | null;
  monthly_allocation: string;
  include_in_safe_to_spend: boolean;
  status: PlannedExpenseStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type EmergencyFund = {
  currency: string;
  target_amount: string;
  current_amount: string;
  linked_balance_amount: string;
  monthly_essential_expense: string;
  months_covered: string;
  progress_percent: string;
  goal: Goal | null;
};

export type GoalCreatePayload = {
  name: string;
  goal_type: GoalType;
  target_amount: string;
  current_amount: string;
  currency: string;
  target_date: string;
  monthly_contribution: string;
  priority: number;
  include_linked_balances: boolean;
  linked_account_ids: string[];
  notes?: string | null;
};

export type GoalContributionPayload = {
  amount: string;
  currency: string;
  contribution_date: string;
  account_id?: string | null;
  notes?: string | null;
};

export type PlannedExpenseCreatePayload = {
  name: string;
  expected_amount: string;
  saved_amount: string;
  currency: string;
  expected_date: string;
  priority: number;
  linked_account_id?: string | null;
  monthly_allocation: string;
  include_in_safe_to_spend: boolean;
  notes?: string | null;
};

export function createGoal(accessToken: string, payload: GoalCreatePayload) {
  return apiClient<Goal>("/goals", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listGoals(accessToken: string) {
  return apiClient<Goal[]>("/goals", {
    headers: bearerHeaders(accessToken),
  });
}

export function addGoalContribution(
  accessToken: string,
  goalId: string,
  payload: GoalContributionPayload,
) {
  return apiClient<Goal>(`/goals/${goalId}/contributions`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createPlannedExpense(
  accessToken: string,
  payload: PlannedExpenseCreatePayload,
) {
  return apiClient<PlannedExpense>("/planned-expenses", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listPlannedExpenses(accessToken: string) {
  return apiClient<PlannedExpense[]>("/planned-expenses", {
    headers: bearerHeaders(accessToken),
  });
}

export function getEmergencyFund(
  accessToken: string,
  monthlyEssentialExpense: string,
) {
  const searchParams = new URLSearchParams();
  if (Number(monthlyEssentialExpense) > 0) {
    searchParams.set("monthly_essential_expense", monthlyEssentialExpense);
  }
  const suffix = searchParams.toString() ? `?${searchParams.toString()}` : "";
  return apiClient<EmergencyFund>(`/emergency-fund${suffix}`, {
    headers: bearerHeaders(accessToken),
  });
}
