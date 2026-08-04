import type { Account } from "@/lib/api/accounts";
import { apiClient, bearerHeaders } from "@/lib/api/client";
import type { MoneyTransaction } from "@/lib/api/transactions";

export type CardNetwork =
  | "VISA"
  | "MASTERCARD"
  | "AMEX"
  | "RUPAY"
  | "DISCOVER"
  | "OTHER";
export type CreditCardStatus = "ACTIVE" | "INACTIVE";
export type StatementStatus = "DRAFT" | "GENERATED" | "RECONCILED";
export type StatementPaymentStatus = "UNPAID" | "PARTIAL" | "PAID" | "OVERPAID";

export type CreditCard = {
  id: string;
  account_id: string;
  account: Account | null;
  name: string;
  institution_name: string | null;
  card_number_last4: string | null;
  card_number_mask: string | null;
  network: CardNetwork;
  credit_limit: string;
  billing_day: number;
  due_day: number;
  interest_rate: string | null;
  annual_fee: string | null;
  reward_points: string;
  cashback_balance: string;
  status: CreditCardStatus;
  default_payment_account_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type CreditCardSummary = {
  credit_card: CreditCard;
  currency: string;
  credit_limit: string;
  current_outstanding: string;
  available_limit: string;
  utilization_percent: string;
  is_overpaid: boolean;
};

export type CreditCardTransactionList = {
  transactions: MoneyTransaction[];
};

export type CreditCardStatement = {
  id: string;
  credit_card_id: string;
  statement_start_date: string;
  statement_end_date: string;
  due_date: string;
  statement_balance: string;
  minimum_due: string;
  total_due: string;
  amount_paid: string;
  status: StatementStatus;
  payment_status: StatementPaymentStatus;
  reconciled_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type CreditCardStatementTransaction = {
  id: string;
  transaction_id: string;
  amount: string;
  currency: string;
  transaction: MoneyTransaction;
};

export type CreditCardStatementDetail = {
  statement: CreditCardStatement;
  transactions: CreditCardStatementTransaction[];
  is_overdue: boolean;
  remaining_due: string;
};

export function listCreditCards(accessToken: string) {
  return apiClient<CreditCard[]>("/credit-cards", {
    headers: bearerHeaders(accessToken),
  });
}

export function createCreditCard(
  accessToken: string,
  payload: {
    name: string;
    institution_name?: string | null;
    card_number?: string | null;
    network: CardNetwork;
    credit_limit: string;
    currency: string;
    billing_day: number;
    due_day: number;
    default_payment_account_id?: string | null;
  },
) {
  return apiClient<CreditCard>("/credit-cards", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function getCreditCardSummary(accessToken: string, cardId: string) {
  return apiClient<CreditCardSummary>(`/credit-cards/${cardId}/summary`, {
    headers: bearerHeaders(accessToken),
  });
}

export function listCreditCardTransactions(
  accessToken: string,
  cardId: string,
) {
  return apiClient<CreditCardTransactionList>(
    `/credit-cards/${cardId}/transactions`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function createCardPurchase(
  accessToken: string,
  cardId: string,
  payload: {
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    category_id: string;
    merchant_id?: string | null;
  },
) {
  return apiClient<MoneyTransaction>(`/credit-cards/${cardId}/purchase`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createCardRefund(
  accessToken: string,
  cardId: string,
  payload: {
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    category_id?: string | null;
    merchant_id?: string | null;
  },
) {
  return apiClient<MoneyTransaction>(`/credit-cards/${cardId}/refund`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createCardPayment(
  accessToken: string,
  cardId: string,
  payload: {
    source_account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
  },
) {
  return apiClient<MoneyTransaction>(`/credit-cards/${cardId}/payment`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function createCreditCardStatement(
  accessToken: string,
  cardId: string,
  payload: {
    statement_start_date: string;
    statement_end_date: string;
    due_date: string;
    minimum_due: string;
    notes?: string | null;
  },
) {
  return apiClient<CreditCardStatement>(`/credit-cards/${cardId}/statements`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listCreditCardStatements(accessToken: string, cardId: string) {
  return apiClient<CreditCardStatement[]>(
    `/credit-cards/${cardId}/statements`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function getCreditCardStatement(
  accessToken: string,
  statementId: string,
) {
  return apiClient<CreditCardStatementDetail>(
    `/credit-card-statements/${statementId}`,
    {
      headers: bearerHeaders(accessToken),
    },
  );
}

export function generateCreditCardStatement(
  accessToken: string,
  statementId: string,
) {
  return apiClient<CreditCardStatementDetail>(
    `/credit-card-statements/${statementId}/generate`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function reconcileCreditCardStatement(
  accessToken: string,
  statementId: string,
) {
  return apiClient<CreditCardStatementDetail>(
    `/credit-card-statements/${statementId}/reconcile`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
    },
  );
}

export function payCreditCardStatement(
  accessToken: string,
  statementId: string,
  payload: {
    source_account_id: string;
    amount: string;
    currency: string;
    transaction_date: string;
    description: string;
    notes?: string | null;
  },
) {
  return apiClient<CreditCardStatementDetail>(
    `/credit-card-statements/${statementId}/payment`,
    {
      method: "POST",
      headers: bearerHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );
}
