import type { LedgerTransaction } from "@/lib/api/ledger";
import { apiClient, bearerHeaders } from "@/lib/api/client";

export type ContactStatus = "ACTIVE" | "INACTIVE";
export type PeopleLedgerStatus = "OPEN" | "PARTIAL" | "PAID" | "WRITTEN_OFF";

export type Contact = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: ContactStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Receivable = {
  id: string;
  contact_id: string;
  contact: Contact | null;
  account_id: string;
  source_account_id: string;
  transaction_id: string;
  principal_amount: string;
  amount_repaid: string;
  amount_written_off: string;
  remaining_amount: string;
  currency: string;
  lent_on: string;
  due_date: string | null;
  status: PeopleLedgerStatus;
  is_overdue: boolean;
  description: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type ReceivableRepayment = {
  id: string;
  receivable_id: string;
  destination_account_id: string;
  transaction_id: string;
  amount: string;
  currency: string;
  paid_on: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type ReceivableDetail = {
  receivable: Receivable;
  repayments: ReceivableRepayment[];
  transaction: LedgerTransaction;
};

export type Borrowing = {
  id: string;
  contact_id: string;
  contact: Contact | null;
  account_id: string;
  destination_account_id: string;
  transaction_id: string;
  principal_amount: string;
  amount_repaid: string;
  remaining_amount: string;
  currency: string;
  borrowed_on: string;
  due_date: string | null;
  status: PeopleLedgerStatus;
  is_overdue: boolean;
  description: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type BorrowingRepayment = {
  id: string;
  borrowing_id: string;
  source_account_id: string;
  transaction_id: string;
  amount: string;
  currency: string;
  paid_on: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type BorrowingDetail = {
  borrowing: Borrowing;
  repayments: BorrowingRepayment[];
  transaction: LedgerTransaction;
};

export type ContactLedger = {
  contact: Contact;
  receivables: Receivable[];
  borrowings: Borrowing[];
  total_receivable: string;
  total_borrowed: string;
  net_position: string;
  currency: string | null;
};

export function listContacts(accessToken: string) {
  return apiClient<Contact[]>("/contacts", {
    headers: bearerHeaders(accessToken),
  });
}

export function createContact(
  accessToken: string,
  payload: {
    name: string;
    email?: string | null;
    phone?: string | null;
    notes?: string | null;
  },
) {
  return apiClient<Contact>("/contacts", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function deactivateContact(accessToken: string, contactId: string) {
  return apiClient<Contact>(`/contacts/${contactId}`, {
    method: "DELETE",
    headers: bearerHeaders(accessToken),
  });
}

export function getContactLedger(accessToken: string, contactId: string) {
  return apiClient<ContactLedger>(`/contacts/${contactId}/ledger`, {
    headers: bearerHeaders(accessToken),
  });
}

export function listReceivables(accessToken: string) {
  return apiClient<Receivable[]>("/receivables", {
    headers: bearerHeaders(accessToken),
  });
}

export function createReceivable(
  accessToken: string,
  payload: {
    contact_id: string;
    source_account_id: string;
    amount: string;
    currency: string;
    lent_on: string;
    due_date?: string | null;
    description: string;
    notes?: string | null;
  },
) {
  return apiClient<Receivable>("/receivables", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function repayReceivable(
  accessToken: string,
  receivableId: string,
  payload: {
    destination_account_id: string;
    amount: string;
    currency: string;
    paid_on: string;
    notes?: string | null;
  },
) {
  return apiClient<Receivable>(`/receivables/${receivableId}/repayments`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function writeOffReceivable(
  accessToken: string,
  receivableId: string,
  payload: {
    amount?: string | null;
    written_off_on: string;
    notes?: string | null;
  },
) {
  return apiClient<Receivable>(`/receivables/${receivableId}/write-off`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function listBorrowings(accessToken: string) {
  return apiClient<Borrowing[]>("/borrowings", {
    headers: bearerHeaders(accessToken),
  });
}

export function createBorrowing(
  accessToken: string,
  payload: {
    contact_id: string;
    destination_account_id: string;
    amount: string;
    currency: string;
    borrowed_on: string;
    due_date?: string | null;
    description: string;
    notes?: string | null;
  },
) {
  return apiClient<Borrowing>("/borrowings", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function repayBorrowing(
  accessToken: string,
  borrowingId: string,
  payload: {
    source_account_id: string;
    amount: string;
    currency: string;
    paid_on: string;
    notes?: string | null;
  },
) {
  return apiClient<Borrowing>(`/borrowings/${borrowingId}/repayments`, {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}
