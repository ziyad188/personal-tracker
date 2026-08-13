"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  HandCoins,
  IndianRupee,
  Loader2,
  Plus,
  ReceiptText,
  Search,
  Send,
  Trash2,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useSettings } from "@/components/providers/settings-provider";
import { useToast } from "@/components/providers/toast-provider";
import { getErrorMessage } from "@/lib/api/error";
import { listAccounts, type Account } from "@/lib/api/accounts";
import {
  createBorrowing,
  createContact,
  createReceivable,
  deactivateContact,
  getContactLedger,
  listBorrowings,
  listContacts,
  listReceivables,
  repayBorrowing,
  repayReceivable,
  writeOffReceivable,
  type Borrowing,
  type Contact,
  type ContactLedger,
  type Receivable,
} from "@/lib/api/people";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);

const modes: Array<{
  value: PeopleMode;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "LEND", label: "Lend", icon: ArrowUpRight },
  { value: "BORROW", label: "Borrow", icon: ArrowDownLeft },
];

type PeopleMode = "LEND" | "BORROW";
type PanelMode = "overview" | "contact" | "record" | "repayment";
type RepaymentKind = "RECEIVABLE" | "BORROWING";

export function PeoplePanel() {
  const confirm = useConfirm();
  const toast = useToast();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [borrowings, setBorrowings] = useState<Borrowing[]>([]);
  const [ledger, setLedger] = useState<ContactLedger | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    null,
  );
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [mode, setMode] = useState<PeopleMode>("LEND");
  const [repaymentKind, setRepaymentKind] =
    useState<RepaymentKind>("RECEIVABLE");
  const [query, setQuery] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [currency, setCurrency] = useState("INR");
  const [activityDate, setActivityDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [selectedReceivableId, setSelectedReceivableId] = useState("");
  const [selectedBorrowingId, setSelectedBorrowingId] = useState("");
  const [repaymentAmount, setRepaymentAmount] = useState("0.00");
  const [repaymentDate, setRepaymentDate] = useState(today);
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectedContact = useMemo(
    () =>
      contacts.find((contact) => contact.id === selectedContactId) ??
      contacts[0] ??
      null,
    [contacts, selectedContactId],
  );

  const moneyAccounts = useMemo(
    () =>
      accounts.filter(
        (account) =>
          account.account_type !== "CREDIT_CARD" &&
          account.account_type !== "RECEIVABLE" &&
          account.account_type !== "LIABILITY",
      ),
    [accounts],
  );

  const filteredContacts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return contacts;
    return contacts.filter((contact) =>
      [
        contact.name,
        contact.email ?? "",
        contact.phone ?? "",
        contact.status,
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [contacts, query]);

  const selectedReceivables = ledger?.receivables ?? [];
  const selectedBorrowings = ledger?.borrowings ?? [];
  const openReceivables = receivables.filter(
    (item) => item.status !== "PAID" && item.status !== "WRITTEN_OFF",
  );
  const openBorrowings = borrowings.filter((item) => item.status !== "PAID");
  const selectedOpenReceivables = selectedReceivables.filter(
    (item) => item.status !== "PAID" && item.status !== "WRITTEN_OFF",
  );
  const selectedOpenBorrowings = selectedBorrowings.filter(
    (item) => item.status !== "PAID",
  );

  const portfolioTotals = useMemo(() => {
    return {
      borrowed: borrowings.reduce(
        (total, item) => total + Number(item.remaining_amount),
        0,
      ),
      overdue:
        receivables.filter((item) => item.is_overdue).length +
        borrowings.filter((item) => item.is_overdue).length,
      receivable: receivables.reduce(
        (total, item) => total + Number(item.remaining_amount),
        0,
      ),
    };
  }, [borrowings, receivables]);

  const netPosition =
    Number(ledger?.total_receivable ?? 0) - Number(ledger?.total_borrowed ?? 0);

  useEffect(() => {
    void loadWorkspace();
  }, []);

  useEffect(() => {
    if (selectedContact?.id) {
      void loadLedger(selectedContact.id);
    }
  }, [selectedContact?.id]);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage people ledger.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [
      contactsResponse,
      accountsResponse,
      receivablesResponse,
      borrowingsResponse,
    ] = await Promise.all([
      listContacts(accessToken).catch(() => null),
      listAccounts(accessToken, false).catch(() => null),
      listReceivables(accessToken).catch(() => null),
      listBorrowings(accessToken).catch(() => null),
    ]);

    if (contactsResponse?.data) {
      const contactData = contactsResponse.data;
      setContacts(contactData);
      setSelectedContactId((currentId) =>
        contactData.some((contact) => contact.id === currentId)
          ? currentId
          : (contactData[0]?.id ?? null),
      );
      if (contactData.length === 0) setLedger(null);
    } else {
      setError("Unable to load contacts.");
    }

    if (accountsResponse?.data) {
      const accountData = accountsResponse.data.accounts;
      const firstAccount =
        accountData.find(
          (account) =>
            account.account_type !== "CREDIT_CARD" &&
            account.account_type !== "RECEIVABLE" &&
            account.account_type !== "LIABILITY",
        ) ?? null;
      setAccounts(accountData);
      setAccountId((currentId) =>
        accountData.some((account) => account.id === currentId)
          ? currentId
          : (firstAccount?.id ?? ""),
      );
      setCurrency(
        (currentCurrency) => firstAccount?.currency ?? currentCurrency,
      );
    }

    if (receivablesResponse?.data) {
      const receivableData = receivablesResponse.data;
      setReceivables(receivableData);
      setSelectedReceivableId((currentId) =>
        receivableData.some((item) => item.id === currentId)
          ? currentId
          : (receivableData[0]?.id ?? ""),
      );
    }

    if (borrowingsResponse?.data) {
      const borrowingData = borrowingsResponse.data;
      setBorrowings(borrowingData);
      setSelectedBorrowingId((currentId) =>
        borrowingData.some((item) => item.id === currentId)
          ? currentId
          : (borrowingData[0]?.id ?? ""),
      );
    }

    setLoading(false);
  }

  async function loadLedger(contactId: string) {
    const accessToken = getAccessToken();
    if (!accessToken) return;

    const response = await getContactLedger(accessToken, contactId).catch(
      () => null,
    );
    if (response?.data) {
      const ledgerData = response.data;
      setLedger(ledgerData);
      const firstReceivable =
        ledgerData.receivables.find(
          (item) => item.status !== "PAID" && item.status !== "WRITTEN_OFF",
        ) ?? ledgerData.receivables[0];
      const firstBorrowing =
        ledgerData.borrowings.find((item) => item.status !== "PAID") ??
        ledgerData.borrowings[0];
      setSelectedReceivableId((currentId) =>
        ledgerData.receivables.some((item) => item.id === currentId)
          ? currentId
          : (firstReceivable?.id ?? ""),
      );
      setSelectedBorrowingId((currentId) =>
        ledgerData.borrowings.some((item) => item.id === currentId)
          ? currentId
          : (firstBorrowing?.id ?? ""),
      );
    }
  }

  async function refreshAfterChange(contactId = selectedContact?.id) {
    await loadWorkspace();
    if (contactId) await loadLedger(contactId);
  }

  function handleAccountChange(value: string) {
    setAccountId(value);
    const selectedAccount = moneyAccounts.find(
      (account) => account.id === value,
    );
    if (selectedAccount?.currency) setCurrency(selectedAccount.currency);
  }

  async function handleCreateContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to create contacts.");
      return;
    }
    if (!contactName.trim()) {
      setError("Contact name is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createContact(accessToken, {
      name: contactName.trim(),
      email: contactEmail || null,
      phone: contactPhone || null,
    }).catch(() => null);

    if (response?.data) {
      setStatus("Contact created.");
      setContactName("");
      setContactEmail("");
      setContactPhone("");
      setSelectedContactId(response.data.id);
      setPanelMode("overview");
      await refreshAfterChange(response.data.id);
    } else {
      setError("Unable to create contact.");
    }
    setSubmitting(false);
  }

  async function handleCreateRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !selectedContact || !accountId) {
      setError("Select a contact and account first.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const basePayload = {
      contact_id: selectedContact.id,
      amount,
      currency,
      due_date: dueDate || null,
      description: description.trim(),
    };
    const response =
      mode === "LEND"
        ? await createReceivable(accessToken, {
            ...basePayload,
            source_account_id: accountId,
            lent_on: activityDate,
          }).catch(() => null)
        : await createBorrowing(accessToken, {
            ...basePayload,
            destination_account_id: accountId,
            borrowed_on: activityDate,
          }).catch(() => null);

    if (response?.data) {
      setStatus(mode === "LEND" ? "Receivable posted." : "Borrowing posted.");
      setDescription("");
      setAmount("0.00");
      setPanelMode("overview");
      await refreshAfterChange(selectedContact.id);
    } else {
      setError("Unable to post people ledger record.");
    }
    setSubmitting(false);
  }

  async function handleRepayment(kind: RepaymentKind) {
    const accessToken = getAccessToken();
    const selectedId =
      kind === "RECEIVABLE" ? selectedReceivableId : selectedBorrowingId;
    if (!accessToken || !accountId || !selectedId) {
      setError("Select a record and account first.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response =
      kind === "RECEIVABLE"
        ? await repayReceivable(accessToken, selectedId, {
            destination_account_id: accountId,
            amount: repaymentAmount,
            currency,
            paid_on: repaymentDate,
          }).catch(() => null)
        : await repayBorrowing(accessToken, selectedId, {
            source_account_id: accountId,
            amount: repaymentAmount,
            currency,
            paid_on: repaymentDate,
          }).catch(() => null);

    if (response?.data) {
      setStatus("Repayment posted.");
      setRepaymentAmount("0.00");
      await refreshAfterChange(response.data.contact_id);
    } else {
      setError("Unable to post repayment.");
    }
    setSubmitting(false);
  }

  async function handleWriteOff() {
    const accessToken = getAccessToken();
    if (!accessToken || !selectedReceivableId) {
      setError("Select a receivable first.");
      return;
    }

    const confirmed = await confirm({
      title: "Write off this receivable?",
      description: writeOffAmount
        ? `This marks ${writeOffAmount} as written off and cannot be undone.`
        : "This marks the remaining balance as written off and cannot be undone.",
      confirmLabel: "Write off",
      destructive: true,
    });
    if (!confirmed) return;

    setSubmitting(true);
    setError("");
    setStatus("");
    let lastError: unknown = null;
    const response = await writeOffReceivable(
      accessToken,
      selectedReceivableId,
      {
        amount: writeOffAmount || null,
        written_off_on: repaymentDate,
      },
    ).catch((err) => {
      lastError = err;
      return null;
    });

    if (response?.data) {
      toast.success("Receivable written off.");
      setWriteOffAmount("");
      await refreshAfterChange(response.data.contact_id);
    } else {
      toast.error(
        getErrorMessage(lastError, "Unable to write off receivable."),
      );
    }
    setSubmitting(false);
  }

  async function handleDeactivateContact() {
    const accessToken = getAccessToken();
    if (!accessToken || !selectedContact) return;

    const confirmed = await confirm({
      title: `Deactivate "${selectedContact.name}"?`,
      description:
        "They'll be hidden from active contact lists. Existing records stay intact.",
      confirmLabel: "Deactivate",
      destructive: true,
    });
    if (!confirmed) return;

    setDeactivating(true);
    setError("");
    setStatus("");
    let lastError: unknown = null;
    const response = await deactivateContact(
      accessToken,
      selectedContact.id,
    ).catch((err) => {
      lastError = err;
      return null;
    });

    if (response?.data) {
      toast.success(`${selectedContact.name} deactivated.`);
      await refreshAfterChange();
    } else {
      toast.error(getErrorMessage(lastError, "Unable to deactivate contact."));
    }
    setDeactivating(false);
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6">
        <PanelSkeleton />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-5">
      <section className="min-w-0 overflow-hidden rounded-lg border border-[#2b3a33] bg-[#17211c]">
        <div className="grid gap-6 p-5 lg:grid-cols-[1.25fr_0.75fr] lg:p-7">
          <div className="grid min-w-0 content-between gap-8">
            <div>
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-[#d6ff63] text-[#101512]">
                <UsersRound className="h-5 w-5" />
              </div>
              <h1 className="max-w-3xl text-3xl font-bold tracking-normal text-[#f7fbf5] sm:text-4xl">
                People ledger
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#9eb1a5]">
                Track money you lent, money you borrowed, repayments, and
                overdue dues by contact.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric
                icon={HandCoins}
                label="Receivable"
                value={formatMoney(String(portfolioTotals.receivable))}
              />
              <Metric
                icon={ReceiptText}
                label="Borrowed"
                value={formatMoney(String(portfolioTotals.borrowed))}
              />
              <Metric
                icon={UserRound}
                label="Contacts"
                value={String(contacts.length).padStart(2, "0")}
              />
            </div>
          </div>
          <div className="grid min-w-0 content-between gap-5 rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
            <div className="flex min-w-0 items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase text-[#9eb1a5]">
                  Selected person net
                </p>
                <p
                  className={cn(
                    "mt-2 text-3xl font-bold",
                    netPosition < 0 ? "text-[#ffb19d]" : "text-[#d6ff63]",
                  )}
                >
                  {formatMoney(
                    ledger?.net_position ?? "0.00",
                    ledger?.currency ?? undefined,
                  )}
                </p>
              </div>
              <Badge className="bg-[#ff7a59] text-[#101512]">
                {portfolioTotals.overdue} overdue
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <HeroStat
                label="They owe"
                value={formatMoney(
                  ledger?.total_receivable ?? "0.00",
                  ledger?.currency ?? undefined,
                )}
              />
              <HeroStat
                label="You owe"
                value={formatMoney(
                  ledger?.total_borrowed ?? "0.00",
                  ledger?.currency ?? undefined,
                )}
              />
            </div>
            <BalanceBar
              borrowed={Number(ledger?.total_borrowed ?? 0)}
              receivable={Number(ledger?.total_receivable ?? 0)}
            />
          </div>
        </div>
      </section>

      {error ? (
        <Notice tone="error" onDismiss={() => setError("")}>
          {error}
        </Notice>
      ) : null}
      {status ? (
        <Notice tone="success" onDismiss={() => setStatus("")}>
          {status}
        </Notice>
      ) : null}

      <section className="grid min-w-0 gap-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-4">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#f7fbf5]">People</h2>
              <p className="text-sm text-[#9eb1a5]">
                Search and select a contact ledger.
              </p>
            </div>
            <IconButton
              label="Add contact"
              onClick={() => setPanelMode("contact")}
            >
              <Plus className="h-4 w-4" />
            </IconButton>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9eb1a5]" />
            <Input
              className="h-11 border-[#304039] bg-[#17211c] pl-9 text-[#f7fbf5] placeholder:text-[#6d7f74]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email, phone"
              value={query}
            />
          </div>

          {filteredContacts.length === 0 ? (
            <EmptyState>
              <UserRound className="mx-auto h-7 w-7 text-[#d6ff63]" />
              <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                No people found.
              </p>
              <Button
                className="mt-4 bg-[#d6ff63] text-[#101512]"
                onClick={() => setPanelMode("contact")}
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add contact
              </Button>
            </EmptyState>
          ) : (
            <div className="grid gap-3">
              {filteredContacts.map((contact) => (
                <ContactRow
                  contact={contact}
                  isSelected={contact.id === selectedContact?.id}
                  key={contact.id}
                  ledger={contact.id === ledger?.contact.id ? ledger : null}
                  onClick={() => {
                    setSelectedContactId(contact.id);
                    setPanelMode("overview");
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-5">
          {selectedContact ? (
            <>
              <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
                <div className="relative min-h-56 p-5">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(214,255,99,0.16),transparent_35%),radial-gradient(circle_at_90%_10%,rgba(255,122,89,0.18),transparent_32%)]" />
                  <div className="relative grid min-h-48 content-between gap-8">
                    <div className="flex min-w-0 items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase text-[#d6ff63]">
                          {selectedContact.status}
                        </p>
                        <h2 className="mt-2 break-words text-2xl font-bold text-[#f7fbf5]">
                          {selectedContact.name}
                        </h2>
                        <p className="mt-1 truncate text-sm text-[#9eb1a5]">
                          {selectedContact.email ??
                            selectedContact.phone ??
                            "No contact detail"}
                        </p>
                      </div>
                      <Badge className="bg-[#253229] text-[#d6ff63]">
                        {selectedReceivables.length + selectedBorrowings.length}{" "}
                        records
                      </Badge>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <CardFact
                        label="They owe"
                        value={formatMoney(
                          ledger?.total_receivable ?? "0.00",
                          ledger?.currency ?? undefined,
                        )}
                      />
                      <CardFact
                        label="You owe"
                        value={formatMoney(
                          ledger?.total_borrowed ?? "0.00",
                          ledger?.currency ?? undefined,
                        )}
                      />
                      <CardFact
                        label="Net"
                        value={formatMoney(
                          ledger?.net_position ?? "0.00",
                          ledger?.currency ?? undefined,
                        )}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="bg-[#d6ff63] text-[#101512]"
                        onClick={() => setPanelMode("record")}
                        type="button"
                      >
                        <Send className="h-4 w-4" />
                        Add record
                      </Button>
                      <Button
                        className="bg-[#253229] text-[#d6ff63]"
                        onClick={() => setPanelMode("repayment")}
                        type="button"
                      >
                        <ReceiptText className="h-4 w-4" />
                        Settle
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {selectedContact || panelMode === "contact" ? (
            <ActionPanel
              accountId={accountId}
              activityDate={activityDate}
              amount={amount}
              contactEmail={contactEmail}
              contactName={contactName}
              contactPhone={contactPhone}
              deactivating={deactivating}
              description={description}
              dueDate={dueDate}
              ledger={ledger}
              mode={mode}
              moneyAccounts={moneyAccounts}
              openBorrowings={selectedOpenBorrowings}
              openReceivables={selectedOpenReceivables}
              panelMode={panelMode}
              repaymentAmount={repaymentAmount}
              repaymentDate={repaymentDate}
              repaymentKind={repaymentKind}
              selectedBorrowingId={selectedBorrowingId}
              selectedBorrowings={selectedBorrowings}
              selectedContact={selectedContact}
              selectedReceivableId={selectedReceivableId}
              selectedReceivables={selectedReceivables}
              setActivityDate={setActivityDate}
              setAmount={setAmount}
              setContactEmail={setContactEmail}
              setContactName={setContactName}
              setContactPhone={setContactPhone}
              setDescription={setDescription}
              setDueDate={setDueDate}
              setMode={setMode}
              setPanelMode={setPanelMode}
              setRepaymentAmount={setRepaymentAmount}
              setRepaymentDate={setRepaymentDate}
              setRepaymentKind={setRepaymentKind}
              setSelectedBorrowingId={setSelectedBorrowingId}
              setSelectedReceivableId={setSelectedReceivableId}
              setWriteOffAmount={setWriteOffAmount}
              submitting={submitting}
              writeOffAmount={writeOffAmount}
              onAccountChange={handleAccountChange}
              onCreateContact={handleCreateContact}
              onCreateRecord={handleCreateRecord}
              onDeactivateContact={handleDeactivateContact}
              onRepayment={handleRepayment}
              onWriteOff={handleWriteOff}
            />
          ) : (
            <EmptyState>
              <UserRound className="mx-auto h-7 w-7 text-[#d6ff63]" />
              <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                Add a contact to start a people ledger.
              </p>
              <Button
                className="mt-4 bg-[#d6ff63] text-[#101512]"
                onClick={() => setPanelMode("contact")}
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add person
              </Button>
            </EmptyState>
          )}
        </div>
      </section>
    </div>
  );
}

function ActionPanel({
  accountId,
  activityDate,
  amount,
  contactEmail,
  contactName,
  contactPhone,
  deactivating,
  description,
  dueDate,
  ledger,
  mode,
  moneyAccounts,
  openBorrowings,
  openReceivables,
  panelMode,
  repaymentAmount,
  repaymentDate,
  repaymentKind,
  selectedBorrowingId,
  selectedBorrowings,
  selectedContact,
  selectedReceivableId,
  selectedReceivables,
  setActivityDate,
  setAmount,
  setContactEmail,
  setContactName,
  setContactPhone,
  setDescription,
  setDueDate,
  setMode,
  setPanelMode,
  setRepaymentAmount,
  setRepaymentDate,
  setRepaymentKind,
  setSelectedBorrowingId,
  setSelectedReceivableId,
  setWriteOffAmount,
  submitting,
  writeOffAmount,
  onAccountChange,
  onCreateContact,
  onCreateRecord,
  onDeactivateContact,
  onRepayment,
  onWriteOff,
}: ActionPanelProps) {
  const repaymentRecords =
    repaymentKind === "RECEIVABLE" ? openReceivables : openBorrowings;

  return (
    <div className="grid min-w-0 content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#f7fbf5]">
            {getPanelTitle(panelMode)}
          </h2>
          <p className="text-sm text-[#9eb1a5]">
            {getPanelDescription(panelMode)}
          </p>
        </div>
        <Button
          className="bg-[#d6ff63] text-[#101512]"
          onClick={() => setPanelMode("contact")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          Add person
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <ModeButton
          icon={UsersRound}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={UserRound}
          isActive={panelMode === "contact"}
          label="Add"
          onClick={() => setPanelMode("contact")}
        />
        <ModeButton
          icon={Send}
          isActive={panelMode === "record"}
          label="Record"
          onClick={() => setPanelMode("record")}
        />
        <ModeButton
          icon={ReceiptText}
          isActive={panelMode === "repayment"}
          label="Settle"
          onClick={() => setPanelMode("repayment")}
        />
      </div>

      {panelMode === "contact" ? (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onCreateContact}>
          <DarkLabel>
            Name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setContactName(event.target.value)}
              value={contactName}
            />
          </DarkLabel>
          <DarkLabel>
            Email
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setContactEmail(event.target.value)}
              type="email"
              value={contactEmail}
            />
          </DarkLabel>
          <DarkLabel>
            Phone
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setContactPhone(event.target.value)}
              value={contactPhone}
            />
          </DarkLabel>
          <Button
            className="bg-[#d6ff63] text-[#101512] md:col-span-2"
            disabled={submitting}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Create contact
          </Button>
        </form>
      ) : null}

      {panelMode === "record" ? (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onCreateRecord}>
          <div className="grid grid-cols-2 gap-2">
            {modes.map((item) => (
              <ModeButton
                icon={item.icon}
                isActive={mode === item.value}
                key={item.value}
                label={item.label}
                onClick={() => setMode(item.value)}
              />
            ))}
          </div>
          <DarkSelect
            label="Account"
            onChange={onAccountChange}
            value={accountId}
          >
            {moneyAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </option>
            ))}
          </DarkSelect>
          <DarkLabel>
            Description
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setDescription(event.target.value)}
              value={description}
            />
          </DarkLabel>
          <div className="grid gap-3 sm:grid-cols-3">
            <DarkLabel>
              Date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setActivityDate(event.target.value)}
                type="date"
                value={activityDate}
              />
            </DarkLabel>
            <DarkLabel>
              Due
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setDueDate(event.target.value)}
                type="date"
                value={dueDate}
              />
            </DarkLabel>
            <DarkLabel>
              Amount
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setAmount(event.target.value)}
                value={amount}
              />
            </DarkLabel>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512] md:col-span-2"
            disabled={submitting || !selectedContact}
            type="submit"
          >
            <Send className="h-4 w-4" />
            Post {mode.toLowerCase()}
          </Button>
        </form>
      ) : null}

      {panelMode === "repayment" ? (
        <div className="grid gap-5 xl:grid-cols-[1fr_0.8fr]">
          <div className="grid content-start gap-4">
            <div className="grid grid-cols-2 gap-2">
              <ModeButton
                icon={ArrowUpRight}
                isActive={repaymentKind === "RECEIVABLE"}
                label="Receivable"
                onClick={() => setRepaymentKind("RECEIVABLE")}
              />
              <ModeButton
                icon={ArrowDownLeft}
                isActive={repaymentKind === "BORROWING"}
                label="Borrowing"
                onClick={() => setRepaymentKind("BORROWING")}
              />
            </div>
            <DarkSelect
              label={
                repaymentKind === "RECEIVABLE" ? "Receivable" : "Borrowing"
              }
              onChange={
                repaymentKind === "RECEIVABLE"
                  ? setSelectedReceivableId
                  : setSelectedBorrowingId
              }
              value={
                repaymentKind === "RECEIVABLE"
                  ? selectedReceivableId
                  : selectedBorrowingId
              }
            >
              <option value="">Select record</option>
              {repaymentRecords.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.description} ·{" "}
                  {formatMoney(item.remaining_amount, item.currency)}
                </option>
              ))}
            </DarkSelect>
            <DarkSelect
              label="Account"
              onChange={onAccountChange}
              value={accountId}
            >
              {moneyAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.currency}
                </option>
              ))}
            </DarkSelect>
            <div className="grid gap-3 sm:grid-cols-2">
              <DarkLabel>
                Date
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  onChange={(event) => setRepaymentDate(event.target.value)}
                  type="date"
                  value={repaymentDate}
                />
              </DarkLabel>
              <DarkLabel>
                Amount
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  inputMode="decimal"
                  onChange={(event) => setRepaymentAmount(event.target.value)}
                  value={repaymentAmount}
                />
              </DarkLabel>
            </div>
            <Button
              className="bg-[#d6ff63] text-[#101512]"
              disabled={submitting || repaymentRecords.length === 0}
              onClick={() => onRepayment(repaymentKind)}
              type="button"
            >
              <Send className="h-4 w-4" />
              Post repayment
            </Button>
          </div>

          {repaymentKind === "RECEIVABLE" ? (
            <div className="grid content-start gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
              <h3 className="text-base font-bold text-[#f7fbf5]">Write off</h3>
              <p className="text-sm text-[#9eb1a5]">
                Close unrecoverable receivable balance.
              </p>
              <DarkLabel>
                Amount
                <Input
                  className="border-[#304039] bg-[#17211c] text-[#f7fbf5] placeholder:text-[#6d7f74]"
                  inputMode="decimal"
                  onChange={(event) => setWriteOffAmount(event.target.value)}
                  placeholder="Remaining"
                  value={writeOffAmount}
                />
              </DarkLabel>
              <Button
                className="bg-[#ff7a59] text-[#101512]"
                disabled={submitting || openReceivables.length === 0}
                onClick={onWriteOff}
                type="button"
              >
                <ReceiptText className="h-4 w-4" />
                Write off
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {panelMode === "overview" ? (
        <div className="grid gap-5">
          {selectedContact ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <LedgerPreview
                  count={openReceivables.length}
                  icon={ArrowUpRight}
                  label="Receivables"
                  onClick={() => {
                    setRepaymentKind("RECEIVABLE");
                    setPanelMode("repayment");
                  }}
                  value={formatMoney(
                    ledger?.total_receivable ?? "0.00",
                    ledger?.currency ?? undefined,
                  )}
                />
                <LedgerPreview
                  count={openBorrowings.length}
                  icon={ArrowDownLeft}
                  label="Borrowings"
                  onClick={() => {
                    setRepaymentKind("BORROWING");
                    setPanelMode("repayment");
                  }}
                  value={formatMoney(
                    ledger?.total_borrowed ?? "0.00",
                    ledger?.currency ?? undefined,
                  )}
                />
              </div>
              <div className="grid gap-5 xl:grid-cols-[0.72fr_1.28fr]">
                <div className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#101512] p-4">
                  <DetailRow label="Email">
                    {selectedContact.email ?? "Not set"}
                  </DetailRow>
                  <DetailRow label="Phone">
                    {selectedContact.phone ?? "Not set"}
                  </DetailRow>
                  <DetailRow label="Status">{selectedContact.status}</DetailRow>
                  <DetailRow label="Repayables">
                    {openReceivables.length + openBorrowings.length}
                  </DetailRow>
                  <Button
                    className="bg-[#3a2a26] text-[#ffb19d]"
                    disabled={
                      deactivating || selectedContact.status !== "ACTIVE"
                    }
                    onClick={onDeactivateContact}
                    type="button"
                  >
                    {deactivating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    Deactivate
                  </Button>
                </div>
                <div className="grid min-w-0 gap-5 lg:grid-cols-2">
                  <RecordList
                    empty="No receivables for this person."
                    records={selectedReceivables}
                    title="They owe you"
                  />
                  <RecordList
                    empty="No borrowings for this person."
                    records={selectedBorrowings}
                    title="You owe them"
                  />
                </div>
              </div>
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-[#304039] p-4 text-sm font-semibold text-[#9eb1a5]">
              Select or add a person to see the overview.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

type ActionPanelProps = {
  accountId: string;
  activityDate: string;
  amount: string;
  contactEmail: string;
  contactName: string;
  contactPhone: string;
  deactivating: boolean;
  description: string;
  dueDate: string;
  ledger: ContactLedger | null;
  mode: PeopleMode;
  moneyAccounts: Account[];
  openBorrowings: Borrowing[];
  openReceivables: Receivable[];
  panelMode: PanelMode;
  repaymentAmount: string;
  repaymentDate: string;
  repaymentKind: RepaymentKind;
  selectedBorrowingId: string;
  selectedBorrowings: Borrowing[];
  selectedContact: Contact | null;
  selectedReceivableId: string;
  selectedReceivables: Receivable[];
  submitting: boolean;
  writeOffAmount: string;
  setActivityDate: (value: string) => void;
  setAmount: (value: string) => void;
  setContactEmail: (value: string) => void;
  setContactName: (value: string) => void;
  setContactPhone: (value: string) => void;
  setDescription: (value: string) => void;
  setDueDate: (value: string) => void;
  setMode: (value: PeopleMode) => void;
  setPanelMode: (value: PanelMode) => void;
  setRepaymentAmount: (value: string) => void;
  setRepaymentDate: (value: string) => void;
  setRepaymentKind: (value: RepaymentKind) => void;
  setSelectedBorrowingId: (value: string) => void;
  setSelectedReceivableId: (value: string) => void;
  setWriteOffAmount: (value: string) => void;
  onAccountChange: (value: string) => void;
  onCreateContact: (event: FormEvent<HTMLFormElement>) => void;
  onCreateRecord: (event: FormEvent<HTMLFormElement>) => void;
  onDeactivateContact: () => void;
  onRepayment: (kind: RepaymentKind) => void;
  onWriteOff: () => void;
};

function ContactRow({
  contact,
  isSelected,
  ledger,
  onClick,
}: {
  contact: Contact;
  isSelected: boolean;
  ledger: ContactLedger | null;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "grid w-full min-w-0 gap-4 rounded-lg border border-[#304039] bg-[#17211c] p-4 text-left transition hover:border-[#d6ff63]/60",
        isSelected && "border-[#d6ff63] bg-[#1d2a22]",
      )}
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-[#f7fbf5]">
            {contact.name}
          </p>
          <p className="mt-1 truncate text-sm text-[#9eb1a5]">
            {contact.email ?? contact.phone ?? "No contact detail"}
          </p>
        </div>
        <span className="rounded-lg bg-[#253229] px-2.5 py-1 text-xs font-bold text-[#d6ff63]">
          {contact.status}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MiniMetric
          label="Net"
          value={formatMoney(
            ledger?.net_position ?? "0.00",
            ledger?.currency ?? undefined,
          )}
        />
        <MiniMetric
          label="Records"
          value={
            ledger
              ? String(ledger.receivables.length + ledger.borrowings.length)
              : "--"
          }
        />
      </div>
    </button>
  );
}

function LedgerPreview({
  count,
  icon: Icon,
  label,
  onClick,
  value,
}: {
  count: number;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  value: string;
}) {
  return (
    <button
      className="rounded-lg border border-[#304039] bg-[#17211c] p-4 text-left transition hover:border-[#d6ff63]/60"
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#253229] text-[#d6ff63]">
          <Icon className="h-4 w-4" />
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">{count} open</Badge>
      </div>
      <p className="mt-4 text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-xl font-bold text-[#f7fbf5]">{value}</p>
    </button>
  );
}

function RecordList({
  empty,
  records,
  title,
}: {
  empty: string;
  records: Array<Receivable | Borrowing>;
  title: string;
}) {
  const { formatDate } = useSettings();
  return (
    <div className="min-w-0 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#f7fbf5]">{title}</h3>
          <p className="text-sm text-[#9eb1a5]">
            Open, partial, paid, and overdue records.
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">{records.length}</Badge>
      </div>
      {records.length === 0 ? (
        <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center text-sm font-semibold text-[#9eb1a5]">
          {empty}
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-2">
          {records.map((record) => (
            <div
              className="grid min-w-0 grid-cols-1 gap-2 border-t border-[#304039] py-3 first:border-t-0 first:pt-0 last:pb-0"
              key={record.id}
            >
              <div className="flex min-w-0 items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#f7fbf5]">
                    {record.description}
                  </p>
                  <p className="mt-1 truncate text-xs font-semibold text-[#9eb1a5]">
                    {record.contact?.name ?? "Contact"}
                    {record.due_date
                      ? ` · due ${formatDate(record.due_date)}`
                      : ""}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm font-bold text-[#f7fbf5]">
                  {formatMoney(record.remaining_amount, record.currency)}
                </p>
              </div>
              <span
                className={cn(
                  "w-fit rounded-lg px-2.5 py-1 text-xs font-bold",
                  record.is_overdue
                    ? "bg-[#3a2a26] text-[#ffb19d]"
                    : "bg-[#253229] text-[#d6ff63]",
                )}
              >
                {record.is_overdue ? "OVERDUE" : record.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
      <Icon className="h-4 w-4 text-[#d6ff63]" />
      <p className="mt-4 text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-xl font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512] p-3">
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function CardFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-base font-bold text-[#f7fbf5]">
        {value}
      </p>
    </div>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-[#304039] pt-3">
      <p className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#f7fbf5]">{value}</p>
    </div>
  );
}

function BalanceBar({
  borrowed,
  receivable,
}: {
  borrowed: number;
  receivable: number;
}) {
  const total = Math.max(receivable + borrowed, 1);
  const receivablePercent = Math.max(
    0,
    Math.min((receivable / total) * 100, 100),
  );
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase text-[#9eb1a5]">
        <span>Position mix</span>
        <span>{receivablePercent.toFixed(0)}% receivable</span>
      </div>
      <div className="flex h-3 overflow-hidden rounded-full bg-[#253229]">
        <div
          className="h-full bg-[#d6ff63]"
          style={{ width: `${receivablePercent}%` }}
        />
        <div className="h-full flex-1 bg-[#ff7a59]" />
      </div>
    </div>
  );
}

function ModeButton({
  icon: Icon,
  isActive,
  label,
  onClick,
}: {
  icon: LucideIcon;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg border border-[#304039] bg-[#101512] px-2 text-xs font-bold text-[#9eb1a5] transition hover:border-[#d6ff63]/70",
        isActive && "border-[#d6ff63] bg-[#253229] text-[#d6ff63]",
      )}
      onClick={onClick}
      type="button"
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#304039] bg-[#17211c] text-[#d6ff63] transition hover:border-[#d6ff63]"
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#e8f1e8]">
      {children}
    </Label>
  );
}

function DarkSelect({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <DarkLabel>
      {label}
      <select
        className="h-10 rounded-lg border border-[#304039] bg-[#101512] px-3 text-sm font-semibold text-[#f7fbf5] outline-none transition focus:border-[#d6ff63] focus:ring-2 focus:ring-[#d6ff63]/20"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </DarkLabel>
  );
}

function Notice({
  children,
  onDismiss,
  tone,
}: {
  children: ReactNode;
  onDismiss: () => void;
  tone: "error" | "success";
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-semibold",
        tone === "error"
          ? "border-[#ff7a59]/50 bg-[#3a2a26] text-[#ffb19d]"
          : "border-[#d6ff63]/40 bg-[#253229] text-[#d6ff63]",
      )}
    >
      <span>{children}</span>
      <button
        aria-label="Dismiss"
        className="rounded-lg p-1 transition hover:bg-[#101512]/50"
        onClick={onDismiss}
        type="button"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function DetailRow({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0">
      <dt className="shrink-0 text-xs font-bold uppercase text-[#9eb1a5]">
        {label}
      </dt>
      <dd className="min-w-0 break-words text-right text-sm font-semibold text-[#f7fbf5]">
        {children}
      </dd>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-72 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center">
      <div>{children}</div>
    </div>
  );
}

function getPanelTitle(panelMode: PanelMode) {
  if (panelMode === "contact") return "Add person";
  if (panelMode === "record") return "Add ledger record";
  if (panelMode === "repayment") return "Settle record";
  return "Person overview";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "contact") return "Create a contact for personal dues.";
  if (panelMode === "record") return "Record money lent or borrowed.";
  if (panelMode === "repayment") return "Post repayment or write off dues.";
  return "Contact balance, records, and quick actions.";
}

function formatMoney(value: string, currency = "INR") {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${currency} ${value}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}
