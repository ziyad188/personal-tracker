import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { LedgerTransaction } from "@/lib/api/ledger";

export type CategoryType = "INCOME" | "EXPENSE";
export type WorkflowTransactionType =
  | "INCOME"
  | "EXPENSE"
  | "TRANSFER"
  | "REFUND";

export type Category = {
  id: string;
  name: string;
  category_type: CategoryType;
  color: string | null;
  icon: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Merchant = {
  id: string;
  name: string;
  website: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type TransactionSplit = {
  id: string;
  category: Category | null;
  merchant: Merchant | null;
  split_type: WorkflowTransactionType;
  amount: string;
  currency: string;
  notes: string | null;
};

export type MoneyTransaction = {
  transaction: LedgerTransaction;
  splits: TransactionSplit[];
  tags: string[];
};

export type TransactionListResponse = {
  transactions: MoneyTransaction[];
};

export type TransactionFilters = {
  transactionType?: WorkflowTransactionType;
  categoryId?: string;
  search?: string;
};

export function listCategories(
  accessToken: string,
  categoryType?: CategoryType,
) {
  const searchParams = new URLSearchParams();
  if (categoryType) searchParams.set("category_type", categoryType);
  const query = searchParams.toString();
  return apiClient<Category[]>(`/categories${query ? `?${query}` : ""}`, {
    headers: bearerHeaders(accessToken),
  });
}

export function createCategory(
  accessToken: string,
  payload: { name: string; category_type: CategoryType },
) {
  return apiClient<Category>("/categories", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listMerchants(accessToken: string) {
  return apiClient<Merchant[]>("/merchants", {
    headers: bearerHeaders(accessToken),
  });
}

export function createMerchant(accessToken: string, payload: { name: string }) {
  return apiClient<Merchant>("/merchants", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createIncome(
  accessToken: string,
  payload: {
    account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    category_id?: string | null;
    merchant_id?: string | null;
    tags?: string[];
  },
) {
  return apiClient<MoneyTransaction>("/transactions/income", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createExpense(
  accessToken: string,
  payload: {
    account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    category_id: string;
    merchant_id?: string | null;
    tags?: string[];
  },
) {
  return apiClient<MoneyTransaction>("/transactions/expense", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createTransfer(
  accessToken: string,
  payload: {
    source_account_id: string;
    destination_account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    tags?: string[];
  },
) {
  return apiClient<MoneyTransaction>("/transactions/transfer", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createRefund(
  accessToken: string,
  payload: {
    account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    category_id?: string | null;
    merchant_id?: string | null;
    tags?: string[];
  },
) {
  return apiClient<MoneyTransaction>("/transactions/refund", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listMoneyTransactions(
  accessToken: string,
  filters: TransactionFilters = {},
) {
  const searchParams = new URLSearchParams();
  if (filters.transactionType) {
    searchParams.set("transaction_type", filters.transactionType);
  }
  if (filters.categoryId) {
    searchParams.set("category_id", filters.categoryId);
  }
  if (filters.search) {
    searchParams.set("search", filters.search);
  }
  const query = searchParams.toString();
  return apiClient<TransactionListResponse>(
    `/transactions${query ? `?${query}` : ""}`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function reverseMoneyTransaction(
  accessToken: string,
  transactionId: string,
) {
  return apiClient<MoneyTransaction>(`/transactions/${transactionId}/reverse`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
  });
}
