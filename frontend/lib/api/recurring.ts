import type { Account } from "@/lib/api/accounts";
import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { MoneyTransaction } from "@/lib/api/transactions";
import type { Category, Merchant } from "@/lib/api/transactions";

export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type RecurringMode = "REMINDER" | "AUTO_CREATE";
export type RecurringStatus = "ACTIVE" | "PAUSED" | "ENDED";
export type OccurrenceStatus = "UPCOMING" | "CREATED" | "SKIPPED" | "MISSED";
export type SubscriptionStatus = "ACTIVE" | "PAUSED" | "CANCELLED";
export type WorkflowTransactionType =
  | "INCOME"
  | "EXPENSE"
  | "TRANSFER"
  | "REFUND";

export type RecurringOccurrence = {
  id: string;
  recurring_transaction_id: string;
  scheduled_date: string;
  status: OccurrenceStatus;
  transaction_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type RecurringTransaction = {
  id: string;
  name: string;
  transaction_type: WorkflowTransactionType;
  mode: RecurringMode;
  status: RecurringStatus;
  frequency: RecurrenceFrequency;
  interval_count: number;
  start_date: string;
  end_date: string | null;
  next_due_date: string | null;
  source_account_id: string | null;
  source_account: Account | null;
  destination_account_id: string | null;
  destination_account: Account | null;
  category_id: string | null;
  category: Category | null;
  merchant_id: string | null;
  merchant: Merchant | null;
  amount: string;
  currency: string;
  description: string;
  notes: string | null;
  is_missed: boolean;
  occurrences: RecurringOccurrence[];
  created_at: string;
  updated_at: string;
};

export type GeneratedOccurrence = {
  occurrence: RecurringOccurrence;
  transaction: MoneyTransaction | null;
};

export type Subscription = {
  id: string;
  name: string;
  account_id: string;
  account: Account | null;
  category_id: string | null;
  category: Category | null;
  recurring_transaction_id: string | null;
  amount: string;
  currency: string;
  frequency: RecurrenceFrequency;
  annual_cost: string;
  started_on: string;
  next_due_date: string;
  status: SubscriptionStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export function createRecurringTransaction(
  accessToken: string,
  payload: {
    name: string;
    transaction_type: WorkflowTransactionType;
    mode: RecurringMode;
    frequency: RecurrenceFrequency;
    interval_count: number;
    start_date: string;
    end_date?: string | null;
    source_account_id?: string | null;
    destination_account_id?: string | null;
    category_id?: string | null;
    merchant_id?: string | null;
    amount: string;
    currency: string;
    description: string;
    notes?: string | null;
  },
) {
  return apiClient<RecurringTransaction>("/recurring-transactions", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listRecurringTransactions(accessToken: string) {
  return apiClient<RecurringTransaction[]>("/recurring-transactions", {
    headers: bearerHeaders(accessToken),
  });
}

export function generateDueOccurrences(accessToken: string) {
  return apiClient<GeneratedOccurrence[]>(
    "/recurring-transactions/generate-due",
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function pauseRecurringTransaction(
  accessToken: string,
  recurringId: string,
) {
  return apiClient<RecurringTransaction>(
    `/recurring-transactions/${recurringId}/pause`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function resumeRecurringTransaction(
  accessToken: string,
  recurringId: string,
) {
  return apiClient<RecurringTransaction>(
    `/recurring-transactions/${recurringId}/resume`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function skipRecurringTransaction(
  accessToken: string,
  recurringId: string,
) {
  return apiClient<RecurringTransaction>(
    `/recurring-transactions/${recurringId}/skip`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function createSubscription(
  accessToken: string,
  payload: {
    name: string;
    account_id: string;
    category_id?: string | null;
    amount: string;
    currency: string;
    frequency: RecurrenceFrequency;
    started_on: string;
    next_due_date: string;
    notes?: string | null;
  },
) {
  return apiClient<Subscription>("/subscriptions", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listSubscriptions(accessToken: string) {
  return apiClient<Subscription[]>("/subscriptions", {
    headers: bearerHeaders(accessToken),
  });
}
