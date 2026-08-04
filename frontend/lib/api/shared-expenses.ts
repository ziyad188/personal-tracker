import type { Account } from "@/lib/api/accounts";
import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { LedgerTransaction } from "@/lib/api/ledger";
import type { Contact } from "@/lib/api/people";
import type { Category, Merchant } from "@/lib/api/transactions";

export type SharedExpenseStatus = "OPEN" | "PARTIAL" | "SETTLED";

export type SharedExpenseParticipant = {
  id: string;
  shared_expense_id: string;
  contact_id: string;
  contact: Contact | null;
  receivable_account_id: string;
  share_amount: string;
  amount_reimbursed: string;
  remaining_amount: string;
  currency: string;
  status: SharedExpenseStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SharedExpense = {
  id: string;
  payer_account_id: string;
  transaction_id: string;
  category_id: string;
  category: Category | null;
  merchant_id: string | null;
  merchant: Merchant | null;
  total_amount: string;
  user_share_amount: string;
  participant_share_amount: string;
  amount_reimbursed: string;
  remaining_reimbursement_amount: string;
  currency: string;
  expense_date: string;
  description: string;
  status: SharedExpenseStatus;
  notes: string | null;
  participants: SharedExpenseParticipant[];
  created_at: string;
  updated_at: string;
};

export type Reimbursement = {
  id: string;
  shared_expense_id: string;
  participant_id: string;
  destination_account_id: string;
  transaction_id: string;
  amount: string;
  currency: string;
  paid_on: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SharedExpenseDetail = {
  shared_expense: SharedExpense;
  reimbursements: Reimbursement[];
  transaction: LedgerTransaction;
};

export function listSharedExpenses(accessToken: string) {
  return apiClient<SharedExpense[]>("/shared-expenses", {
    headers: bearerHeaders(accessToken),
  });
}

export function createSharedExpense(
  accessToken: string,
  payload: {
    payer_account_id: string;
    category_id: string;
    merchant_id?: string | null;
    total_amount: string;
    user_share_amount: string;
    currency: string;
    expense_date: string;
    description: string;
    participants: Array<{
      contact_id: string;
      share_amount: string;
      notes?: string | null;
    }>;
    notes?: string | null;
  },
) {
  return apiClient<SharedExpense>("/shared-expenses", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createReimbursement(
  accessToken: string,
  sharedExpenseId: string,
  payload: {
    participant_id: string;
    destination_account_id: string;
    amount: string;
    currency: string;
    paid_on: string;
    notes?: string | null;
  },
) {
  return apiClient<SharedExpense>(
    `/shared-expenses/${sharedExpenseId}/reimbursements`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );
}

export function getSharedExpense(accessToken: string, sharedExpenseId: string) {
  return apiClient<SharedExpenseDetail>(`/shared-expenses/${sharedExpenseId}`, {
    headers: bearerHeaders(accessToken),
  });
}

export function selectablePaymentAccounts(accounts: Account[]) {
  return accounts.filter(
    (account) =>
      account.account_type !== "CREDIT_CARD" &&
      account.account_type !== "RECEIVABLE" &&
      account.account_type !== "LIABILITY",
  );
}
