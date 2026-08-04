"use client";

import {
  CheckCircle2,
  CreditCardIcon,
  IndianRupee,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCcw,
  Search,
  Send,
  Sparkles,
  WalletCards,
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
import {
  createCardPayment,
  createCardPurchase,
  createCardRefund,
  createCreditCard,
  createCreditCardStatement,
  generateCreditCardStatement,
  getCreditCardSummary,
  getCreditCardStatement,
  listCreditCards,
  listCreditCardStatements,
  listCreditCardTransactions,
  payCreditCardStatement,
  reconcileCreditCardStatement,
  type CardNetwork,
  type CreditCard,
  type CreditCardStatement,
  type CreditCardStatementDetail,
  type CreditCardSummary,
} from "@/lib/api/credit-cards";
import {
  listCategories,
  listMerchants,
  type Category,
  type Merchant,
  type MoneyTransaction,
} from "@/lib/api/transactions";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);

const networks: CardNetwork[] = [
  "VISA",
  "MASTERCARD",
  "AMEX",
  "RUPAY",
  "DISCOVER",
  "OTHER",
];

const actions: Array<{
  value: CardAction;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "PURCHASE", label: "Purchase", icon: CreditCardIcon },
  { value: "REFUND", label: "Refund", icon: RefreshCcw },
  { value: "PAYMENT", label: "Payment", icon: Send },
];

type CardAction = "PURCHASE" | "REFUND" | "PAYMENT";
type PanelMode = "overview" | "new-card" | "activity" | "statement";

export function CreditCardsPanel() {
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [summary, setSummary] = useState<CreditCardSummary | null>(null);
  const [transactions, setTransactions] = useState<MoneyTransaction[]>([]);
  const [statements, setStatements] = useState<CreditCardStatement[]>([]);
  const [statementDetail, setStatementDetail] =
    useState<CreditCardStatementDetail | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedStatementId, setSelectedStatementId] = useState("");
  const [panelMode, setPanelMode] = useState<PanelMode>("overview");
  const [action, setAction] = useState<CardAction>("PURCHASE");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [network, setNetwork] = useState<CardNetwork>("RUPAY");
  const [creditLimit, setCreditLimit] = useState("50000.00");
  const [currency, setCurrency] = useState("INR");
  const [billingDay, setBillingDay] = useState(5);
  const [dueDay, setDueDay] = useState(25);
  const [defaultPaymentAccountId, setDefaultPaymentAccountId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [description, setDescription] = useState("");
  const [transactionDate, setTransactionDate] = useState(today);
  const [categoryId, setCategoryId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [statementStartDate, setStatementStartDate] = useState(today);
  const [statementEndDate, setStatementEndDate] = useState(today);
  const [statementDueDate, setStatementDueDate] = useState(today);
  const [statementMinimumDue, setStatementMinimumDue] = useState("0.00");
  const [statementPaymentAmount, setStatementPaymentAmount] = useState("0.00");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectedCard = useMemo(
    () => cards.find((card) => card.id === selectedCardId) ?? cards[0] ?? null,
    [cards, selectedCardId],
  );

  const filteredCards = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return cards;
    return cards.filter((card) =>
      [
        card.name,
        card.institution_name ?? "",
        card.network,
        card.card_number_mask ?? "",
        card.account?.currency ?? "",
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [cards, query]);

  const expenseCategories = useMemo(
    () => categories.filter((category) => category.category_type === "EXPENSE"),
    [categories],
  );

  const paymentAccounts = useMemo(
    () => accounts.filter((account) => account.account_type !== "CREDIT_CARD"),
    [accounts],
  );

  const cardTotals = useMemo(() => {
    return cards.reduce(
      (current, card) => {
        current.limit += Number(card.credit_limit);
        if (card.status === "ACTIVE") current.active += 1;
        return current;
      },
      { active: 0, limit: 0 },
    );
  }, [cards]);

  const activityTotals = useMemo(() => {
    return transactions.reduce(
      (current, item) => {
        const split = primarySplit(item);
        const amount = Number(split?.amount ?? 0);
        if (split?.split_type === "EXPENSE") current.purchases += amount;
        if (split?.split_type === "REFUND") current.refunds += amount;
        return current;
      },
      { purchases: 0, refunds: 0 },
    );
  }, [transactions]);

  const nextStatement = statements[0] ?? null;
  const utilization = Number(summary?.utilization_percent ?? 0);

  useEffect(() => {
    void loadWorkspace();
  }, []);

  useEffect(() => {
    if (selectedCard?.id) {
      void loadCardDetails(selectedCard.id);
    }
  }, [selectedCard?.id]);

  useEffect(() => {
    if (selectedStatementId) {
      void loadStatementDetail(selectedStatementId);
    }
  }, [selectedStatementId]);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage credit cards.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const [
      cardsResponse,
      accountsResponse,
      categoriesResponse,
      merchantsResponse,
    ] = await Promise.all([
      listCreditCards(accessToken).catch(() => null),
      listAccounts(accessToken, false).catch(() => null),
      listCategories(accessToken, "EXPENSE").catch(() => null),
      listMerchants(accessToken).catch(() => null),
    ]);

    if (cardsResponse?.data) {
      const nextCards = cardsResponse.data;
      setCards(nextCards);
      setSelectedCardId((currentId) =>
        nextCards.some((card) => card.id === currentId)
          ? currentId
          : (nextCards[0]?.id ?? null),
      );
      if (nextCards.length === 0) {
        setSummary(null);
        setTransactions([]);
        setStatements([]);
        setStatementDetail(null);
      }
    } else {
      setError("Unable to load credit cards.");
    }

    if (accountsResponse?.data) {
      const activeAccounts = accountsResponse.data.accounts;
      const firstPaymentAccount =
        activeAccounts.find((account) => account.account_type !== "CREDIT_CARD")
          ?.id ?? "";
      setAccounts(activeAccounts);
      setDefaultPaymentAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : firstPaymentAccount,
      );
      setPaymentAccountId((currentId) =>
        activeAccounts.some((account) => account.id === currentId)
          ? currentId
          : firstPaymentAccount,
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

    if (merchantsResponse?.data) {
      setMerchants(merchantsResponse.data);
    }

    setLoading(false);
  }

  async function loadCardDetails(cardId: string) {
    const accessToken = getAccessToken();
    if (!accessToken) return;

    const [summaryResponse, transactionsResponse, statementsResponse] =
      await Promise.all([
        getCreditCardSummary(accessToken, cardId).catch(() => null),
        listCreditCardTransactions(accessToken, cardId).catch(() => null),
        listCreditCardStatements(accessToken, cardId).catch(() => null),
      ]);

    if (summaryResponse?.data) setSummary(summaryResponse.data);
    if (transactionsResponse?.data) {
      setTransactions(transactionsResponse.data.transactions);
    }
    if (statementsResponse?.data) {
      const statementData = statementsResponse.data;
      setStatements(statementData);
      setSelectedStatementId((currentId) => {
        if (statementData.some((statement) => statement.id === currentId)) {
          return currentId;
        }
        return statementData[0]?.id ?? "";
      });
      if (statementData.length === 0) setStatementDetail(null);
    }
  }

  async function loadStatementDetail(statementId: string) {
    const accessToken = getAccessToken();
    if (!accessToken) return;
    const response = await getCreditCardStatement(
      accessToken,
      statementId,
    ).catch(() => null);
    if (response?.data) setStatementDetail(response.data);
  }

  async function handleCreateCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to create credit cards.");
      return;
    }
    if (!name.trim()) {
      setError("Card name is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createCreditCard(accessToken, {
      name: name.trim(),
      institution_name: institution.trim() || null,
      card_number: cardNumber || null,
      network,
      credit_limit: creditLimit,
      currency: currency.toUpperCase(),
      billing_day: billingDay,
      due_day: dueDay,
      default_payment_account_id: defaultPaymentAccountId || null,
    }).catch(() => null);

    if (response?.data) {
      setStatus("Credit card created.");
      setName("");
      setInstitution("");
      setCardNumber("");
      setPanelMode("overview");
      setSelectedCardId(response.data.id);
      await loadWorkspace();
    } else {
      setError("Unable to create credit card.");
    }
    setSubmitting(false);
  }

  async function handleCardAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !selectedCard || !summary) {
      setError("Select a credit card first.");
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
      amount,
      currency: summary.currency,
      transaction_date: transactionDate,
      description: description.trim(),
    };

    let response: { data: MoneyTransaction | null } | null = null;
    if (action === "PURCHASE") {
      if (!categoryId) {
        setError("Category is required for card purchases.");
        setSubmitting(false);
        return;
      }
      response = await createCardPurchase(accessToken, selectedCard.id, {
        ...basePayload,
        category_id: categoryId,
        merchant_id: merchantId || null,
      }).catch(() => null);
    } else if (action === "REFUND") {
      response = await createCardRefund(accessToken, selectedCard.id, {
        ...basePayload,
        category_id: categoryId || null,
        merchant_id: merchantId || null,
      }).catch(() => null);
    } else {
      const sourceAccountId =
        paymentAccountId || selectedCard.default_payment_account_id || "";
      if (!sourceAccountId) {
        setError("Payment account is required.");
        setSubmitting(false);
        return;
      }
      response = await createCardPayment(accessToken, selectedCard.id, {
        ...basePayload,
        source_account_id: sourceAccountId,
      }).catch(() => null);
    }

    if (response?.data) {
      setStatus(`${getActionLabel(action)} posted.`);
      setDescription("");
      setAmount("0.00");
      await loadWorkspace();
      await loadCardDetails(selectedCard.id);
    } else {
      setError("Unable to post credit card activity.");
    }
    setSubmitting(false);
  }

  async function handleCreateStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !selectedCard) {
      setError("Select a credit card first.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await createCreditCardStatement(
      accessToken,
      selectedCard.id,
      {
        statement_start_date: statementStartDate,
        statement_end_date: statementEndDate,
        due_date: statementDueDate,
        minimum_due: statementMinimumDue,
      },
    ).catch(() => null);

    if (response?.data) {
      setStatus("Statement cycle created.");
      setSelectedStatementId(response.data.id);
      await loadCardDetails(selectedCard.id);
    } else {
      setError("Unable to create statement cycle.");
    }
    setSubmitting(false);
  }

  async function handleGenerateStatement() {
    const accessToken = getAccessToken();
    if (!accessToken || !selectedCard || !selectedStatementId) return;

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await generateCreditCardStatement(
      accessToken,
      selectedStatementId,
    ).catch(() => null);

    if (response?.data) {
      setStatementDetail(response.data);
      setStatus("Statement generated.");
      await loadCardDetails(selectedCard.id);
    } else {
      setError("Unable to generate statement.");
    }
    setSubmitting(false);
  }

  async function handleReconcileStatement() {
    const accessToken = getAccessToken();
    if (!accessToken || !selectedCard || !selectedStatementId) return;

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await reconcileCreditCardStatement(
      accessToken,
      selectedStatementId,
    ).catch(() => null);

    if (response?.data) {
      setStatementDetail(response.data);
      setStatus("Statement reconciled.");
      await loadCardDetails(selectedCard.id);
    } else {
      setError("Unable to reconcile statement.");
    }
    setSubmitting(false);
  }

  async function handleStatementPayment() {
    const accessToken = getAccessToken();
    if (!accessToken || !summary || !selectedCard || !selectedStatementId) {
      return;
    }
    const sourceAccountId =
      paymentAccountId || selectedCard.default_payment_account_id || "";
    if (!sourceAccountId) {
      setError("Payment account is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");
    const response = await payCreditCardStatement(
      accessToken,
      selectedStatementId,
      {
        source_account_id: sourceAccountId,
        amount: statementPaymentAmount,
        currency: summary.currency,
        transaction_date: transactionDate,
        description: "Credit card statement payment",
      },
    ).catch(() => null);

    if (response?.data) {
      setStatementDetail(response.data);
      setStatementPaymentAmount("0.00");
      setStatus("Statement payment posted.");
      await loadCardDetails(selectedCard.id);
    } else {
      setError("Unable to post statement payment.");
    }
    setSubmitting(false);
  }

  if (loading) {
    return (
      <div className="grid min-h-80 place-items-center bg-[#101512] text-sm font-semibold text-[#9eb1a5]">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-[#d6ff63]" />
          Loading credit cards...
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
                  <WalletCards className="h-5 w-5" />
                </div>
                <h1 className="max-w-3xl text-3xl font-bold tracking-normal text-[#f7fbf5] sm:text-4xl">
                  Credit cards
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#9eb1a5]">
                  Track limits, outstanding balances, statement cycles, and card
                  payments from one focused workspace.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Metric
                  icon={IndianRupee}
                  label="Outstanding"
                  value={formatMoney(
                    summary?.current_outstanding ?? "0.00",
                    summary?.currency,
                  )}
                />
                <Metric
                  icon={CreditCardIcon}
                  label="Available"
                  value={formatMoney(
                    summary?.available_limit ?? "0.00",
                    summary?.currency,
                  )}
                />
                <Metric
                  icon={Sparkles}
                  label="Utilization"
                  value={`${summary?.utilization_percent ?? "0.00"}%`}
                />
              </div>
            </div>
            <div className="grid content-between gap-5 rounded-lg border border-[#304039] bg-[#101512]/70 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase text-[#9eb1a5]">
                    Portfolio limit
                  </p>
                  <p className="mt-2 text-3xl font-bold text-[#f7fbf5]">
                    {formatMoney(String(cardTotals.limit), "INR")}
                  </p>
                </div>
                <Badge className="bg-[#ff7a59] text-[#101512]">
                  {cardTotals.active} active
                </Badge>
              </div>
              <UtilizationBar value={utilization} />
              <div className="grid grid-cols-2 gap-3 text-sm">
                <HeroStat
                  label="Cards"
                  value={String(cards.length).padStart(2, "0")}
                />
                <HeroStat
                  label="Next due"
                  value={nextStatement?.due_date ?? "No cycle"}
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
                <h2 className="text-lg font-bold text-[#f7fbf5]">Cards</h2>
                <p className="text-sm text-[#9eb1a5]">
                  Search, select, and manage one card at a time.
                </p>
              </div>
              <IconButton
                label="Add card"
                onClick={() => setPanelMode("new-card")}
              >
                <Plus className="h-4 w-4" />
              </IconButton>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9eb1a5]" />
              <Input
                className="h-11 border-[#304039] bg-[#17211c] pl-9 text-[#f7fbf5] placeholder:text-[#6d7f74]"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search card, bank, network"
                value={query}
              />
            </div>

            {filteredCards.length === 0 ? (
              <EmptyState>
                <CreditCardIcon className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                  No credit cards found.
                </p>
                <Button
                  className="mt-4 bg-[#d6ff63] text-[#101512]"
                  onClick={() => setPanelMode("new-card")}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  Add card
                </Button>
              </EmptyState>
            ) : (
              <div className="grid gap-3">
                {filteredCards.map((card) => (
                  <CardRow
                    card={card}
                    isSelected={card.id === selectedCard?.id}
                    key={card.id}
                    onClick={() => {
                      setSelectedCardId(card.id);
                      setPanelMode("overview");
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="grid content-start gap-5">
            {selectedCard ? (
              <>
                <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
                  <div className="relative min-h-60 p-5">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(214,255,99,0.18),transparent_36%),radial-gradient(circle_at_90%_10%,rgba(255,122,89,0.18),transparent_32%)]" />
                    <div className="relative grid min-h-52 content-between gap-8">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold uppercase text-[#d6ff63]">
                            {selectedCard.network}
                          </p>
                          <h2 className="mt-2 text-2xl font-bold text-[#f7fbf5]">
                            {selectedCard.name}
                          </h2>
                          <p className="mt-1 text-sm text-[#9eb1a5]">
                            {selectedCard.institution_name ?? "No institution"}
                          </p>
                        </div>
                        <Badge
                          className={cn(
                            "bg-[#253229] text-[#d6ff63]",
                            selectedCard.status !== "ACTIVE" &&
                              "bg-[#3a2a26] text-[#ffb19d]",
                          )}
                        >
                          {selectedCard.status}
                        </Badge>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <CardFact
                          label="Limit"
                          value={formatMoney(
                            summary?.credit_limit ?? selectedCard.credit_limit,
                            summary?.currency ?? selectedCard.account?.currency,
                          )}
                        />
                        <CardFact
                          label="Outstanding"
                          value={formatMoney(
                            summary?.current_outstanding ?? "0.00",
                            summary?.currency ?? selectedCard.account?.currency,
                          )}
                        />
                        <CardFact
                          label="Due day"
                          value={`${selectedCard.due_day}`}
                        />
                      </div>
                      <div className="flex items-end justify-between gap-4">
                        <p className="font-mono text-lg font-semibold text-[#f7fbf5]">
                          {selectedCard.card_number_mask ??
                            "**** **** **** ----"}
                        </p>
                        <p className="text-right text-xs font-bold uppercase text-[#9eb1a5]">
                          Bill day {selectedCard.billing_day}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : null}

            {selectedCard || panelMode === "new-card" ? (
              <ActionPanel
                action={action}
                amount={amount}
                billingDay={billingDay}
                cardNumber={cardNumber}
                categoryId={categoryId}
                creditLimit={creditLimit}
                currency={currency}
                defaultPaymentAccountId={defaultPaymentAccountId}
                description={description}
                dueDay={dueDay}
                expenseCategories={expenseCategories}
                institution={institution}
                merchants={merchants}
                merchantId={merchantId}
                name={name}
                network={network}
                panelMode={panelMode}
                paymentAccountId={paymentAccountId}
                paymentAccounts={paymentAccounts}
                selectedCard={selectedCard}
                selectedStatementId={selectedStatementId}
                setAction={setAction}
                setAmount={setAmount}
                setBillingDay={setBillingDay}
                setCardNumber={setCardNumber}
                setCategoryId={setCategoryId}
                setCreditLimit={setCreditLimit}
                setCurrency={setCurrency}
                setDefaultPaymentAccountId={setDefaultPaymentAccountId}
                setDescription={setDescription}
                setDueDay={setDueDay}
                setInstitution={setInstitution}
                setMerchantId={setMerchantId}
                setName={setName}
                setNetwork={setNetwork}
                setPanelMode={setPanelMode}
                setPaymentAccountId={setPaymentAccountId}
                setSelectedStatementId={setSelectedStatementId}
                setStatementDueDate={setStatementDueDate}
                setStatementEndDate={setStatementEndDate}
                setStatementMinimumDue={setStatementMinimumDue}
                setStatementPaymentAmount={setStatementPaymentAmount}
                setStatementStartDate={setStatementStartDate}
                setTransactionDate={setTransactionDate}
                statementDetail={statementDetail}
                statementDueDate={statementDueDate}
                statementEndDate={statementEndDate}
                statementMinimumDue={statementMinimumDue}
                statementPaymentAmount={statementPaymentAmount}
                statements={statements}
                statementStartDate={statementStartDate}
                submitting={submitting}
                summary={summary}
                transactionDate={transactionDate}
                transactions={transactions}
                activityTotals={activityTotals}
                onCreateCard={handleCreateCard}
                onCreateStatement={handleCreateStatement}
                onGenerateStatement={handleGenerateStatement}
                onPostActivity={handleCardAction}
                onReconcileStatement={handleReconcileStatement}
                onStatementPayment={handleStatementPayment}
              />
            ) : (
              <EmptyState>
                <CreditCardIcon className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
                  Add a credit card to start tracking.
                </p>
                <Button
                  className="mt-4 bg-[#d6ff63] text-[#101512]"
                  onClick={() => setPanelMode("new-card")}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  Add card
                </Button>
              </EmptyState>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function ActionPanel({
  action,
  activityTotals,
  amount,
  billingDay,
  cardNumber,
  categoryId,
  creditLimit,
  currency,
  defaultPaymentAccountId,
  description,
  dueDay,
  expenseCategories,
  institution,
  merchants,
  merchantId,
  name,
  network,
  panelMode,
  paymentAccountId,
  paymentAccounts,
  selectedCard,
  selectedStatementId,
  setAction,
  setAmount,
  setBillingDay,
  setCardNumber,
  setCategoryId,
  setCreditLimit,
  setCurrency,
  setDefaultPaymentAccountId,
  setDescription,
  setDueDay,
  setInstitution,
  setMerchantId,
  setName,
  setNetwork,
  setPanelMode,
  setPaymentAccountId,
  setSelectedStatementId,
  setStatementDueDate,
  setStatementEndDate,
  setStatementMinimumDue,
  setStatementPaymentAmount,
  setStatementStartDate,
  setTransactionDate,
  statementDetail,
  statementDueDate,
  statementEndDate,
  statementMinimumDue,
  statementPaymentAmount,
  statements,
  statementStartDate,
  submitting,
  summary,
  transactionDate,
  transactions,
  onCreateCard,
  onCreateStatement,
  onGenerateStatement,
  onPostActivity,
  onReconcileStatement,
  onStatementPayment,
}: ActionPanelProps) {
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
          onClick={() => setPanelMode("new-card")}
          type="button"
        >
          <Plus className="h-4 w-4" />
          Add card
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-4">
        <ModeButton
          icon={Sparkles}
          isActive={panelMode === "overview"}
          label="Overview"
          onClick={() => setPanelMode("overview")}
        />
        <ModeButton
          icon={CreditCardIcon}
          isActive={panelMode === "new-card"}
          label="Add"
          onClick={() => setPanelMode("new-card")}
        />
        <ModeButton
          icon={Send}
          isActive={panelMode === "activity"}
          label="Activity"
          onClick={() => setPanelMode("activity")}
        />
        <ModeButton
          icon={ReceiptText}
          isActive={panelMode === "statement"}
          label="Cycle"
          onClick={() => setPanelMode("statement")}
        />
      </div>

      {panelMode === "new-card" ? (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onCreateCard}>
          <DarkLabel>
            Card name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setName(event.target.value)}
              value={name}
            />
          </DarkLabel>
          <DarkLabel>
            Institution
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setInstitution(event.target.value)}
              value={institution}
            />
          </DarkLabel>
          <DarkLabel>
            Card number
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5] placeholder:text-[#6d7f74]"
              onChange={(event) => setCardNumber(event.target.value)}
              placeholder="Stored as last four only"
              value={cardNumber}
            />
          </DarkLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <DarkSelect
              label="Network"
              onChange={(value) => setNetwork(value as CardNetwork)}
              value={network}
            >
              {networks.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </DarkSelect>
            <DarkLabel>
              Credit limit
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setCreditLimit(event.target.value)}
                value={creditLimit}
              />
            </DarkLabel>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <DarkLabel>
              Currency
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                maxLength={3}
                onChange={(event) =>
                  setCurrency(event.target.value.toUpperCase())
                }
                value={currency}
              />
            </DarkLabel>
            <DarkLabel>
              Billing
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                max={31}
                min={1}
                onChange={(event) => setBillingDay(Number(event.target.value))}
                type="number"
                value={billingDay}
              />
            </DarkLabel>
            <DarkLabel>
              Due
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                max={31}
                min={1}
                onChange={(event) => setDueDay(Number(event.target.value))}
                type="number"
                value={dueDay}
              />
            </DarkLabel>
          </div>
          <DarkSelect
            label="Default payment account"
            onChange={setDefaultPaymentAccountId}
            value={defaultPaymentAccountId}
          >
            <option value="">None</option>
            {paymentAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </option>
            ))}
          </DarkSelect>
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
            Create card
          </Button>
        </form>
      ) : null}

      {panelMode === "activity" ? (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onPostActivity}>
          <div className="grid grid-cols-3 gap-2">
            {actions.map((item) => (
              <ModeButton
                icon={item.icon}
                isActive={action === item.value}
                key={item.value}
                label={item.label}
                onClick={() => setAction(item.value)}
              />
            ))}
          </div>
          <DarkLabel>
            Description
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setDescription(event.target.value)}
              value={description}
            />
          </DarkLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <DarkLabel>
              Date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setTransactionDate(event.target.value)}
                type="date"
                value={transactionDate}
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
          {action === "PAYMENT" ? (
            <DarkSelect
              label="Payment account"
              onChange={setPaymentAccountId}
              value={paymentAccountId}
            >
              {paymentAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.currency}
                </option>
              ))}
            </DarkSelect>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <DarkSelect
                label="Category"
                onChange={setCategoryId}
                value={categoryId}
              >
                <option value="">No category</option>
                {expenseCategories.map((category) => (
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
          )}
          <Button
            className="bg-[#d6ff63] text-[#101512] md:col-span-2"
            disabled={submitting || !selectedCard}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Post {getActionLabel(action)}
          </Button>
        </form>
      ) : null}

      {panelMode === "statement" ? (
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <form className="grid gap-4" onSubmit={onCreateStatement}>
            <div className="grid gap-3 sm:grid-cols-2">
              <DarkLabel>
                Start
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  onChange={(event) =>
                    setStatementStartDate(event.target.value)
                  }
                  type="date"
                  value={statementStartDate}
                />
              </DarkLabel>
              <DarkLabel>
                End
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  onChange={(event) => setStatementEndDate(event.target.value)}
                  type="date"
                  value={statementEndDate}
                />
              </DarkLabel>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <DarkLabel>
                Due
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  onChange={(event) => setStatementDueDate(event.target.value)}
                  type="date"
                  value={statementDueDate}
                />
              </DarkLabel>
              <DarkLabel>
                Minimum due
                <Input
                  className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                  inputMode="decimal"
                  onChange={(event) =>
                    setStatementMinimumDue(event.target.value)
                  }
                  value={statementMinimumDue}
                />
              </DarkLabel>
            </div>
            <Button
              className="bg-[#ff7a59] text-[#101512]"
              disabled={submitting || !selectedCard}
              type="submit"
            >
              <Plus className="h-4 w-4" />
              Create cycle
            </Button>
          </form>

          <div className="grid content-start gap-3 border-t border-[#304039] pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
            <DarkSelect
              label="Statement"
              onChange={setSelectedStatementId}
              value={selectedStatementId}
            >
              <option value="">No statement selected</option>
              {statements.map((statement) => (
                <option key={statement.id} value={statement.id}>
                  {statement.statement_start_date} to{" "}
                  {statement.statement_end_date}
                </option>
              ))}
            </DarkSelect>

            {statementDetail ? (
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <MiniMetric
                    label="Balance"
                    value={formatMoney(
                      statementDetail.statement.statement_balance,
                      summary?.currency,
                    )}
                  />
                  <MiniMetric
                    label="Remaining"
                    value={formatMoney(
                      statementDetail.remaining_due,
                      summary?.currency,
                    )}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="bg-[#253229] text-[#d6ff63]"
                    disabled={submitting || !selectedStatementId}
                    onClick={onGenerateStatement}
                    type="button"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Generate
                  </Button>
                  <Button
                    className="bg-[#253229] text-[#d6ff63]"
                    disabled={submitting || !selectedStatementId}
                    onClick={onReconcileStatement}
                    type="button"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Reconcile
                  </Button>
                </div>
                <DarkSelect
                  label="Payment account"
                  onChange={setPaymentAccountId}
                  value={paymentAccountId}
                >
                  {paymentAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {account.currency}
                    </option>
                  ))}
                </DarkSelect>
                <DarkLabel>
                  Payment amount
                  <Input
                    className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                    inputMode="decimal"
                    onChange={(event) =>
                      setStatementPaymentAmount(event.target.value)
                    }
                    value={statementPaymentAmount}
                  />
                </DarkLabel>
                <Button
                  className="bg-[#d6ff63] text-[#101512]"
                  disabled={submitting || !selectedStatementId}
                  onClick={onStatementPayment}
                  type="button"
                >
                  <Send className="h-4 w-4" />
                  Pay statement
                </Button>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-[#304039] p-4 text-sm font-semibold text-[#9eb1a5]">
                Create or select a statement cycle.
              </p>
            )}
          </div>
        </div>
      ) : null}

      {panelMode === "overview" ? (
        <div className="grid gap-5">
          {selectedCard ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <MiniMetric
                  label="Purchases"
                  value={formatMoney(
                    String(activityTotals.purchases),
                    summary?.currency,
                  )}
                />
                <MiniMetric
                  label="Refunds"
                  value={formatMoney(
                    String(activityTotals.refunds),
                    summary?.currency,
                  )}
                />
                <MiniMetric
                  label="Statement due"
                  value={statementDetail?.statement.due_date ?? "No cycle"}
                />
                <MiniMetric
                  label="Remaining due"
                  value={formatMoney(
                    statementDetail?.remaining_due ?? "0.00",
                    summary?.currency,
                  )}
                />
              </div>
              <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
                <div className="grid content-start gap-4 rounded-lg border border-[#304039] bg-[#101512] p-4">
                  <DetailRow label="Account">
                    {selectedCard.account?.name ?? "Linked card account"}
                  </DetailRow>
                  <DetailRow label="Available">
                    {formatMoney(
                      summary?.available_limit ?? "0.00",
                      summary?.currency ?? selectedCard.account?.currency,
                    )}
                  </DetailRow>
                  <DetailRow label="Rewards">
                    {Number(selectedCard.reward_points).toLocaleString("en-IN")}{" "}
                    pts
                  </DetailRow>
                  <DetailRow label="Cashback">
                    {formatMoney(
                      selectedCard.cashback_balance,
                      selectedCard.account?.currency,
                    )}
                  </DetailRow>
                  <DetailRow label="Annual fee">
                    {selectedCard.annual_fee
                      ? formatMoney(
                          selectedCard.annual_fee,
                          selectedCard.account?.currency,
                        )
                      : "Not set"}
                  </DetailRow>
                </div>
                <ActivityList
                  currency={summary?.currency ?? selectedCard.account?.currency}
                  transactions={transactions}
                />
              </div>
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-[#304039] p-4 text-sm font-semibold text-[#9eb1a5]">
              Select or add a card to see quick details.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

type ActionPanelProps = {
  action: CardAction;
  activityTotals: { purchases: number; refunds: number };
  amount: string;
  billingDay: number;
  cardNumber: string;
  categoryId: string;
  creditLimit: string;
  currency: string;
  defaultPaymentAccountId: string;
  description: string;
  dueDay: number;
  expenseCategories: Category[];
  institution: string;
  merchants: Merchant[];
  merchantId: string;
  name: string;
  network: CardNetwork;
  panelMode: PanelMode;
  paymentAccountId: string;
  paymentAccounts: Account[];
  selectedCard: CreditCard | null;
  selectedStatementId: string;
  statementDetail: CreditCardStatementDetail | null;
  statementDueDate: string;
  statementEndDate: string;
  statementMinimumDue: string;
  statementPaymentAmount: string;
  statements: CreditCardStatement[];
  statementStartDate: string;
  submitting: boolean;
  summary: CreditCardSummary | null;
  transactionDate: string;
  transactions: MoneyTransaction[];
  setAction: (value: CardAction) => void;
  setAmount: (value: string) => void;
  setBillingDay: (value: number) => void;
  setCardNumber: (value: string) => void;
  setCategoryId: (value: string) => void;
  setCreditLimit: (value: string) => void;
  setCurrency: (value: string) => void;
  setDefaultPaymentAccountId: (value: string) => void;
  setDescription: (value: string) => void;
  setDueDay: (value: number) => void;
  setInstitution: (value: string) => void;
  setMerchantId: (value: string) => void;
  setName: (value: string) => void;
  setNetwork: (value: CardNetwork) => void;
  setPanelMode: (value: PanelMode) => void;
  setPaymentAccountId: (value: string) => void;
  setSelectedStatementId: (value: string) => void;
  setStatementDueDate: (value: string) => void;
  setStatementEndDate: (value: string) => void;
  setStatementMinimumDue: (value: string) => void;
  setStatementPaymentAmount: (value: string) => void;
  setStatementStartDate: (value: string) => void;
  setTransactionDate: (value: string) => void;
  onCreateCard: (event: FormEvent<HTMLFormElement>) => void;
  onCreateStatement: (event: FormEvent<HTMLFormElement>) => void;
  onGenerateStatement: () => void;
  onPostActivity: (event: FormEvent<HTMLFormElement>) => void;
  onReconcileStatement: () => void;
  onStatementPayment: () => void;
};

function CardRow({
  card,
  isSelected,
  onClick,
}: {
  card: CreditCard;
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
            {card.name}
          </p>
          <p className="mt-1 truncate text-sm text-[#9eb1a5]">
            {card.institution_name ?? card.network}
          </p>
        </div>
        <span className="rounded-lg bg-[#253229] px-2.5 py-1 text-xs font-bold text-[#d6ff63]">
          {card.network}
        </span>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase text-[#9eb1a5]">Limit</p>
          <p className="mt-1 text-sm font-bold text-[#f7fbf5]">
            {formatMoney(card.credit_limit, card.account?.currency)}
          </p>
        </div>
        <p className="font-mono text-sm font-semibold text-[#f7fbf5]">
          {card.card_number_mask ?? "**** ----"}
        </p>
      </div>
    </button>
  );
}

function ActivityList({
  currency,
  transactions,
}: {
  currency?: string;
  transactions: MoneyTransaction[];
}) {
  return (
    <div className="rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#f7fbf5]">
            Card transactions
          </h3>
          <p className="text-sm text-[#9eb1a5]">
            Payments are transfers, purchases are expenses.
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">
          {transactions.length}
        </Badge>
      </div>

      {transactions.length === 0 ? (
        <EmptyState>
          <ReceiptText className="mx-auto h-7 w-7 text-[#d6ff63]" />
          <p className="mt-3 text-sm font-semibold text-[#f7fbf5]">
            No card activity yet.
          </p>
        </EmptyState>
      ) : (
        <div className="grid gap-2">
          {transactions.map((item) => {
            const split = primarySplit(item);
            const entryAmount =
              split?.amount ?? item.transaction.entries[0]?.amount ?? "0";
            const entryCurrency =
              split?.currency ??
              item.transaction.entries[0]?.currency ??
              currency;
            return (
              <div
                className="grid gap-2 border-t border-[#304039] py-3 first:border-t-0 first:pt-0 last:pb-0"
                key={item.transaction.id}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#f7fbf5]">
                      {item.transaction.description}
                    </p>
                    <p className="mt-1 truncate text-xs font-semibold text-[#9eb1a5]">
                      {item.transaction.transaction_date}
                      {split?.category ? ` · ${split.category.name}` : ""}
                      {split?.merchant ? ` · ${split.merchant.name}` : ""}
                    </p>
                  </div>
                  <p className="shrink-0 text-right text-sm font-bold text-[#f7fbf5]">
                    {formatMoney(entryAmount, entryCurrency)}
                  </p>
                </div>
                <span className="w-fit rounded-lg bg-[#253229] px-2.5 py-1 text-xs font-bold text-[#d6ff63]">
                  {split?.split_type ?? item.transaction.status}
                </span>
              </div>
            );
          })}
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

function UtilizationBar({ value }: { value: number }) {
  const normalized = Math.max(0, Math.min(value, 100));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase text-[#9eb1a5]">
        <span>Utilization</span>
        <span>{normalized.toFixed(1)}%</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-[#253229]">
        <div
          className="h-full rounded-full bg-[#d6ff63]"
          style={{ width: `${normalized}%` }}
        />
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
  if (panelMode === "new-card") return "Add credit card";
  if (panelMode === "activity") return "Post activity";
  if (panelMode === "statement") return "Statement cycle";
  return "Card details";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "new-card") return "Create a linked credit card account.";
  if (panelMode === "activity")
    return "Record purchases, refunds, or payments.";
  if (panelMode === "statement") return "Create and settle billing cycles.";
  return "Key settings for the selected card.";
}

function getActionLabel(action: CardAction) {
  return action.toLowerCase();
}

function primarySplit(item: MoneyTransaction) {
  return item.splits[0] ?? null;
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
