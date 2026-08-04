import { apiClient, bearerHeaders } from "@/lib/api/client";

export type AccountType =
  | "BANK"
  | "CASH"
  | "WALLET"
  | "CREDIT_CARD"
  | "INVESTMENT"
  | "RECEIVABLE"
  | "LIABILITY"
  | "FIXED_DEPOSIT"
  | "RECURRING_DEPOSIT";

export type AccountStatus = "ACTIVE" | "ARCHIVED";

export type Institution = {
  id: string;
  name: string;
  website: string | null;
  color: string | null;
  icon: string | null;
};

export type Account = {
  id: string;
  institution_id: string | null;
  institution: Institution | null;
  name: string;
  account_type: AccountType;
  currency: string;
  current_balance: string;
  available_balance: string | null;
  account_number_last4: string | null;
  account_number_mask: string | null;
  branch: string | null;
  ifsc: string | null;
  minimum_balance: string | null;
  status: AccountStatus;
  notes: string | null;
  color: string | null;
  icon: string | null;
  include_in_net_worth: boolean;
  include_in_safe_to_spend: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AccountListSummary = {
  active_count: number;
  archived_count: number;
  net_worth_total: string;
  safe_to_spend_total: string;
  by_type: Partial<Record<AccountType, number>>;
};

export type AccountListResponse = {
  accounts: Account[];
  summary: AccountListSummary;
};

export type AccountCreatePayload = {
  name: string;
  account_type: AccountType;
  currency: string;
  institution_name?: string | null;
  current_balance: string;
  available_balance?: string | null;
  account_number?: string | null;
  include_in_net_worth: boolean;
  include_in_safe_to_spend: boolean;
};

export type AccountUpdatePayload = Partial<AccountCreatePayload>;

export function listAccounts(
  accessToken: string,
  includeArchived: boolean,
  accountType?: AccountType,
) {
  const searchParams = new URLSearchParams({
    include_archived: String(includeArchived),
  });
  if (accountType) {
    searchParams.set("account_type", accountType);
  }
  return apiClient<AccountListResponse>(
    `/accounts?${searchParams.toString()}`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function createAccount(
  accessToken: string,
  payload: AccountCreatePayload,
) {
  return apiClient<Account>("/accounts", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function updateAccount(
  accessToken: string,
  accountId: string,
  payload: AccountUpdatePayload,
) {
  return apiClient<Account>(`/accounts/${accountId}`, {
    method: "PATCH",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function archiveAccount(accessToken: string, accountId: string) {
  return apiClient<Account>(`/accounts/${accountId}/archive`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
  });
}
