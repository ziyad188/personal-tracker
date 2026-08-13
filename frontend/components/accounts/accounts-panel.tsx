"use client";

import {
  Archive,
  Building2,
  CreditCard,
  Edit3,
  Landmark,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useToast } from "@/components/providers/toast-provider";
import { getErrorMessage } from "@/lib/api/error";
import {
  archiveAccount,
  createAccount,
  listAccounts,
  updateAccount,
  type Account,
  type AccountListSummary,
  type AccountType,
} from "@/lib/api/accounts";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const accountTypes: Array<{
  value: AccountType;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "BANK", label: "Bank", icon: Landmark },
  { value: "CASH", label: "Cash", icon: Wallet },
  { value: "WALLET", label: "Wallet", icon: Wallet },
  { value: "CREDIT_CARD", label: "Credit card", icon: CreditCard },
  { value: "INVESTMENT", label: "Investment", icon: ShieldCheck },
  { value: "LIABILITY", label: "Liability", icon: Archive },
  { value: "RECEIVABLE", label: "Receivable", icon: Building2 },
  { value: "FIXED_DEPOSIT", label: "Fixed deposit", icon: Landmark },
  { value: "RECURRING_DEPOSIT", label: "Recurring deposit", icon: Landmark },
];

type AccountForm = {
  name: string;
  account_type: AccountType;
  institution_name: string;
  currency: string;
  current_balance: string;
  available_balance: string;
  account_number: string;
  include_in_net_worth: boolean;
  include_in_safe_to_spend: boolean;
};

type FormMode = "closed" | "create" | "edit";
type TypeFilter = "ALL" | AccountType;

const initialForm: AccountForm = {
  name: "",
  account_type: "BANK",
  institution_name: "",
  currency: "INR",
  current_balance: "0.00",
  available_balance: "",
  account_number: "",
  include_in_net_worth: true,
  include_in_safe_to_spend: true,
};

const emptySummary: AccountListSummary = {
  active_count: 0,
  archived_count: 0,
  net_worth_total: "0.00",
  safe_to_spend_total: "0.00",
  by_type: {},
};

export function AccountsPanel() {
  const confirm = useConfirm();
  const toast = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [summary, setSummary] = useState<AccountListSummary>(emptySummary);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<FormMode>("closed");
  const [form, setForm] = useState<AccountForm>(initialForm);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectedAccount = useMemo(
    () => accounts.find((account) => account.id === selectedId) ?? accounts[0],
    [accounts, selectedId],
  );

  const visibleAccounts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return accounts;
    return accounts.filter((account) => {
      const values = [
        account.name,
        account.currency,
        account.account_type,
        account.status,
        account.institution?.name ?? "",
        account.account_number_mask ?? "",
      ];
      return values.some((value) =>
        value.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [accounts, query]);

  const selectedType = selectedAccount
    ? getAccountTypeMeta(selectedAccount.account_type)
    : null;

  useEffect(() => {
    void loadAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeArchived, typeFilter]);

  async function loadAccounts() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage accounts.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const response = await listAccounts(
      accessToken,
      includeArchived,
      typeFilter === "ALL" ? undefined : typeFilter,
    ).catch(() => {
      setError("Unable to load accounts.");
      return null;
    });

    if (response?.data) {
      const accountData = response.data;
      setAccounts(accountData.accounts);
      setSummary(accountData.summary);
      setSelectedId((currentId) => {
        if (accountData.accounts.some((account) => account.id === currentId)) {
          return currentId;
        }
        return accountData.accounts[0]?.id ?? null;
      });
    }
    setLoading(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to save accounts.");
      return;
    }
    if (!form.name.trim()) {
      setError("Account name is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatus("");

    const payload = {
      name: form.name.trim(),
      account_type: form.account_type,
      currency: form.currency.toUpperCase(),
      institution_name: form.institution_name.trim() || null,
      current_balance: form.current_balance || "0.00",
      available_balance: form.available_balance || null,
      account_number: form.account_number || null,
      include_in_net_worth: form.include_in_net_worth,
      include_in_safe_to_spend: form.include_in_safe_to_spend,
    };

    const response =
      formMode === "edit" && selectedAccount
        ? await updateAccount(accessToken, selectedAccount.id, payload).catch(
            () => {
              setError("Unable to update account.");
              return null;
            },
          )
        : await createAccount(accessToken, payload).catch(() => {
            setError("Unable to create account.");
            return null;
          });

    if (response?.data) {
      setSelectedId(response.data.id);
      setStatus(formMode === "edit" ? "Account updated." : "Account created.");
      closeForm();
      await loadAccounts();
    }
    setSubmitting(false);
  }

  async function handleArchive(accountId: string, accountName: string) {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to archive accounts.");
      return;
    }

    const confirmed = await confirm({
      title: `Archive "${accountName}"?`,
      description:
        "Archived accounts are hidden from lists by default but can be restored later.",
      confirmLabel: "Archive",
      destructive: true,
    });
    if (!confirmed) return;

    setArchivingId(accountId);
    setError("");
    setStatus("");
    let lastError: unknown = null;
    const response = await archiveAccount(accessToken, accountId).catch(
      (err) => {
        lastError = err;
        return null;
      },
    );

    if (response?.data) {
      toast.success(`${accountName} archived.`);
      await loadAccounts();
    } else {
      toast.error(getErrorMessage(lastError, "Unable to archive account."));
    }
    setArchivingId(null);
  }

  function openCreateForm() {
    setForm(initialForm);
    setFormMode("create");
    setError("");
    setStatus("");
  }

  function openEditForm(account: Account) {
    setSelectedId(account.id);
    setForm({
      name: account.name,
      account_type: account.account_type,
      institution_name: account.institution?.name ?? "",
      currency: account.currency,
      current_balance: account.current_balance,
      available_balance: account.available_balance ?? "",
      account_number: "",
      include_in_net_worth: account.include_in_net_worth,
      include_in_safe_to_spend: account.include_in_safe_to_spend,
    });
    setFormMode("edit");
    setError("");
    setStatus("");
  }

  function closeForm() {
    setFormMode("closed");
    setForm(initialForm);
  }

  return (
    <div className="grid gap-6">
      <section className="overflow-hidden rounded-lg bg-[#d9ff63] text-[#111b16]">
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto]">
          <div>
            <p className="text-sm font-bold uppercase text-[#425740]">
              Accounts
            </p>
            <h1 className="mt-2 text-4xl font-semibold tracking-normal sm:text-5xl">
              {formatMoney(summary.net_worth_total)}
            </h1>
            <p className="mt-3 max-w-xl text-sm font-semibold text-[#425740]">
              Track bank, cash, wallet, investment, card, and liability accounts
              from one workspace.
            </p>
          </div>

          <div className="grid min-w-0 gap-4 rounded-lg bg-[#111b16] p-5 text-[#f7fbf5] sm:min-w-72">
            <SummaryMetric
              label="Active"
              value={String(summary.active_count)}
            />
            <SummaryMetric
              label="Safe to spend"
              value={formatMoney(summary.safe_to_spend_total)}
            />
            <SummaryMetric
              label="Archived"
              value={String(summary.archived_count)}
            />
            <Button
              className="mt-1 h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
              onClick={openCreateForm}
              type="button"
            >
              Add account
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af]">
          {error}
        </div>
      ) : null}
      {status ? (
        <div className="rounded-lg border border-[#d9ff63]/30 bg-[#17231e] px-3 py-2 text-sm font-semibold text-[#d9ff63]">
          {status}
        </div>
      ) : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="grid gap-5 rounded-lg bg-[#17231e] p-5 text-[#f7fbf5] sm:p-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-normal">
                Account list
              </h2>
              <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
                Select an account to inspect balances, flags, and identifiers.
              </p>
            </div>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#24362e] px-3 text-sm font-bold text-[#d9ff63] hover:bg-[#304039]"
              onClick={openCreateForm}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="relative block min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
              <Input
                className="h-11 border-[#304039] bg-[#111b16] pl-10 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search accounts"
                value={query}
              />
            </label>
            <select
              className="h-11 min-w-[150px] flex-1 rounded-lg border border-[#304039] bg-[#111b16] px-3 text-sm font-semibold text-[#e8f1e8] outline-none"
              onChange={(event) =>
                setTypeFilter(event.target.value as TypeFilter)
              }
              value={typeFilter}
            >
              <option value="ALL">All types</option>
              {accountTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
            <label className="flex h-11 shrink-0 items-center gap-2 rounded-lg bg-[#111b16] px-3 text-sm font-semibold text-[#9eb1a5]">
              <input
                checked={includeArchived}
                onChange={(event) => setIncludeArchived(event.target.checked)}
                type="checkbox"
              />
              Archived
            </label>
          </div>

          {loading ? (
            <div
              className="grid gap-2"
              role="status"
              aria-label="Loading accounts"
            >
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : visibleAccounts.length === 0 ? (
            <EmptyState>
              <Building2 className="h-6 w-6 text-[#d9ff63]" />
              <span className="mt-3 block text-sm font-semibold">
                No accounts found.
              </span>
              <span className="mt-1 block text-sm text-[#9eb1a5]">
                Add an account or adjust filters to see more results.
              </span>
              <button
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#d9ff63] px-4 text-sm font-bold text-[#111b16]"
                onClick={openCreateForm}
                type="button"
              >
                <Plus className="h-4 w-4" />
                Add account
              </button>
            </EmptyState>
          ) : (
            <div className="grid gap-1">
              {visibleAccounts.map((account) => (
                <AccountRow
                  account={account}
                  archiving={archivingId === account.id}
                  key={account.id}
                  onArchive={() => void handleArchive(account.id, account.name)}
                  onEdit={() => openEditForm(account)}
                  onSelect={() => setSelectedId(account.id)}
                  selected={selectedAccount?.id === account.id}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="grid content-start gap-5">
          {formMode !== "closed" ? (
            <AccountFormPanel
              form={form}
              mode={formMode}
              onClose={closeForm}
              onSubmit={handleSubmit}
              setForm={setForm}
              submitting={submitting}
            />
          ) : selectedAccount ? (
            <AccountDetailPanel
              account={selectedAccount}
              icon={selectedType?.icon ?? Landmark}
              onArchive={() =>
                void handleArchive(selectedAccount.id, selectedAccount.name)
              }
              onEdit={() => openEditForm(selectedAccount)}
              archiving={archivingId === selectedAccount.id}
            />
          ) : (
            <EmptyState>Select an account to see details.</EmptyState>
          )}
        </aside>
      </section>
    </div>
  );
}

function AccountRow({
  account,
  archiving,
  onArchive,
  onEdit,
  onSelect,
  selected,
}: {
  account: Account;
  archiving: boolean;
  onArchive: () => void;
  onEdit: () => void;
  onSelect: () => void;
  selected: boolean;
}) {
  const type = getAccountTypeMeta(account.account_type);
  const Icon = type.icon;

  return (
    <div
      className={cn(
        "grid gap-3 rounded-lg border px-3 py-3 transition md:grid-cols-[minmax(0,1.2fr)_160px_160px_auto]",
        selected
          ? "border-[#d9ff63] bg-[#1f3328]"
          : "border-transparent bg-transparent hover:bg-[#1d2b24]",
      )}
    >
      <button
        className="flex min-w-0 items-center gap-3 text-left"
        onClick={onSelect}
        type="button"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[#24362e] text-[#d9ff63]">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-[#f7fbf5]">
            {account.name}
          </span>
          <span className="mt-1 block truncate text-xs font-medium text-[#9eb1a5]">
            {type.label}
            {account.institution ? ` · ${account.institution.name}` : ""}
          </span>
        </span>
      </button>

      <button
        className="grid content-center text-left"
        onClick={onSelect}
        type="button"
      >
        <span className="text-xs font-bold uppercase text-[#9eb1a5]">
          Balance
        </span>
        <span className="mt-1 text-sm font-semibold text-[#f7fbf5]">
          {formatMoney(account.current_balance, account.currency)}
        </span>
      </button>

      <button
        className="grid content-center text-left"
        onClick={onSelect}
        type="button"
      >
        <span className="text-xs font-bold uppercase text-[#9eb1a5]">
          Status
        </span>
        <span
          className={cn(
            "mt-1 w-fit rounded-lg px-2 py-1 text-xs font-bold",
            account.status === "ACTIVE"
              ? "bg-[#d9ff63] text-[#111b16]"
              : "bg-[#304039] text-[#9eb1a5]",
          )}
        >
          {account.status}
        </span>
      </button>

      <div className="flex items-center gap-2 lg:justify-end">
        <button
          aria-label={`Edit ${account.name}`}
          className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#d9ff63] hover:bg-[#304039]"
          onClick={onEdit}
          type="button"
        >
          <Edit3 className="h-4 w-4" />
        </button>
        {account.status === "ACTIVE" ? (
          <button
            aria-label={`Archive ${account.name}`}
            className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#fb7185] hover:bg-[#3a171f]"
            disabled={archiving}
            onClick={onArchive}
            type="button"
          >
            {archiving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AccountDetailPanel({
  account,
  archiving,
  icon: Icon,
  onArchive,
  onEdit,
}: {
  account: Account;
  archiving: boolean;
  icon: LucideIcon;
  onArchive: () => void;
  onEdit: () => void;
}) {
  return (
    <section className="rounded-lg bg-[#17231e] p-5 text-[#f7fbf5] sm:p-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <span className="mb-4 grid h-12 w-12 place-items-center rounded-lg bg-[#24362e] text-[#d9ff63]">
            <Icon className="h-5 w-5" />
          </span>
          <h3 className="truncate text-2xl font-semibold tracking-normal">
            {account.name}
          </h3>
          <p className="mt-1 text-sm font-medium text-[#9eb1a5]">
            {getAccountTypeMeta(account.account_type).label}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            aria-label="Edit account"
            className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#d9ff63] hover:bg-[#304039]"
            onClick={onEdit}
            type="button"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          {account.status === "ACTIVE" ? (
            <button
              aria-label="Archive account"
              className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#fb7185] hover:bg-[#3a171f]"
              disabled={archiving}
              onClick={onArchive}
              type="button"
            >
              {archiving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
            </button>
          ) : null}
        </div>
      </div>

      <div className="mb-7">
        <p className="text-xs font-bold uppercase text-[#9eb1a5]">
          Current balance
        </p>
        <p className="mt-1 text-4xl font-semibold">
          {formatMoney(account.current_balance, account.currency)}
        </p>
      </div>

      <dl className="grid gap-4">
        <Detail label="Available balance">
          {account.available_balance
            ? formatMoney(account.available_balance, account.currency)
            : "Not set"}
        </Detail>
        <Detail label="Institution">
          {account.institution?.name ?? "Not set"}
        </Detail>
        <Detail label="Masked number">
          {account.account_number_mask ?? "Not set"}
        </Detail>
        <Detail label="Net worth">
          {account.include_in_net_worth ? "Included" : "Excluded"}
        </Detail>
        <Detail label="Safe to spend">
          {account.include_in_safe_to_spend ? "Included" : "Excluded"}
        </Detail>
      </dl>
    </section>
  );
}

function AccountFormPanel({
  form,
  mode,
  onClose,
  onSubmit,
  setForm,
  submitting,
}: {
  form: AccountForm;
  mode: Exclude<FormMode, "closed">;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setForm: React.Dispatch<React.SetStateAction<AccountForm>>;
  submitting: boolean;
}) {
  return (
    <form
      className="grid content-start gap-4 rounded-lg bg-[#17231e] p-5 text-[#f7fbf5] sm:p-6"
      onSubmit={onSubmit}
    >
      <div className="mb-1 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-[#d9ff63]">
            {mode === "edit" ? "Edit account" : "New account"}
          </p>
          <h3 className="mt-1 text-2xl font-semibold tracking-normal">
            {mode === "edit" ? "Update details" : "Add account"}
          </h3>
        </div>
        <button
          aria-label="Close account form"
          className="grid h-10 w-10 place-items-center rounded-lg bg-[#24362e] text-[#9eb1a5] hover:bg-[#304039] hover:text-[#f7fbf5]"
          onClick={onClose}
          type="button"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <DarkLabel>
        Account name
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) =>
            setForm((current) => ({ ...current, name: event.target.value }))
          }
          placeholder="Salary checking"
          value={form.name}
        />
      </DarkLabel>

      <div className="grid gap-4 sm:grid-cols-2">
        <DarkLabel>
          Type
          <select
            className="h-11 rounded-lg border border-[#304039] bg-[#111b16] px-3 text-sm font-semibold text-[#e8f1e8] outline-none"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                account_type: event.target.value as AccountType,
              }))
            }
            value={form.account_type}
          >
            {accountTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </DarkLabel>
        <DarkLabel>
          Currency
          <Input
            className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
            maxLength={3}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                currency: event.target.value.toUpperCase(),
              }))
            }
            value={form.currency}
          />
        </DarkLabel>
      </div>

      <DarkLabel>
        Institution
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              institution_name: event.target.value,
            }))
          }
          placeholder="Bank or provider name"
          value={form.institution_name}
        />
      </DarkLabel>

      <div className="grid gap-4 sm:grid-cols-2">
        <DarkLabel>
          Current balance
          <Input
            className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
            inputMode="decimal"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                current_balance: event.target.value,
              }))
            }
            value={form.current_balance}
          />
        </DarkLabel>
        <DarkLabel>
          Available balance
          <Input
            className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
            inputMode="decimal"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                available_balance: event.target.value,
              }))
            }
            placeholder="Optional"
            value={form.available_balance}
          />
        </DarkLabel>
      </div>

      <DarkLabel>
        Account number
        <Input
          className="h-11 border-[#304039] bg-[#111b16] text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              account_number: event.target.value,
            }))
          }
          placeholder={
            mode === "edit"
              ? "Leave blank to keep existing"
              : "Stored as last four only"
          }
          value={form.account_number}
        />
      </DarkLabel>

      <div className="grid gap-3 rounded-lg bg-[#111b16] p-3">
        <label className="flex items-center gap-3 text-sm font-semibold text-[#dce7de]">
          <input
            checked={form.include_in_net_worth}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                include_in_net_worth: event.target.checked,
              }))
            }
            type="checkbox"
          />
          Include in net worth
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold text-[#dce7de]">
          <input
            checked={form.include_in_safe_to_spend}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                include_in_safe_to_spend: event.target.checked,
              }))
            }
            type="checkbox"
          />
          Include in safe to spend
        </label>
      </div>

      <Button
        className="h-11 justify-between bg-[#d9ff63] text-[#111b16] hover:bg-[#c9ef59]"
        disabled={submitting}
        type="submit"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : mode === "edit" ? (
          <Edit3 className="h-4 w-4" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        {mode === "edit" ? "Save changes" : "Create account"}
      </Button>
    </form>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-4 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0">
      <span className="shrink-0 text-xs font-bold uppercase text-[#9eb1a5]">
        {label}
      </span>
      <span className="min-w-0 truncate text-sm font-semibold text-[#f7fbf5]">
        {value}
      </span>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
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

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="text-sm font-semibold text-[#e8f1e8]">{children}</Label>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-72 place-items-center rounded-lg border border-dashed border-[#304039] px-4 text-center">
      <div>{children}</div>
    </div>
  );
}

function getAccountTypeMeta(accountType: AccountType) {
  return (
    accountTypes.find((type) => type.value === accountType) ?? accountTypes[0]
  );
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
