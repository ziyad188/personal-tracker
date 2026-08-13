"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Landmark,
  Layers3,
  LineChart,
  Loader2,
  Plus,
  Repeat,
  Search,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/components/providers/settings-provider";
import { listAccounts, type Account } from "@/lib/api/accounts";
import {
  addSipInstallment,
  createContribution,
  createInvestmentAccount,
  createInvestmentAsset,
  createRedemption,
  createSip,
  createValuation,
  getPortfolio,
  listInvestmentAccounts,
  listInvestmentAssets,
  listSips,
  type InvestmentAccount,
  type InvestmentAsset,
  type InvestmentAssetType,
  type PortfolioHolding,
  type PortfolioSummary,
  type SipFrequency,
  type SipInstallmentStatus,
  type SipPlan,
} from "@/lib/api/investments";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const today = new Date().toISOString().slice(0, 10);
type PanelMode =
  | "holding"
  | "trade"
  | "valuation"
  | "new-account"
  | "new-asset"
  | "sip"
  | "installment";

export function InvestmentsPanel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [investmentAccounts, setInvestmentAccounts] = useState<
    InvestmentAccount[]
  >([]);
  const [assets, setAssets] = useState<InvestmentAsset[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [sips, setSips] = useState<SipPlan[]>([]);
  const [selectedHoldingKey, setSelectedHoldingKey] = useState("");
  const [panelMode, setPanelMode] = useState<PanelMode>("holding");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const [accountName, setAccountName] = useState("Investment Portfolio");
  const [accountProvider, setAccountProvider] = useState("");
  const [currency, setCurrency] = useState("INR");

  const [assetName, setAssetName] = useState("Index Fund");
  const [assetType, setAssetType] =
    useState<InvestmentAssetType>("MUTUAL_FUND");
  const [assetSymbol, setAssetSymbol] = useState("");

  const [investmentAccountId, setInvestmentAccountId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [cashAccountId, setCashAccountId] = useState("");
  const [amount, setAmount] = useState("100.00");
  const [units, setUnits] = useState("1.000000");
  const [pricePerUnit, setPricePerUnit] = useState("");
  const [transactionDate, setTransactionDate] = useState(today);

  const [valuationAmount, setValuationAmount] = useState("0.00");
  const [valuationDate, setValuationDate] = useState(today);

  const [sipName, setSipName] = useState("Monthly SIP");
  const [sipAmount, setSipAmount] = useState("100.00");
  const [sipFrequency, setSipFrequency] = useState<SipFrequency>("MONTHLY");
  const [sipDueDate, setSipDueDate] = useState(today);
  const [sipPlanId, setSipPlanId] = useState("");
  const [installmentStatus, setInstallmentStatus] =
    useState<SipInstallmentStatus>("PAID");

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function loadWorkspace() {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to manage investments.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [
      accountResponse,
      investmentAccountResponse,
      assetResponse,
      portfolioResponse,
      sipResponse,
    ] = await Promise.all([
      listAccounts(accessToken, false).catch(() => null),
      listInvestmentAccounts(accessToken).catch(() => null),
      listInvestmentAssets(accessToken).catch(() => null),
      getPortfolio(accessToken).catch(() => null),
      listSips(accessToken).catch(() => null),
    ]);
    const loadedAccounts = accountResponse?.data?.accounts ?? [];
    const loadedInvestmentAccounts = investmentAccountResponse?.data ?? [];
    const loadedAssets = assetResponse?.data ?? [];
    const loadedPortfolio = portfolioResponse?.data ?? null;
    const loadedSips = sipResponse?.data ?? [];
    setAccounts(loadedAccounts);
    setInvestmentAccounts(loadedInvestmentAccounts);
    setAssets(loadedAssets);
    setPortfolio(loadedPortfolio);
    setSips(loadedSips);
    setInvestmentAccountId(
      (current) => current || loadedInvestmentAccounts[0]?.id || "",
    );
    setAssetId((current) => current || loadedAssets[0]?.id || "");
    setCashAccountId(
      (current) =>
        current ||
        loadedAccounts.find((account) => account.account_type !== "INVESTMENT")
          ?.id ||
        "",
    );
    setSipPlanId((current) => current || loadedSips[0]?.id || "");
    setSelectedHoldingKey(
      (current) => current || getHoldingKey(loadedPortfolio?.holdings[0]),
    );
    setLoading(false);
  }

  const cashAccounts = accounts.filter(
    (account) => account.account_type !== "INVESTMENT",
  );
  const holdings = portfolio?.holdings ?? [];
  const selectedHolding =
    holdings.find((holding) => getHoldingKey(holding) === selectedHoldingKey) ??
    holdings[0] ??
    null;
  const filteredHoldings = holdings.filter((holding) =>
    `${holding.asset.name} ${holding.asset.symbol ?? ""} ${holding.investment_account.name}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const positiveReturn = Number(portfolio?.profit_loss ?? 0) >= 0;
  const sipDueSoon = sips.filter((sip) => {
    const dueTime = new Date(sip.next_due_date).getTime();
    const limit = Date.now() + 1000 * 60 * 60 * 24 * 14;
    return dueTime <= limit && sip.status === "ACTIVE";
  }).length;

  async function handleCreateInvestmentAccount(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !accountName.trim()) return;
    await runMutation("Investment account created.", async () => {
      await createInvestmentAccount(accessToken, {
        name: accountName.trim(),
        provider: accountProvider.trim() || null,
        currency,
      });
    });
  }

  async function handleCreateAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !assetName.trim()) return;
    await runMutation("Asset created.", async () => {
      await createInvestmentAsset(accessToken, {
        name: assetName.trim(),
        asset_type: assetType,
        symbol: assetSymbol.trim() || null,
        currency,
      });
    });
  }

  async function handleContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !investmentAccountId || !assetId || !cashAccountId) {
      setError("Select an investment account, asset, and cash account.");
      return;
    }
    await runMutation("Contribution posted.", async () => {
      await createContribution(accessToken, {
        investment_account_id: investmentAccountId,
        asset_id: assetId,
        source_account_id: cashAccountId,
        amount,
        units,
        price_per_unit: pricePerUnit || null,
        fees: "0.00",
        currency,
        transaction_date: transactionDate,
      });
    });
  }

  async function handleRedemption() {
    const accessToken = getAccessToken();
    if (!accessToken || !investmentAccountId || !assetId || !cashAccountId) {
      setError("Select an investment account, asset, and cash account.");
      return;
    }
    await runMutation("Redemption posted.", async () => {
      await createRedemption(accessToken, {
        investment_account_id: investmentAccountId,
        asset_id: assetId,
        destination_account_id: cashAccountId,
        amount,
        units,
        price_per_unit: pricePerUnit || null,
        fees: "0.00",
        currency,
        transaction_date: transactionDate,
      });
    });
  }

  async function handleValuation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !investmentAccountId || !assetId) {
      setError("Select an investment account and asset.");
      return;
    }
    await runMutation("Valuation saved.", async () => {
      await createValuation(accessToken, {
        investment_account_id: investmentAccountId,
        asset_id: assetId,
        valuation_date: valuationDate,
        market_value: valuationAmount,
      });
    });
  }

  async function handleCreateSip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !investmentAccountId || !assetId || !cashAccountId) {
      setError("Select an investment account, asset, and source account.");
      return;
    }
    await runMutation("SIP created.", async () => {
      await createSip(accessToken, {
        name: sipName.trim(),
        investment_account_id: investmentAccountId,
        asset_id: assetId,
        source_account_id: cashAccountId,
        amount: sipAmount,
        currency,
        frequency: sipFrequency,
        start_date: transactionDate,
        next_due_date: sipDueDate,
      });
    });
  }

  async function handleSipInstallment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken || !sipPlanId) {
      setError("Select a SIP plan.");
      return;
    }
    await runMutation("SIP installment recorded.", async () => {
      await addSipInstallment(accessToken, sipPlanId, {
        due_date: sipDueDate,
        paid_on: installmentStatus === "PAID" ? transactionDate : null,
        amount: sipAmount,
        units: installmentStatus === "PAID" ? units : null,
        price_per_unit: pricePerUnit || null,
        status: installmentStatus,
      });
    });
  }

  async function runMutation(
    successMessage: string,
    action: () => Promise<void>,
  ) {
    setSubmitting(true);
    setError("");
    setStatus("");
    try {
      await action();
      setStatus(successMessage);
      await loadWorkspace();
    } catch {
      setError("Unable to complete investment action.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6">
        <PanelSkeleton />
      </div>
    );
  }

  return (
    <div className="min-h-full rounded-lg bg-[#101512] text-[#f7fbf5]">
      <section className="grid gap-4 border-b border-[#304039] px-4 py-5 sm:px-6 xl:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs font-bold uppercase text-[#d6ff63]">
            Investments
          </p>
          <h1 className="mt-2 text-2xl font-bold">Portfolio workspace</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Review holdings first, then post trades, valuations, SIP plans, and
            setup records from focused actions.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            onClick={() => setPanelMode("trade")}
            type="button"
          >
            <ArrowDownLeft className="h-4 w-4" />
            Trade
          </Button>
          <Button
            className="border border-[#304039] bg-[#17211c] text-[#f7fbf5]"
            onClick={() => setPanelMode("sip")}
            type="button"
          >
            <Repeat className="h-4 w-4" />
            SIP
          </Button>
        </div>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <Metric
          icon={BriefcaseBusiness}
          label="Invested"
          value={formatMoney(
            portfolio?.total_invested ?? "0.00",
            portfolio?.currency,
          )}
        />
        <Metric
          icon={LineChart}
          label="Current value"
          value={formatMoney(
            portfolio?.current_value ?? "0.00",
            portfolio?.currency,
          )}
        />
        <Metric
          icon={TrendingUp}
          label="Profit / loss"
          tone={positiveReturn ? "positive" : "negative"}
          value={formatMoney(
            portfolio?.profit_loss ?? "0.00",
            portfolio?.currency,
          )}
        />
        <Metric icon={Repeat} label="SIPs due soon" value={sipDueSoon} />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.78fr_1.22fr]">
        <section className="grid content-start gap-4">
          <div className="flex min-h-11 items-center gap-2 rounded-lg border border-[#304039] bg-[#17211c] px-3">
            <Search className="h-4 w-4 text-[#9eb1a5]" />
            <input
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[#f7fbf5] outline-none placeholder:text-[#66766c]"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search holdings"
              value={search}
            />
          </div>

          <div className="grid gap-2">
            {filteredHoldings.length ? (
              filteredHoldings.map((holding) => (
                <HoldingRow
                  holding={holding}
                  isSelected={getHoldingKey(holding) === selectedHoldingKey}
                  key={getHoldingKey(holding)}
                  portfolioCurrency={portfolio?.currency ?? "INR"}
                  onClick={() => {
                    setSelectedHoldingKey(getHoldingKey(holding));
                    setInvestmentAccountId(holding.investment_account.id);
                    setAssetId(holding.asset.id);
                    setValuationAmount(holding.current_value);
                    setPanelMode("holding");
                  }}
                />
              ))
            ) : (
              <EmptyState>
                <LineChart className="mx-auto h-7 w-7 text-[#d6ff63]" />
                <p className="mt-3 font-semibold">No holdings yet.</p>
              </EmptyState>
            )}
          </div>

          <section className="grid gap-2 border-t border-[#304039] pt-4">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <h2 className="text-sm font-bold">SIP plans</h2>
              <Badge className="bg-[#253229] text-[#d6ff63]">
                {sips.length}
              </Badge>
            </div>
            {sips.length ? (
              sips.map((sip) => (
                <SipRow
                  key={sip.id}
                  sip={sip}
                  onClick={() => {
                    setSipPlanId(sip.id);
                    setSipAmount(sip.amount);
                    setSipDueDate(sip.next_due_date);
                    setPanelMode("installment");
                  }}
                />
              ))
            ) : (
              <p className="rounded-lg border border-dashed border-[#304039] px-4 py-5 text-center text-sm text-[#9eb1a5]">
                No SIP plans yet.
              </p>
            )}
          </section>
        </section>

        <section className="grid content-start gap-5">
          {error ? (
            <Alert tone="danger">{error}</Alert>
          ) : status ? (
            <Alert tone="success">{status}</Alert>
          ) : null}

          {selectedHolding && panelMode === "holding" ? (
            <HoldingHero
              holding={selectedHolding}
              portfolioCurrency={portfolio?.currency ?? "INR"}
            />
          ) : null}

          <WorkspacePanel
            accountName={accountName}
            accountProvider={accountProvider}
            amount={amount}
            assetId={assetId}
            assetName={assetName}
            assetSymbol={assetSymbol}
            assetType={assetType}
            assets={assets}
            cashAccountId={cashAccountId}
            cashAccounts={cashAccounts}
            currency={currency}
            installmentStatus={installmentStatus}
            investmentAccountId={investmentAccountId}
            investmentAccounts={investmentAccounts}
            panelMode={panelMode}
            pricePerUnit={pricePerUnit}
            selectedHolding={selectedHolding}
            setAccountName={setAccountName}
            setAccountProvider={setAccountProvider}
            setAmount={setAmount}
            setAssetId={setAssetId}
            setAssetName={setAssetName}
            setAssetSymbol={setAssetSymbol}
            setAssetType={setAssetType}
            setCashAccountId={setCashAccountId}
            setCurrency={setCurrency}
            setInstallmentStatus={setInstallmentStatus}
            setInvestmentAccountId={setInvestmentAccountId}
            setPanelMode={setPanelMode}
            setPricePerUnit={setPricePerUnit}
            setSipAmount={setSipAmount}
            setSipDueDate={setSipDueDate}
            setSipFrequency={setSipFrequency}
            setSipName={setSipName}
            setSipPlanId={setSipPlanId}
            setTransactionDate={setTransactionDate}
            setUnits={setUnits}
            setValuationAmount={setValuationAmount}
            setValuationDate={setValuationDate}
            sipAmount={sipAmount}
            sipDueDate={sipDueDate}
            sipFrequency={sipFrequency}
            sipName={sipName}
            sipPlanId={sipPlanId}
            sips={sips}
            submitting={submitting}
            transactionDate={transactionDate}
            units={units}
            valuationAmount={valuationAmount}
            valuationDate={valuationDate}
            onContribution={handleContribution}
            onCreateAsset={handleCreateAsset}
            onCreateInvestmentAccount={handleCreateInvestmentAccount}
            onCreateSip={handleCreateSip}
            onRedemption={handleRedemption}
            onSipInstallment={handleSipInstallment}
            onValuation={handleValuation}
          />
        </section>
      </div>
    </div>
  );
}

function WorkspacePanel({
  accountName,
  accountProvider,
  amount,
  assetId,
  assetName,
  assetSymbol,
  assetType,
  assets,
  cashAccountId,
  cashAccounts,
  currency,
  installmentStatus,
  investmentAccountId,
  investmentAccounts,
  panelMode,
  pricePerUnit,
  selectedHolding,
  setAccountName,
  setAccountProvider,
  setAmount,
  setAssetId,
  setAssetName,
  setAssetSymbol,
  setAssetType,
  setCashAccountId,
  setCurrency,
  setInstallmentStatus,
  setInvestmentAccountId,
  setPanelMode,
  setPricePerUnit,
  setSipAmount,
  setSipDueDate,
  setSipFrequency,
  setSipName,
  setSipPlanId,
  setTransactionDate,
  setUnits,
  setValuationAmount,
  setValuationDate,
  sipAmount,
  sipDueDate,
  sipFrequency,
  sipName,
  sipPlanId,
  sips,
  submitting,
  transactionDate,
  units,
  valuationAmount,
  valuationDate,
  onContribution,
  onCreateAsset,
  onCreateInvestmentAccount,
  onCreateSip,
  onRedemption,
  onSipInstallment,
  onValuation,
}: WorkspacePanelProps) {
  return (
    <div className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{getPanelTitle(panelMode)}</h2>
          <p className="text-sm text-[#9eb1a5]">
            {getPanelDescription(panelMode)}
          </p>
        </div>
        <Button
          className="bg-[#d6ff63] text-[#101512]"
          onClick={() => setPanelMode("trade")}
          type="button"
        >
          <ArrowDownLeft className="h-4 w-4" />
          Trade
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <ModeButton
          icon={LineChart}
          isActive={panelMode === "holding"}
          label="Holding"
          onClick={() => setPanelMode("holding")}
        />
        <ModeButton
          icon={ArrowDownLeft}
          isActive={panelMode === "trade"}
          label="Trade"
          onClick={() => setPanelMode("trade")}
        />
        <ModeButton
          icon={TrendingUp}
          isActive={panelMode === "valuation"}
          label="Valuation"
          onClick={() => setPanelMode("valuation")}
        />
        <ModeButton
          icon={Repeat}
          isActive={panelMode === "sip"}
          label="SIP"
          onClick={() => setPanelMode("sip")}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <ModeButton
          icon={Landmark}
          isActive={panelMode === "new-account"}
          label="Account"
          onClick={() => setPanelMode("new-account")}
        />
        <ModeButton
          icon={Layers3}
          isActive={panelMode === "new-asset"}
          label="Asset"
          onClick={() => setPanelMode("new-asset")}
        />
        <ModeButton
          icon={Wallet}
          isActive={panelMode === "installment"}
          label="Installment"
          onClick={() => setPanelMode("installment")}
        />
      </div>

      {panelMode === "holding" ? (
        selectedHolding ? (
          <HoldingDetails holding={selectedHolding} />
        ) : (
          <EmptyState>
            <LineChart className="mx-auto h-7 w-7 text-[#d6ff63]" />
            <p className="mt-3 font-semibold">
              Create an account, asset, and contribution to build holdings.
            </p>
          </EmptyState>
        )
      ) : null}

      {panelMode === "trade" ? (
        <form className="grid gap-5" onSubmit={onContribution}>
          <InvestmentSelectors
            assetId={assetId}
            assets={assets}
            cashAccountId={cashAccountId}
            cashAccounts={cashAccounts}
            investmentAccountId={investmentAccountId}
            investmentAccounts={investmentAccounts}
            setAssetId={setAssetId}
            setCashAccountId={setCashAccountId}
            setInvestmentAccountId={setInvestmentAccountId}
          />
          <MoneyFields
            amount={amount}
            dateValue={transactionDate}
            pricePerUnit={pricePerUnit}
            setAmount={setAmount}
            setDateValue={setTransactionDate}
            setPricePerUnit={setPricePerUnit}
            setUnits={setUnits}
            units={units}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              className="bg-[#d6ff63] text-[#101512]"
              disabled={submitting}
              type="submit"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowDownLeft className="h-4 w-4" />
              )}
              Contribution
            </Button>
            <Button
              className="border border-[#304039] bg-[#101512] text-[#f7fbf5]"
              disabled={submitting}
              onClick={onRedemption}
              type="button"
            >
              <ArrowUpRight className="h-4 w-4" />
              Redemption
            </Button>
          </div>
        </form>
      ) : null}

      {panelMode === "valuation" ? (
        <form className="grid gap-5" onSubmit={onValuation}>
          <InvestmentSelectors
            assetId={assetId}
            assets={assets}
            cashAccountId={cashAccountId}
            cashAccounts={cashAccounts}
            investmentAccountId={investmentAccountId}
            investmentAccounts={investmentAccounts}
            setAssetId={setAssetId}
            setCashAccountId={setCashAccountId}
            setInvestmentAccountId={setInvestmentAccountId}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Current value
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setValuationAmount(event.target.value)}
                value={valuationAmount}
              />
            </DarkLabel>
            <DarkLabel>
              Date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setValuationDate(event.target.value)}
                type="date"
                value={valuationDate}
              />
            </DarkLabel>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LineChart className="h-4 w-4" />
            )}
            Save valuation
          </Button>
        </form>
      ) : null}

      {panelMode === "new-account" ? (
        <form className="grid gap-5" onSubmit={onCreateInvestmentAccount}>
          <DarkLabel>
            Name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setAccountName(event.target.value)}
              value={accountName}
            />
          </DarkLabel>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Provider
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setAccountProvider(event.target.value)}
                value={accountProvider}
              />
            </DarkLabel>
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
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <Plus className="h-4 w-4" />
            Create account
          </Button>
        </form>
      ) : null}

      {panelMode === "new-asset" ? (
        <form className="grid gap-5" onSubmit={onCreateAsset}>
          <DarkLabel>
            Name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setAssetName(event.target.value)}
              value={assetName}
            />
          </DarkLabel>
          <div className="grid gap-4 md:grid-cols-2">
            <DarkSelect
              label="Type"
              onChange={(value) => setAssetType(value as InvestmentAssetType)}
              value={assetType}
            >
              <option value="MUTUAL_FUND">MUTUAL FUND</option>
              <option value="STOCK">STOCK</option>
              <option value="ETF">ETF</option>
              <option value="BOND">BOND</option>
              <option value="CRYPTO">CRYPTO</option>
              <option value="OTHER">OTHER</option>
            </DarkSelect>
            <DarkLabel>
              Symbol
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) =>
                  setAssetSymbol(event.target.value.toUpperCase())
                }
                value={assetSymbol}
              />
            </DarkLabel>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <Plus className="h-4 w-4" />
            Create asset
          </Button>
        </form>
      ) : null}

      {panelMode === "sip" ? (
        <form className="grid gap-5" onSubmit={onCreateSip}>
          <InvestmentSelectors
            assetId={assetId}
            assets={assets}
            cashAccountId={cashAccountId}
            cashAccounts={cashAccounts}
            investmentAccountId={investmentAccountId}
            investmentAccounts={investmentAccounts}
            setAssetId={setAssetId}
            setCashAccountId={setCashAccountId}
            setInvestmentAccountId={setInvestmentAccountId}
          />
          <DarkLabel>
            Name
            <Input
              className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
              onChange={(event) => setSipName(event.target.value)}
              value={sipName}
            />
          </DarkLabel>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkLabel>
              Amount
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                inputMode="decimal"
                onChange={(event) => setSipAmount(event.target.value)}
                value={sipAmount}
              />
            </DarkLabel>
            <DarkSelect
              label="Frequency"
              onChange={(value) => setSipFrequency(value as SipFrequency)}
              value={sipFrequency}
            >
              <option value="WEEKLY">WEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
              <option value="QUARTERLY">QUARTERLY</option>
              <option value="YEARLY">YEARLY</option>
            </DarkSelect>
            <DarkLabel>
              Next due
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setSipDueDate(event.target.value)}
                type="date"
                value={sipDueDate}
              />
            </DarkLabel>
          </div>
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <Repeat className="h-4 w-4" />
            Create SIP
          </Button>
        </form>
      ) : null}

      {panelMode === "installment" ? (
        <form className="grid gap-5" onSubmit={onSipInstallment}>
          <DarkSelect label="Plan" onChange={setSipPlanId} value={sipPlanId}>
            <option value="">Select plan</option>
            {sips.map((sip) => (
              <option key={sip.id} value={sip.id}>
                {sip.name}
              </option>
            ))}
          </DarkSelect>
          <div className="grid gap-4 md:grid-cols-3">
            <DarkSelect
              label="Status"
              onChange={(value) =>
                setInstallmentStatus(value as SipInstallmentStatus)
              }
              value={installmentStatus}
            >
              <option value="PAID">PAID</option>
              <option value="PLANNED">PLANNED</option>
              <option value="MISSED">MISSED</option>
              <option value="SKIPPED">SKIPPED</option>
            </DarkSelect>
            <DarkLabel>
              Due date
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setSipDueDate(event.target.value)}
                type="date"
                value={sipDueDate}
              />
            </DarkLabel>
            <DarkLabel>
              Paid on
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setTransactionDate(event.target.value)}
                type="date"
                value={transactionDate}
              />
            </DarkLabel>
          </div>
          <MoneyFields
            amount={sipAmount}
            dateValue={transactionDate}
            pricePerUnit={pricePerUnit}
            setAmount={setSipAmount}
            setDateValue={setTransactionDate}
            setPricePerUnit={setPricePerUnit}
            setUnits={setUnits}
            units={units}
          />
          <Button
            className="bg-[#d6ff63] text-[#101512]"
            disabled={submitting}
            type="submit"
          >
            <Plus className="h-4 w-4" />
            Record installment
          </Button>
        </form>
      ) : null}
    </div>
  );
}

type WorkspacePanelProps = {
  accountName: string;
  accountProvider: string;
  amount: string;
  assetId: string;
  assetName: string;
  assetSymbol: string;
  assetType: InvestmentAssetType;
  assets: InvestmentAsset[];
  cashAccountId: string;
  cashAccounts: Account[];
  currency: string;
  installmentStatus: SipInstallmentStatus;
  investmentAccountId: string;
  investmentAccounts: InvestmentAccount[];
  panelMode: PanelMode;
  pricePerUnit: string;
  selectedHolding: PortfolioHolding | null;
  sipAmount: string;
  sipDueDate: string;
  sipFrequency: SipFrequency;
  sipName: string;
  sipPlanId: string;
  sips: SipPlan[];
  submitting: boolean;
  transactionDate: string;
  units: string;
  valuationAmount: string;
  valuationDate: string;
  setAccountName: (value: string) => void;
  setAccountProvider: (value: string) => void;
  setAmount: (value: string) => void;
  setAssetId: (value: string) => void;
  setAssetName: (value: string) => void;
  setAssetSymbol: (value: string) => void;
  setAssetType: (value: InvestmentAssetType) => void;
  setCashAccountId: (value: string) => void;
  setCurrency: (value: string) => void;
  setInstallmentStatus: (value: SipInstallmentStatus) => void;
  setInvestmentAccountId: (value: string) => void;
  setPanelMode: (value: PanelMode) => void;
  setPricePerUnit: (value: string) => void;
  setSipAmount: (value: string) => void;
  setSipDueDate: (value: string) => void;
  setSipFrequency: (value: SipFrequency) => void;
  setSipName: (value: string) => void;
  setSipPlanId: (value: string) => void;
  setTransactionDate: (value: string) => void;
  setUnits: (value: string) => void;
  setValuationAmount: (value: string) => void;
  setValuationDate: (value: string) => void;
  onContribution: (event: FormEvent<HTMLFormElement>) => void;
  onCreateAsset: (event: FormEvent<HTMLFormElement>) => void;
  onCreateInvestmentAccount: (event: FormEvent<HTMLFormElement>) => void;
  onCreateSip: (event: FormEvent<HTMLFormElement>) => void;
  onRedemption: () => void;
  onSipInstallment: (event: FormEvent<HTMLFormElement>) => void;
  onValuation: (event: FormEvent<HTMLFormElement>) => void;
};

function HoldingHero({
  holding,
  portfolioCurrency,
}: {
  holding: PortfolioHolding;
  portfolioCurrency: string;
}) {
  const profitLoss = Number(holding.profit_loss);
  const positive = profitLoss >= 0;

  return (
    <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
      <div className="relative min-h-56 p-5">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
        <div className="relative grid min-h-48 content-between gap-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-[#d6ff63]">
                {holding.asset.asset_type}
              </p>
              <h2 className="mt-2 text-2xl font-bold">{holding.asset.name}</h2>
              <p className="mt-1 text-sm text-[#9eb1a5]">
                {holding.investment_account.name} /{" "}
                {holding.asset.symbol ?? "No symbol"}
              </p>
            </div>
            <Badge
              className={cn(
                "bg-[#253229] text-[#d6ff63]",
                !positive && "bg-[#3a2a26] text-[#ffb19d]",
              )}
            >
              {positive ? "GAIN" : "LOSS"}
            </Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Fact
              label="Current value"
              value={formatMoney(holding.current_value, portfolioCurrency)}
            />
            <Fact
              label="Net invested"
              value={formatMoney(holding.net_invested, portfolioCurrency)}
            />
            <Fact
              label="Profit / loss"
              value={formatMoney(holding.profit_loss, portfolioCurrency)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function HoldingDetails({ holding }: { holding: PortfolioHolding }) {
  const { formatDate } = useSettings();
  return (
    <div className="grid gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
          <Detail label="Units">{holding.units}</Detail>
          <Detail label="Contributed">
            {formatMoney(holding.total_contributed, holding.asset.currency)}
          </Detail>
          <Detail label="Redeemed">
            {formatMoney(holding.total_redeemed, holding.asset.currency)}
          </Detail>
          <Detail label="Asset currency">{holding.asset.currency}</Detail>
        </div>
        <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
          <Detail label="Latest value">
            {holding.latest_valuation
              ? formatMoney(
                  holding.latest_valuation.market_value,
                  holding.asset.currency,
                )
              : "Not valued"}
          </Detail>
          <Detail label="Valuation date">
            {holding.latest_valuation?.valuation_date
              ? formatDate(holding.latest_valuation.valuation_date)
              : "None"}
          </Detail>
          <Detail label="Price">
            {holding.latest_valuation?.price_per_unit
              ? formatMoney(
                  holding.latest_valuation.price_per_unit,
                  holding.asset.currency,
                )
              : "Not set"}
          </Detail>
          <Detail label="Account">{holding.investment_account.name}</Detail>
        </div>
      </div>
    </div>
  );
}

function HoldingRow({
  holding,
  isSelected,
  onClick,
  portfolioCurrency,
}: {
  holding: PortfolioHolding;
  isSelected: boolean;
  onClick: () => void;
  portfolioCurrency: string;
}) {
  const positive = Number(holding.profit_loss) >= 0;
  return (
    <button
      className={cn(
        "grid gap-3 rounded-lg border p-4 text-left transition hover:border-[#d6ff63]/60",
        isSelected
          ? "border-[#d6ff63] bg-[#253229]"
          : "border-[#304039] bg-[#17211c]",
      )}
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{holding.asset.name}</p>
          <p className="mt-1 truncate text-xs text-[#9eb1a5]">
            {holding.investment_account.name} / {holding.units} units
          </p>
        </div>
        <Badge className="bg-[#101512] text-[#d6ff63]">
          {holding.asset.symbol ?? holding.asset.asset_type}
        </Badge>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
        <span className="font-bold">
          {formatMoney(holding.current_value, portfolioCurrency)}
        </span>
        <span className={positive ? "text-[#d6ff63]" : "text-[#ffb19d]"}>
          {formatMoney(holding.profit_loss, portfolioCurrency)}
        </span>
      </div>
    </button>
  );
}

function SipRow({ onClick, sip }: { onClick: () => void; sip: SipPlan }) {
  const { formatDate } = useSettings();
  return (
    <button
      className="grid gap-2 rounded-lg border border-[#304039] bg-[#17211c] p-4 text-left transition hover:border-[#d6ff63]/60"
      onClick={onClick}
      type="button"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{sip.name}</p>
          <p className="mt-1 text-xs text-[#9eb1a5]">
            Next {formatDate(sip.next_due_date)} / {sip.frequency}
          </p>
        </div>
        <Badge className="bg-[#253229] text-[#d6ff63]">{sip.status}</Badge>
      </div>
      <p className="text-sm font-bold">
        {formatMoney(sip.amount, sip.currency)}
      </p>
    </button>
  );
}

function InvestmentSelectors({
  assetId,
  assets,
  cashAccountId,
  cashAccounts,
  investmentAccountId,
  investmentAccounts,
  setAssetId,
  setCashAccountId,
  setInvestmentAccountId,
}: {
  assetId: string;
  assets: InvestmentAsset[];
  cashAccountId: string;
  cashAccounts: Account[];
  investmentAccountId: string;
  investmentAccounts: InvestmentAccount[];
  setAssetId: (value: string) => void;
  setCashAccountId: (value: string) => void;
  setInvestmentAccountId: (value: string) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <DarkSelect
        label="Portfolio"
        onChange={setInvestmentAccountId}
        value={investmentAccountId}
      >
        <option value="">Select</option>
        {investmentAccounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
      </DarkSelect>
      <DarkSelect label="Asset" onChange={setAssetId} value={assetId}>
        <option value="">Select</option>
        {assets.map((asset) => (
          <option key={asset.id} value={asset.id}>
            {asset.name}
          </option>
        ))}
      </DarkSelect>
      <DarkSelect
        label="Cash account"
        onChange={setCashAccountId}
        value={cashAccountId}
      >
        <option value="">Select</option>
        {cashAccounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
      </DarkSelect>
    </div>
  );
}

function MoneyFields({
  amount,
  dateValue,
  pricePerUnit,
  setAmount,
  setDateValue,
  setPricePerUnit,
  setUnits,
  units,
}: {
  amount: string;
  dateValue: string;
  pricePerUnit: string;
  setAmount: (value: string) => void;
  setDateValue: (value: string) => void;
  setPricePerUnit: (value: string) => void;
  setUnits: (value: string) => void;
  units: string;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-4">
      <DarkLabel>
        Amount
        <Input
          className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
          inputMode="decimal"
          onChange={(event) => setAmount(event.target.value)}
          value={amount}
        />
      </DarkLabel>
      <DarkLabel>
        Units
        <Input
          className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
          inputMode="decimal"
          onChange={(event) => setUnits(event.target.value)}
          value={units}
        />
      </DarkLabel>
      <DarkLabel>
        Price
        <Input
          className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
          inputMode="decimal"
          onChange={(event) => setPricePerUnit(event.target.value)}
          value={pricePerUnit}
        />
      </DarkLabel>
      <DarkLabel>
        Date
        <Input
          className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
          onChange={(event) => setDateValue(event.target.value)}
          type="date"
          value={dateValue}
        />
      </DarkLabel>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  tone = "neutral",
  value,
}: {
  icon: typeof BriefcaseBusiness;
  label: string;
  tone?: "neutral" | "positive" | "negative";
  value: ReactNode;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <Icon
        className={cn(
          "h-5 w-5",
          tone === "negative" ? "text-[#ffb19d]" : "text-[#d6ff63]",
        )}
      />
      <div>
        <p className="text-xs font-semibold uppercase text-[#9eb1a5]">
          {label}
        </p>
        <p className="mt-1 text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}

function Detail({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 text-sm">
      <span className="shrink-0 text-[#9eb1a5]">{label}</span>
      <span className="min-w-0 break-words text-right font-semibold text-[#f7fbf5]">
        {children}
      </span>
    </div>
  );
}

function ModeButton({
  icon: Icon,
  isActive,
  label,
  onClick,
}: {
  icon: typeof BriefcaseBusiness;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "flex h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold",
        isActive
          ? "border-[#d6ff63] bg-[#253229] text-[#d6ff63]"
          : "border-[#304039] bg-[#101512] text-[#9eb1a5]",
      )}
      onClick={onClick}
      type="button"
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#9eb1a5]">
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
        className="h-10 rounded-lg border border-[#304039] bg-[#101512] px-3 text-sm font-medium text-[#f7fbf5] outline-none focus:border-[#d6ff63]"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </DarkLabel>
  );
}

function Alert({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "danger" | "success";
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-3 text-sm font-semibold",
        tone === "danger"
          ? "border-[#6d3427] bg-[#3a2a26] text-[#ffb19d]"
          : "border-[#465530] bg-[#253229] text-[#d6ff63]",
      )}
    >
      {children}
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[#304039] bg-[#101512] px-4 py-8 text-center text-sm text-[#9eb1a5]">
      {children}
    </div>
  );
}

function getPanelTitle(panelMode: PanelMode) {
  if (panelMode === "trade") return "Contribution and redemption";
  if (panelMode === "valuation") return "Update valuation";
  if (panelMode === "new-account") return "New investment account";
  if (panelMode === "new-asset") return "New asset";
  if (panelMode === "sip") return "Create SIP plan";
  if (panelMode === "installment") return "Record SIP installment";
  return "Holding details";
}

function getPanelDescription(panelMode: PanelMode) {
  if (panelMode === "trade") {
    return "Post new money into an asset or record money withdrawn.";
  }
  if (panelMode === "valuation") {
    return "Save latest market value for selected account and asset.";
  }
  if (panelMode === "new-account") {
    return "Create the portfolio container linked to your accounts.";
  }
  if (panelMode === "new-asset") {
    return "Add a fund, stock, ETF, bond, crypto, or custom asset.";
  }
  if (panelMode === "sip") {
    return "Set recurring investment amount and next due date.";
  }
  if (panelMode === "installment") {
    return "Mark a SIP installment as paid, planned, missed, or skipped.";
  }
  return "Inspect allocation, units, latest valuation, and performance.";
}

function getHoldingKey(holding?: PortfolioHolding) {
  if (!holding) return "";
  return `${holding.investment_account.id}:${holding.asset.id}`;
}

function formatMoney(amount: string, currency = "INR") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${currency} ${amount}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}
