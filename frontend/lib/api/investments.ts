import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { Account } from "@/lib/api/accounts";

export type InvestmentAssetType =
  | "MUTUAL_FUND"
  | "STOCK"
  | "ETF"
  | "BOND"
  | "CRYPTO"
  | "OTHER";

export type InvestmentTransactionType = "CONTRIBUTION" | "REDEMPTION";
export type SipFrequency = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
export type SipStatus = "ACTIVE" | "PAUSED" | "CANCELLED";
export type SipInstallmentStatus = "PLANNED" | "PAID" | "MISSED" | "SKIPPED";

export type InvestmentAccount = {
  id: string;
  account_id: string;
  account: Account;
  name: string;
  provider: string | null;
  currency: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type InvestmentAsset = {
  id: string;
  name: string;
  asset_type: InvestmentAssetType;
  symbol: string | null;
  isin: string | null;
  currency: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type InvestmentTransaction = {
  id: string;
  investment_account: InvestmentAccount;
  asset: InvestmentAsset;
  cash_account: Account;
  transaction_type: InvestmentTransactionType;
  transaction_date: string;
  amount: string;
  units: string;
  price_per_unit: string | null;
  fees: string;
  currency: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type InvestmentValuation = {
  id: string;
  investment_account: InvestmentAccount;
  asset: InvestmentAsset;
  valuation_date: string;
  units: string | null;
  price_per_unit: string | null;
  market_value: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type PortfolioHolding = {
  investment_account: InvestmentAccount;
  asset: InvestmentAsset;
  units: string;
  total_contributed: string;
  total_redeemed: string;
  net_invested: string;
  current_value: string;
  profit_loss: string;
  latest_valuation: InvestmentValuation | null;
};

export type PortfolioSummary = {
  currency: string;
  total_contributed: string;
  total_redeemed: string;
  total_invested: string;
  current_value: string;
  profit_loss: string;
  holdings: PortfolioHolding[];
};

export type SipInstallment = {
  id: string;
  investment_transaction_id: string | null;
  due_date: string;
  paid_on: string | null;
  amount: string;
  units: string | null;
  price_per_unit: string | null;
  status: SipInstallmentStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SipPlan = {
  id: string;
  name: string;
  investment_account: InvestmentAccount;
  asset: InvestmentAsset;
  source_account: Account;
  amount: string;
  currency: string;
  frequency: SipFrequency;
  start_date: string;
  next_due_date: string;
  end_date: string | null;
  status: SipStatus;
  notes: string | null;
  installments: SipInstallment[];
  created_at: string;
  updated_at: string;
};

export type InvestmentAccountCreatePayload = {
  name: string;
  provider?: string | null;
  currency: string;
  notes?: string | null;
};

export type InvestmentAssetCreatePayload = {
  name: string;
  asset_type: InvestmentAssetType;
  symbol?: string | null;
  isin?: string | null;
  currency: string;
  notes?: string | null;
};

export type ContributionPayload = {
  investment_account_id: string;
  asset_id: string;
  source_account_id: string;
  amount: string;
  units: string;
  price_per_unit?: string | null;
  fees?: string;
  currency: string;
  transaction_date: string;
  notes?: string | null;
};

export type RedemptionPayload = {
  investment_account_id: string;
  asset_id: string;
  destination_account_id: string;
  amount: string;
  units: string;
  price_per_unit?: string | null;
  fees?: string;
  currency: string;
  transaction_date: string;
  notes?: string | null;
};

export type ValuationPayload = {
  investment_account_id: string;
  asset_id: string;
  valuation_date: string;
  units?: string | null;
  price_per_unit?: string | null;
  market_value?: string | null;
  notes?: string | null;
};

export type SipCreatePayload = {
  name: string;
  investment_account_id: string;
  asset_id: string;
  source_account_id: string;
  amount: string;
  currency: string;
  frequency: SipFrequency;
  start_date: string;
  next_due_date: string;
  end_date?: string | null;
  notes?: string | null;
};

export type SipInstallmentPayload = {
  due_date: string;
  paid_on?: string | null;
  amount?: string | null;
  units?: string | null;
  price_per_unit?: string | null;
  status: SipInstallmentStatus;
  notes?: string | null;
};

export function listInvestmentAccounts(accessToken: string) {
  return apiClient<InvestmentAccount[]>("/investments/accounts", {
    headers: bearerHeaders(accessToken),
  });
}

export function createInvestmentAccount(
  accessToken: string,
  payload: InvestmentAccountCreatePayload,
) {
  return apiClient<InvestmentAccount>("/investments/accounts", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listInvestmentAssets(accessToken: string) {
  return apiClient<InvestmentAsset[]>("/investments/assets", {
    headers: bearerHeaders(accessToken),
  });
}

export function createInvestmentAsset(
  accessToken: string,
  payload: InvestmentAssetCreatePayload,
) {
  return apiClient<InvestmentAsset>("/investments/assets", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createContribution(
  accessToken: string,
  payload: ContributionPayload,
) {
  return apiClient<InvestmentTransaction>("/investments/contributions", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createRedemption(
  accessToken: string,
  payload: RedemptionPayload,
) {
  return apiClient<InvestmentTransaction>("/investments/redemptions", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createValuation(
  accessToken: string,
  payload: ValuationPayload,
) {
  return apiClient<InvestmentValuation>("/investments/valuations", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function getPortfolio(accessToken: string) {
  return apiClient<PortfolioSummary>("/investments/portfolio", {
    headers: bearerHeaders(accessToken),
  });
}

export function listSips(accessToken: string) {
  return apiClient<SipPlan[]>("/sips", {
    headers: bearerHeaders(accessToken),
  });
}

export function createSip(accessToken: string, payload: SipCreatePayload) {
  return apiClient<SipPlan>("/sips", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function addSipInstallment(
  accessToken: string,
  sipId: string,
  payload: SipInstallmentPayload,
) {
  return apiClient<SipPlan>(`/sips/${sipId}/installments`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}
