"use client";

import {
  IndianRupee,
  Loader2,
  Plus,
  ReceiptText,
  Search,
  Send,
  Split,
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
import { listAccounts, type Account } from "@/lib/api/accounts";
import { listContacts, type Contact } from "@/lib/api/people";
import {
  createReimbursement,
  createSharedExpense,
  listSharedExpenses,
  selectablePaymentAccounts,
  type SharedExpense,
  type SharedExpenseParticipant,
} from "@/lib/api/shared-expenses";
import {
  listCategories,
  listMerchants,
  type Category,
  type Merchant,
} from "@/lib/api/transactions";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);

type ParticipantDraft = {
  contactId: string;
  shareAmount: string;
};

type PanelMode = "overview" | "new-split" | "reimburse";

export function SharedExpensesPanel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [sharedExpenses, setSharedExpenses] = useState<SharedExpense[]>([]);
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [query, setQuery] = useState("");
  const [payerAccountId, setPayerAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [totalAmount, setTotalAmount] = useState("0.00");
  const [userShareAmount, setUserShareAmount] = useState("0.00");
  const [currency, setCurrency] = useState("INR");
  const [expenseDate, setExpenseDate] = useState(today);
  const [description, setDescription] = useState("");
  const [participants, setParticipants] = useState<ParticipantDraft[]>([
    { contactId: "", shareAmount: "0.00" },
  ]);
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(
    null,
  );
  const [selectedParticipantId, setSelectedParticipantId] = useState("");
  const [reimbursementAmount, setReimbursementAmount] = useState("0.00");
  const [reimbursementDate, setReimbursementDate] = useState(today);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const paymentAccounts = useMemo(
    () => selectablePaymentAccounts(accounts),
    [accounts],
  );

  const selectedExpense = useMemo(
    () =>
      sharedExpenses.find((item) => item.id === selectedExpenseId) ??
      sharedExpenses[0] ??
      null,
    [sharedExpenses, selectedExpenseId],
  );

  const openParticipants = useMemo(
    () =>
      selectedExpense?.participants.filter(
        (participant) => participant.status !== "SETTLED",
      ) ?? [],
    [selectedExpense],
  );

  const openSharedExpenses = useMemo(
    () => sharedExpenses.filter((item) => item.status !== "SETTLED"),
    [sharedExpenses],
  );

  const filteredSharedExpenses = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return sharedExpenses;
    return sharedExpenses.filter((item) =>
      [
        item.description,
        item.category?.name ?? "",
        item.merchant?.name ?? "",
        item.status,
        item.currency,
        item.expense_date,
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [query, sharedExpenses]);

  const totals = useMemo(() => {
    return sharedExpenses.reduce(
      (current, item) => {
        current.total += Number(item.total_amount);
        current.pending += Number(item.remaining_reimbursement_amount);
        current.reimbursed += Number(item.amount_reimbursed);
        return current;
      },
      { pending: 0, reimbursed: 0, total: 0 },
    );
  }, [sharedExpenses]);

  const participantDraftTotal = useMemo(
    () =>
      participants.reduce(
        (sum, participant) => sum + Number(participant.shareAmount || 0),
        0,
      ),
    [participants],
  );

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage shared expenses.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [
      accountsResponse,
      contactsResponse,
      categoriesResponse,
      merchantsResponse,
      sharedResponse,
    ] = await Promise.all([
      listAccounts(accessToken, false).catch(() => null),
      listContacts(accessToken).catch(() => null),
      listCategories(accessToken, "EXPENSE").catch(() => null),
      listMerchants(accessToken).catch(() => null),
      listSharedExpenses(accessToken).catch(() => null),
    ]);

    if (accountsResponse?.data) {
      const accountData = accountsResponse.data.accounts;
      const first = selectablePaymentAccounts(accountData)[0];
      setAccounts(accountData);
      setPayerAccountId((currentId) =>
        accountData.some((account) => account.id === currentId)
          ? currentId
          : (first?.id ?? ""),
      );
      setCurrency((currentCurrency) => first?.currency ?? currentCurrency);
    }

    if (contactsResponse?.data) {
      const contactData = contactsResponse.data;
      setContacts(contactData);
      setParticipants((current) =>
        current.map((participant) => ({
          ...participant,
          contactId: participant.contactId || contactData[0]?.id || "",
        })),
      );
    }

    if (categoriesResponse?.data) {
      const categoryData = categoriesResponse.data;
      setCategories(categoryData);
      setCategoryId((currentId) =>
        categoryData.some((category) => category.id === currentId)
          ? currentId
          : (categoryData[0]?.id ?? ""),
      );
    }

    if (merchantsResponse?.data) setMerchants(merchantsResponse.data);

    if (sharedResponse?.data) {
      const sharedData = sharedResponse.data;
      const firstOpen =
        sharedData.find((item) => item.status !== "SETTLED") ?? sharedData[0];
      setSharedExpenses(sharedData);
      setSelectedExpenseId((currentId) =>
        sharedData.some((item) => item.id === currentId)
          ? currentId
          : (firstOpen?.id ?? null),
      );
      setSelectedParticipantId((currentId) => {
        if (
          firstOpen?.participants.some(
            (participant) => participant.id === currentId,
          )
        ) {
          return currentId;
        }
        return (
          firstOpen?.participants.find((item) => item.status !== "SETTLED")
            ?.id ?? ""
        );
      });
    } else {
      setError("Unable to load shared expenses.");
    }

    setLoading(false);
  }

  function handleAccountChange(value: string) {
    setPayerAccountId(value);
    const account = paymentAccounts.find((item) => item.id === value);
    if (account?.currency) setCurrency(account.currency);
  }

  function handleSelectExpense(expense: SharedExpense) {
    setSelectedExpenseId(expense.id);
    setPanelMode("overview");
    setSelectedParticipantId(
      expense.participants.find(
        (participant) => participant.status !== "SETTLED",
      )?.id ?? "",
    );
  }

  async function handleCreateSharedExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !payerAccountId || !categoryId) {
      setError("Select a payment account and category first.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }

    const validParticipants = participants.filter(
      (participant) =>
        participant.contactId && Number(participant.shareAmount) > 0,
    );
    if (validParticipants.length === 0) {
      setError("At least one participant share is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createSharedExpense(accessToken, {
      payer_account_id: payerAccountId,
      category_id: categoryId,
      merchant_id: merchantId || null,
      total_amount: totalAmount,
      user_share_amount: userShareAmount,
      currency,
      expense_date: expenseDate,
      description: description.trim(),
      participants: validParticipants.map((participant) => ({
        contact_id: participant.contactId,
        share_amount: participant.shareAmount,
      })),
    }).catch(() => null);

    if (response?.data) {
      setStatus("Shared expense posted.");
      setDescription("");
      setTotalAmount("0.00");
      setUserShareAmount("0.00");
      setSelectedExpenseId(response.data.id);
      setSelectedParticipantId(
        response.data.participants.find((item) => item.status !== "SETTLED")
          ?.id ?? "",
      );
      setPanelMode("overview");
      await loadWorkspace();
    } else {
      setError("Unable to create shared expense.");
    }
    setSubmitting(false);
  }

  async function handleReimbursement() {
    const accessToken = getAccessToken();
    if (
      !accessToken ||
      !selectedExpense ||
      !selectedParticipantId ||
      !payerAccountId
    ) {
      setError("Select an expense, participant, and account first.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createReimbursement(
      accessToken,
      selectedExpense.id,
      {
        participant_id: selectedParticipantId,
        destination_account_id: payerAccountId,
        amount: reimbursementAmount,
        currency: selectedExpense.currency,
        paid_on: reimbursementDate,
      },
    ).catch(() => null);

    if (response?.data) {
      setStatus("Reimbursement posted.");
      setReimbursementAmount("0.00");
      await loadWorkspace();
    } else {
      setError("Unable to post reimbursement.");
    }
    setSubmitting(false);
  }

  function updateParticipant(index: number, patch: Partial<ParticipantDraft>) {
    setParticipants((current) =>
      current.map((participant, itemIndex) =>
        itemIndex === index ? { ...participant, ...patch } : participant,
      ),
    );
  }

  function removeParticipant(index: number) {
    setParticipants((current) =>
      current.length === 1
        ? current
        : current.filter((_, itemIndex) => itemIndex !== index),
    );
  }

  if (loading) {
    return (
      <div className="grid min-h-80 place-items-center bg-[#101512] text-sm font-semibold text-[#9eb1a5]">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-[#d6ff63]" />
          Loading shared expenses...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-[#101512] text-[#f7fbf5]">
      <div className="mx-auto grid w-full max-w-7xl gap-5 px-4 py-4 sm:px-6 lg:px-8">
        <section className="overflow-hidden rounded-lg border border-[#2b3a33] bg-[#17211c]">
          <div className="grid gap-6 p-5 lg:grid-cols-[1.25fr_0.75fr] lg:p-7">
            <div className="grid content-between gap-8">
              <div>
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-[#d6ff63] text-[#101512]">
                  <Split className="h-5 w-5" />
                </div>
                <h1 className="max-w-3xl text-3xl font-bold tracking-normal text-[#f7fbf5] sm:text-4xl">
                  Shared expenses
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#9eb1a5]">
                  Track group spending, each person&apos;s share, pending
                  reimbursements, and settled splits.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Metric
                  icon={Split}
                  label="Open"
                  value={String(openSharedExpenses.length).padStart(2, "0")}
                />
                <Metric
                  icon={IndianRupee}
                  label="Pending"
                  value={formatMoney(String(totals.pending), currency)}
                />
                <Metric
                  icon={ReceiptText}
                  label="Settled"
                  value={String(
                    sharedExpenses.length - openSharedExpenses.length,
                  ).padStart(2, "0")}
                />
              </div>
            </div>
            <div className="grid content-between gap-5 rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase text-[#9eb1a5]">
                    Total split volume
                  </p>
                  <p className="mt-2 text-3xl font-bold text-[#f7fbf5]">
                    {formatMoney(String(totals.total), currency)}
                  </p>
                </div>
                <Badge className="bg-[#ff7a59] text-[#101512]">
                  {contacts.length} people
                </Badge>
              </div>
              <SettlementBar
                pending={totals.pending}
                reimbursed={totals.reimbursed}
              />
              <div className="grid grid-cols-2 gap-3 text-sm">
                <HeroStat
                  label="Reimbursed"
                  value={formatMoney(String(totals.reimbursed), currency)}
                />
                <HeroStat
                  label="Selected"
                  value={selectedExpense?.status ?? "No split"}
                />
              </div>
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

        <section className="grid gap-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
          <div className="grid content-start gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#f7fbf5]">Splits</h2>
                <p className="text-sm text-[#9eb1a5]">
                  Search and select a shared expense.
                </p>
              </div>
              <IconButton
                label="New split"
                onClick={() => setPanelMode("new-split")}
              >
                <Plus className="h-4 w-4" />
              </IconButton>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9eb1a5]" />
              <Input
                className="h-11 border-[#304039] bg-[#17211c] pl-9 text-[#f7fbf5] placeholder:text-[#6d7f74]"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search split, category, merchant"
                value={query}
              />
            </div>

            {filteredSharedExpenses.length === 0 ? (
              <EmptyState>
                <Split className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                  No shared expenses found.
                </p>
                <Button
                  className="mt-4 bg-[#d6ff63] text-[#101512]"
                  onClick={() => setPanelMode("new-split")}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  New split
                </Button>
              </EmptyState>
            ) : (
              <div className="grid gap-3">
                {filteredSharedExpenses.map((item) => (
                  <SharedExpenseRow
                    expense={item}
                    isSelected={item.id === selectedExpense?.id}
                    key={item.id}
                    onClick={() => handleSelectExpense(item)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="grid content-start gap-5">
            {selectedExpense ? (
              <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
                <div className="relative min-h-56 p-5">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(214,255,99,0.16),transparent_35%),radial-gradient(circle_at_90%_10%,rgba(255,122,89,0.18),transparent_32%)]" />
                  <div className="relative grid min-h-48 content-between gap-8">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-bold uppercase text-[#d6ff63]">
                          {selectedExpense.status}
                        </p>
                        <h2 className="mt-2 text-2xl font-bold text-[#f7fbf5]">
                          {selectedExpense.description}
                        </h2>
                        <p className="mt-1 text-sm text-[#9eb1a5]">
                          {selectedExpense.expense_date}
                          {selectedExpense.category
                            ? ` · ${selectedExpense.category.name}`
                            : ""}
                          {selectedExpense.merchant
                            ? ` · ${selectedExpense.merchant.name}`
                            : ""}
                        </p>
                      </div>
                      <Badge className="bg-[#253229] text-[#d6ff63]">
                        {selectedExpense.participants.length} participants
                      </Badge>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <CardFact
                        label="Total"
                        value={formatMoney(
                          selectedExpense.total_amount,
                          selectedExpense.currency,
                        )}
                      />
                      <CardFact
                        label="Your share"
                        value={formatMoney(
                          selectedExpense.user_share_amount,
                          selectedExpense.currency,
                        )}
                      />
                      <CardFact
                        label="Pending"
                        value={formatMoney(
                          selectedExpense.remaining_reimbursement_amount,
                          selectedExpense.currency,
                        )}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="bg-[#d6ff63] text-[#101512]"
                        onClick={() => setPanelMode("reimburse")}
                        type="button"
                      >
                        <ReceiptText className="h-4 w-4" />
                        Reimburse
                      </Button>
                      <Button
                        className="bg-[#253229] text-[#d6ff63]"
                        onClick={() => setPanelMode("new-split")}
                        type="button"
                      >
                        <Plus className="h-4 w-4" />
                        New split
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : panelMode === "new-split" ? null : (
              <EmptyState>
                <Split className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                  Create a shared expense to start tracking splits.
                </p>
                <Button
                  className="mt-4 bg-[#d6ff63] text-[#101512]"
                  onClick={() => setPanelMode("new-split")}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  New split
                </Button>
              </EmptyState>
            )}

            {selectedExpense || panelMode === "new-split" ? (
              <WorkspacePanel
                categoryId={categoryId}
                contacts={contacts}
                description={description}
                expenseDate={expenseDate}
                merchantId={merchantId}
                merchants={merchants}
                categories={categories}
                openParticipants={openParticipants}
                panelMode={panelMode}
                participantDraftTotal={participantDraftTotal}
                participants={participants}
                payerAccountId={payerAccountId}
                paymentAccounts={paymentAccounts}
                reimbursementAmount={reimbursementAmount}
                reimbursementDate={reimbursementDate}
                selectedExpense={selectedExpense}
                selectedParticipantId={selectedParticipantId}
                setCategoryId={setCategoryId}
                setDescription={setDescription}
                setExpenseDate={setExpenseDate}
                setMerchantId={setMerchantId}
                setPanelMode={setPanelMode}
                setParticipants={setParticipants}
                setReimbursementAmount={setReimbursementAmount}
                setReimbursementDate={setReimbursementDate}
                setSelectedParticipantId={setSelectedParticipantId}
                setTotalAmount={setTotalAmount}
                setUserShareAmount={setUserShareAmount}
                submitting={submitting}
                totalAmount={totalAmount}
                updateParticipant={updateParticipant}
                userShareAmount={userShareAmount}
                onAccountChange={handleAccountChange}
                onCreateSharedExpense={handleCreateSharedExpense}
                onReimbursement={handleReimbursement}
                onRemoveParticipant={removeParticipant}
              />
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}

function WorkspacePanel({
  categories,
  categoryId,
  contacts,
  description,
  expenseDate,
  merchantId,
  merchants,
  openParticipants,
  panelMode,
  participantDraftTotal,
  participants,
  payerAccountId,
  paymentAccounts,
  reimbursementAmount,
  reimbursementDate,
  selectedExpense,
  selectedParticipantId,
  setCategoryId,
  setDescription,
  setExpenseDate,
  setMerchantId,
  setPanelMode,
  setParticipants,
  setReimbursementAmount,
  setReimbursementDate,
  setSelectedParticipantId,
  setTotalAmount,
  setUserShareAmount,
  submitting,
  totalAmount,
  updateParticipant,
  userShareAmount,
  onAccountChange,
  onCreateSharedExpense,
  onReimbursement,
  onRemoveParticipant,
}: WorkspacePanelProps) {
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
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
          onClick={() => setPanelMode("new-split")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          New split
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <ModeButton
          icon={Split}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={Plus}
          isActive={panelMode === "new-split"}
          label="New split"
          onClick={() => setPanelMode("new-split")}
        />
        <ModeButton
          icon={ReceiptText}
          isActive={panelMode === "reimburse"}
          label="Reimburse"
          onClick={() => setPanelMode("reimburse")}
        />
      </div>

      {panelMode === "overview" ? (
        selectedExpense ? (
          <div className="grid gap-5">
            <div className="grid gap-3 md:grid-cols-3">
              <MiniMetric
                label="Participant share"
                value={formatMoney(
                  selectedExpense.participant_share_amount,
                  selectedExpense.currency,
                )}
              />
              <MiniMetric
                label="Reimbursed"
                value={formatMoney(
                  selectedExpense.amount_reimbursed,
                  selectedExpense.currency,
                )}
              />
              <MiniMetric
                label="Open people"
                value={String(openParticipants.length).padStart(2, "0")}
              />
            </div>
            <div className="grid gap-5 xl:grid-cols-[0.7fr_1.3fr]">
              <div className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#101512] p-4">
                <DetailRow label="Expense date">
                  {selectedExpense.expense_date}
                </DetailRow>
                <DetailRow label="Category">
                  {selectedExpense.category?.name ?? "Not set"}
                </DetailRow>
                <DetailRow label="Merchant">
                  {selectedExpense.merchant?.name ?? "Not set"}
                </DetailRow>
                <DetailRow label="Status">{selectedExpense.status}</DetailRow>
              </div>
              <ParticipantList participants={selectedExpense.participants} />
            </div>
          </div>
        ) : (
          <EmptyState>
            <Split className="mx-auto h-7 w-7 text-[#d6ff63]" />
            <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
              Create a shared expense to see the overview.
            </p>
          </EmptyState>
        )
      ) : null}

      {panelMode === "new-split" ? (
        <form className="grid gap-5" onSubmit={onCreateSharedExpense}>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkSelect
              label="Paid from"
              onChange={onAccountChange}
              value={payerAccountId}
            >
              {paymentAccounts.map((account) => (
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
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setExpenseDate(event.target.value)}
                type="date"
                value={expenseDate}
              />
            </DarkLabel>
            <DarkLabel>
              Total
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setTotalAmount(event.target.value)}
                value={totalAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Your share
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setUserShareAmount(event.target.value)}
                value={userShareAmount}
              />
            </DarkLabel>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DarkSelect
              label="Category"
              onChange={setCategoryId}
              value={categoryId}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </DarkSelect>
            <DarkSelect
              label="Merchant"
              onChange={setMerchantId}
              value={merchantId}
            >
              <option value="">No merchant</option>
              {merchants.map((merchant) => (
                <option key={merchant.id} value={merchant.id}>
                  {merchant.name}
                </option>
              ))}
            </DarkSelect>
          </div>

          <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#f7fbf5]">
                  Participants
                </h3>
                <p className="text-sm text-[#9eb1a5]">
                  Participant total {formatMoney(String(participantDraftTotal))}
                </p>
              </div>
              <Button
                className="bg-[#253229] text-[#d6ff63]"
                onClick={() =>
                  setParticipants((current) => [
                    ...current,
                    {
                      contactId: contacts[0]?.id ?? "",
                      shareAmount: "0.00",
                    },
                  ])
                }
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add participant
              </Button>
            </div>
            <div className="grid gap-3">
              {participants.map((participant, index) => (
                <div
                  className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-3 md:grid-cols-[1fr_0.5fr_auto]"
                  key={`${participant.contactId}-${index}`}
                >
                  <DarkSelect
                    label="Participant"
                    onChange={(value) =>
                      updateParticipant(index, { contactId: value })
                    }
                    value={participant.contactId}
                  >
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name}
                      </option>
                    ))}
                  </DarkSelect>
                  <DarkLabel>
                    Share
                    <Input
                      className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                      inputMode="decimal"
                      onChange={(event) =>
                        updateParticipant(index, {
                          shareAmount: event.target.value,
                        })
                      }
                      value={participant.shareAmount}
                    />
                  </DarkLabel>
                  <IconButton
                    label="Remove participant"
                    onClick={() => onRemoveParticipant(index)}
                  >
                    <X className="h-4 w-4" />
                  </IconButton>
                </div>
              ))}
            </div>
          </div>

          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting || contacts.length === 0}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Post shared expense
          </Button>
        </form>
      ) : null}

      {panelMode === "reimburse" ? (
        selectedExpense ? (
          <div className="grid gap-5 xl:grid-cols-[1fr_0.9fr]">
            <div className="grid content-start gap-4">
              <DarkSelect
                label="Participant"
                onChange={setSelectedParticipantId}
                value={selectedParticipantId}
              >
                <option value="">Select participant</option>
                {openParticipants.map((participant) => (
                  <option key={participant.id} value={participant.id}>
                    {participant.contact?.name ?? "Participant"} ·{" "}
                    {formatMoney(
                      participant.remaining_amount,
                      participant.currency,
                    )}
                  </option>
                ))}
              </DarkSelect>
              <DarkSelect
                label="Deposit to"
                onChange={onAccountChange}
                value={payerAccountId}
              >
                {paymentAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.currency}
                  </option>
                ))}
              </DarkSelect>
              <div className="grid gap-3 md:grid-cols-2">
                <DarkLabel>
                  Date
                  <Input
                    className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                    onChange={(event) =>
                      setReimbursementDate(event.target.value)
                    }
                    type="date"
                    value={reimbursementDate}
                  />
                </DarkLabel>
                <DarkLabel>
                  Amount
                  <Input
                    className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                    inputMode="decimal"
                    onChange={(event) =>
                      setReimbursementAmount(event.target.value)
                    }
                    value={reimbursementAmount}
                  />
                </DarkLabel>
              </div>
              <Button
                className="bg-[#d6ff63] text-[#101512]"
                disabled={submitting || !selectedParticipantId}
                onClick={onReimbursement}
                type="button"
              >
                <ReceiptText className="h-4 w-4" />
                Post reimbursement
              </Button>
            </div>

            <ParticipantList
              participants={openParticipants}
              title="Open people"
            />
          </div>
        ) : (
          <EmptyState>
            <ReceiptText className="mx-auto h-7 w-7 text-[#d6ff63]" />
            <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
              Select a shared expense before posting reimbursement.
            </p>
          </EmptyState>
        )
      ) : null}
    </div>
  );
}

type WorkspacePanelProps = {
  categories: Category[];
  categoryId: string;
  contacts: Contact[];
  description: string;
  expenseDate: string;
  merchantId: string;
  merchants: Merchant[];
  openParticipants: SharedExpenseParticipant[];
  panelMode: PanelMode;
  participantDraftTotal: number;
  participants: ParticipantDraft[];
  payerAccountId: string;
  paymentAccounts: Account[];
  reimbursementAmount: string;
  reimbursementDate: string;
  selectedExpense: SharedExpense | null;
  selectedParticipantId: string;
  submitting: boolean;
  totalAmount: string;
  userShareAmount: string;
  setCategoryId: (value: string) => void;
  setDescription: (value: string) => void;
  setExpenseDate: (value: string) => void;
  setMerchantId: (value: string) => void;
  setPanelMode: (value: PanelMode) => void;
  setParticipants: (value: React.SetStateAction<ParticipantDraft[]>) => void;
  setReimbursementAmount: (value: string) => void;
  setReimbursementDate: (value: string) => void;
  setSelectedParticipantId: (value: string) => void;
  setTotalAmount: (value: string) => void;
  setUserShareAmount: (value: string) => void;
  updateParticipant: (index: number, patch: Partial<ParticipantDraft>) => void;
  onAccountChange: (value: string) => void;
  onCreateSharedExpense: (event: FormEvent<HTMLFormElement>) => void;
  onReimbursement: () => void;
  onRemoveParticipant: (index: number) => void;
};

function SharedExpenseRow({
  expense,
  isSelected,
  onClick,
}: {
  expense: SharedExpense;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "grid w-full gap-4 rounded-lg border border-[#304039] bg-[#17211c] p-4 text-left transition hover:border-[#d6ff63]/60",
        isSelected && "border-[#d6ff63] bg-[#1d2a22]",
      )}
      onClick={onClick}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-[#f7fbf5]">
            {expense.description}
          </p>
          <p className="mt-1 truncate text-sm text-[#9eb1a5]">
            {expense.expense_date}
            {expense.category ? ` · ${expense.category.name}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-bold",
            expense.status === "SETTLED"
              ? "bg-[#253229] text-[#d6ff63]"
              : "bg-[#3a2a26] text-[#ffb19d]",
          )}
        >
          {expense.status}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MiniMetric
          label="Total"
          value={formatMoney(expense.total_amount, expense.currency)}
        />
        <MiniMetric
          label="Pending"
          value={formatMoney(
            expense.remaining_reimbursement_amount,
            expense.currency,
          )}
        />
      </div>
    </button>
  );
}

function ParticipantList({
  participants,
  title = "Participants",
}: {
  participants: SharedExpenseParticipant[];
  title?: string;
}) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#101512] p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#f7fbf5]">{title}</h3>
          <p className="text-sm text-[#9eb1a5]">
            Share, reimbursement, and remaining balance.
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">
          {participants.length}
        </Badge>
      </div>
      {participants.length === 0 ? (
        <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center text-sm font-semibold text-[#9eb1a5]">
          No open participants.
        </div>
      ) : (
        <div className="grid gap-2">
          {participants.map((participant) => (
            <div
              className="grid gap-2 border-t border-[#304039] py-3 first:border-t-0 first:pt-0 last:pb-0"
              key={participant.id}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#f7fbf5]">
                    {participant.contact?.name ?? "Participant"}
                  </p>
                  <p className="mt-1 truncate text-xs font-semibold text-[#9eb1a5]">
                    Share{" "}
                    {formatMoney(
                      participant.share_amount,
                      participant.currency,
                    )}
                    {" · "}reimbursed{" "}
                    {formatMoney(
                      participant.amount_reimbursed,
                      participant.currency,
                    )}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm font-bold text-[#f7fbf5]">
                  {formatMoney(
                    participant.remaining_amount,
                    participant.currency,
                  )}
                </p>
              </div>
              <span
                className={cn(
                  "w-fit rounded-lg px-2.5 py-1 text-xs font-bold",
                  participant.status === "SETTLED"
                    ? "bg-[#253229] text-[#d6ff63]"
                    : "bg-[#3a2a26] text-[#ffb19d]",
                )}
              >
                {participant.status}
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

function SettlementBar({
  pending,
  reimbursed,
}: {
  pending: number;
  reimbursed: number;
}) {
  const total = Math.max(pending + reimbursed, 1);
  const reimbursedPercent = Math.max(
    0,
    Math.min((reimbursed / total) * 100, 100),
  );
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase text-[#9eb1a5]">
        <span>Settlement mix</span>
        <span>{reimbursedPercent.toFixed(0)}% settled</span>
      </div>
      <div className="flex h-3 overflow-hidden rounded-full bg-[#253229]">
        <div
          className="h-full bg-[#d6ff63]"
          style={{ width: `${reimbursedPercent}%` }}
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
    <div className="flex items-start justify-between gap-4 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0">
      <dt className="text-xs font-bold uppercase text-[#9eb1a5]">{label}</dt>
      <dd className="text-right text-sm font-semibold text-[#f7fbf5]">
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
  if (panelMode === "new-split") return "New shared split";
  if (panelMode === "reimburse") return "Post reimbursement";
  return "Split overview";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "new-split") {
    return "Record the payment and each participant share.";
  }
  if (panelMode === "reimburse") {
    return "Settle what a participant paid back.";
  }
  return "Participant balances and split details.";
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
