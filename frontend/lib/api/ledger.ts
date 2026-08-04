import type { Account } from "@/lib/api/accounts";
import { apiClient, bearerHeaders } from "@/lib/api/client";

export type TransactionStatus = "DRAFT" | "POSTED" | "REVERSED";
export type TransactionType =
  | "GENERAL"
  | "OPENING_BALANCE"
  | "ADJUSTMENT"
  | "REVERSAL";
export type EntrySide = "DEBIT" | "CREDIT";

export type TransactionEntry = {
  id: string;
  account_id: string;
  account: Account | null;
  side: EntrySide;
  amount: string;
  currency: string;
  memo: string | null;
  line_number: number;
  created_at: string;
};

export type LedgerTransaction = {
  id: string;
  transaction_date: string;
  description: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  reference: string | null;
  notes: string | null;
  posted_at: string | null;
  reversed_at: string | null;
  entries: TransactionEntry[];
  created_at: string;
  updated_at: string;
};

export type CreateLedgerTransactionPayload = {
  transaction_date: string;
  description: string;
  transaction_type: TransactionType;
  entries: Array<{
    account_id: string;
    side: EntrySide;
    amount: string;
    currency: string;
    memo?: string | null;
  }>;
};

export type AccountLedgerEntriesResponse = {
  account_id: string;
  entries: TransactionEntry[];
  running_balance: string;
};

export type LedgerTransactionListResponse = {
  transactions: LedgerTransaction[];
};

export type LedgerTransactionFilters = {
  accountId?: string;
  status?: TransactionStatus;
  limit?: number;
};

export function listLedgerTransactions(
  accessToken: string,
  filters: LedgerTransactionFilters = {},
) {
  const searchParams = new URLSearchParams();
  if (filters.accountId) searchParams.set("account_id", filters.accountId);
  if (filters.status) searchParams.set("transaction_status", filters.status);
  if (filters.limit) searchParams.set("limit", String(filters.limit));
  const query = searchParams.toString();
  return apiClient<LedgerTransactionListResponse>(
    `/ledger/transactions${query ? `?${query}` : ""}`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function createLedgerTransaction(
  accessToken: string,
  payload: CreateLedgerTransactionPayload,
) {
  return apiClient<LedgerTransaction>("/ledger/transactions", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function postLedgerTransaction(
  accessToken: string,
  transactionId: string,
) {
  return apiClient<LedgerTransaction>(
    `/ledger/transactions/${transactionId}/post`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function reverseLedgerTransaction(
  accessToken: string,
  transactionId: string,
) {
  return apiClient<LedgerTransaction>(
    `/ledger/transactions/${transactionId}/reverse`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function getAccountLedgerEntries(
  accessToken: string,
  accountId: string,
) {
  return apiClient<AccountLedgerEntriesResponse>(
    `/ledger/accounts/${accountId}/entries`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}
