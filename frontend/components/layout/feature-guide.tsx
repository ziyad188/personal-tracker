"use client";

import {
  BookOpenText,
  CheckCircle2,
  HelpCircle,
  Route,
  Sparkles,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";

type GuideItem = {
  title: string;
  detail: string;
};

type PageGuide = {
  title: string;
  purpose: string;
  features: GuideItem[];
  workflow: string[];
};

const guides: Record<string, PageGuide> = {
  "/": {
    title: "Dashboard",
    purpose:
      "Your first view for overall money health, urgent items, cash flow, budget status, and recent movement.",
    features: [
      {
        title: "Health metrics",
        detail:
          "Shows net worth, safe-to-spend, budget usage, and attention count.",
      },
      {
        title: "Needs attention",
        detail:
          "Highlights due items, budget warnings, and important financial alerts.",
      },
      {
        title: "Cash flow",
        detail:
          "Compares monthly income, expenses, and savings with visual bars.",
      },
      {
        title: "Net position",
        detail: "Summarizes assets, liabilities, investments, and allocation.",
      },
      {
        title: "Quick actions",
        detail:
          "Jump directly to posting a transaction, creating a budget, or adding a split.",
      },
    ],
    workflow: [
      "Check needs attention first.",
      "Review safe-to-spend and budget usage.",
      "Scan upcoming dues and recent movement.",
      "Use quick actions to record new activity.",
    ],
  },
  "/accounts": {
    title: "Accounts",
    purpose:
      "Manage bank, cash, wallet, investment, receivable, liability, and other financial accounts.",
    features: [
      {
        title: "Account listing",
        detail:
          "Displays all accounts with balances, type, currency, and active status.",
      },
      {
        title: "Account detail",
        detail:
          "Shows selected account information, balance settings, and safe-to-spend inclusion.",
      },
      {
        title: "Add account",
        detail:
          "Creates a new account used by transactions, ledger, budgets, and reports.",
      },
      {
        title: "Actions",
        detail:
          "Use account actions for reviewing balances and managing account state.",
      },
    ],
    workflow: [
      "Create your real money accounts first.",
      "Set opening/current balances.",
      "Choose whether each account affects safe-to-spend.",
      "Use the account list to audit balances later.",
    ],
  },
  "/ledger": {
    title: "Ledger",
    purpose:
      "Review and post balanced double-entry accounting transactions behind your money records.",
    features: [
      {
        title: "Ledger listing",
        detail:
          "Shows draft, posted, and reversed ledger transactions with debit and credit flow.",
      },
      {
        title: "Balanced composer",
        detail:
          "Creates debit-credit entries where both sides use the same currency and amount.",
      },
      {
        title: "Account lines",
        detail: "Inspects entries and running balance for a selected account.",
      },
      {
        title: "Reverse transaction",
        detail:
          "Posts a reversal for incorrect posted ledger entries without deleting history.",
      },
    ],
    workflow: [
      "Search or filter the ledger list.",
      "Open a transaction to review its debit and credit lines.",
      "Post a balanced adjustment when needed.",
      "Use reverse only when a posted entry needs correction.",
    ],
  },
  "/transactions": {
    title: "Transactions",
    purpose:
      "Record everyday income, expenses, transfers, and refunds with category and merchant context.",
    features: [
      {
        title: "Transaction listing",
        detail:
          "Search and filter transactions by type, category, merchant, and description.",
      },
      {
        title: "Post transaction",
        detail:
          "Creates income, expense, transfer, or refund records and ledger lines.",
      },
      {
        title: "Categories",
        detail:
          "Creates expense or income categories used for budgets and reports.",
      },
      {
        title: "Merchants",
        detail: "Creates merchant names for better spending review and search.",
      },
      {
        title: "Reverse",
        detail:
          "Corrects posted transactions by creating a reversal instead of deleting records.",
      },
    ],
    workflow: [
      "Post daily transactions here.",
      "Use categories for budget/report accuracy.",
      "Use merchants for search and spending patterns.",
      "Reverse incorrect records when needed.",
    ],
  },
  "/credit-cards": {
    title: "Credit Cards",
    purpose:
      "Track credit cards, billing cycles, statements, charges, payments, and outstanding balances.",
    features: [
      {
        title: "Card listing",
        detail:
          "Shows each card with limit, outstanding amount, utilization, and status.",
      },
      {
        title: "Card detail",
        detail:
          "Reviews billing cycle, due dates, utilization, and linked account behavior.",
      },
      {
        title: "Charges",
        detail: "Records card spending with category and merchant details.",
      },
      {
        title: "Payments",
        detail:
          "Records repayments from a bank or cash account to reduce outstanding balance.",
      },
      {
        title: "Statements",
        detail:
          "Tracks statement periods, due amount, minimum due, and payment status.",
      },
    ],
    workflow: [
      "Create each card account.",
      "Record charges and payments as they happen.",
      "Track statement due dates.",
      "Watch utilization and outstanding balances.",
    ],
  },
  "/people": {
    title: "People",
    purpose:
      "Manage money owed by or owed to people, including loans, repayments, and write-offs.",
    features: [
      {
        title: "People listing",
        detail:
          "Shows each person with receivable, payable, and net balance status.",
      },
      {
        title: "Person detail",
        detail:
          "Reviews relationship, contact details, ledger position, and activity.",
      },
      {
        title: "Receivable",
        detail: "Records money someone owes you.",
      },
      {
        title: "Repayment",
        detail: "Records money received back from a person.",
      },
      {
        title: "Write-off",
        detail: "Closes unrecoverable amounts while preserving history.",
      },
    ],
    workflow: [
      "Create a person record.",
      "Add money lent or borrowed.",
      "Record repayments against the person.",
      "Review net balance before settlement.",
    ],
  },
  "/shared-expenses": {
    title: "Shared Expenses",
    purpose:
      "Split expenses between people and track who should reimburse whom.",
    features: [
      {
        title: "Split listing",
        detail:
          "Shows shared expenses, participant balances, and settlement status.",
      },
      {
        title: "New split",
        detail:
          "Creates a shared expense with payer, participants, and split amounts.",
      },
      {
        title: "Participants",
        detail: "Assigns each person’s share of a shared cost.",
      },
      {
        title: "Reimbursements",
        detail: "Records repayments and updates outstanding balances.",
      },
    ],
    workflow: [
      "Create people first if needed.",
      "Add a split when one person pays for others.",
      "Review outstanding participant balances.",
      "Record reimbursements when settled.",
    ],
  },
  "/budgets": {
    title: "Budgets",
    purpose:
      "Plan spending limits, track category usage, and calculate safe-to-spend.",
    features: [
      {
        title: "Budget listing",
        detail:
          "Shows active and inactive budgets with amount, usage, and remaining balance.",
      },
      {
        title: "Budget overview",
        detail:
          "Displays usage, forecast, refunds, emergency reserve, and category spend.",
      },
      {
        title: "New budget",
        detail:
          "Creates monthly or weekly budget periods with optional category limits.",
      },
      {
        title: "Category budgets",
        detail: "Breaks the budget into category-level allocations.",
      },
      {
        title: "Safe-to-spend",
        detail:
          "Calculates available spending after reserves and planned commitments.",
      },
    ],
    workflow: [
      "Create a current month budget.",
      "Add category allocations where useful.",
      "Monitor usage and remaining amount.",
      "Deactivate old budgets when no longer needed.",
    ],
  },
  "/recurring": {
    title: "Recurring",
    purpose:
      "Track repeating payments, income, transfers, reminders, and subscriptions.",
    features: [
      {
        title: "Recurring schedule",
        detail: "Lists active, paused, ended, and missed recurring items.",
      },
      {
        title: "New recurring",
        detail: "Creates fixed income, expense, transfer, or refund schedules.",
      },
      {
        title: "Generate due",
        detail:
          "Creates due occurrences or transactions for schedules that are ready.",
      },
      {
        title: "Subscriptions",
        detail:
          "Tracks subscription amount, frequency, annual cost, and next due date.",
      },
      {
        title: "Pause, resume, skip",
        detail: "Controls future occurrences without deleting the schedule.",
      },
    ],
    workflow: [
      "Create recurring bills or income.",
      "Add subscriptions separately for annual cost tracking.",
      "Review missed or due-soon items.",
      "Generate due items when needed.",
    ],
  },
  "/investments": {
    title: "Investments",
    purpose:
      "Track portfolios, assets, contributions, redemptions, valuations, and SIP plans.",
    features: [
      {
        title: "Holdings listing",
        detail: "Shows current holdings, units, value, and profit or loss.",
      },
      {
        title: "Investment account",
        detail:
          "Creates portfolio containers linked to your financial accounts.",
      },
      {
        title: "Assets",
        detail: "Creates funds, stocks, ETFs, bonds, crypto, or custom assets.",
      },
      {
        title: "Trades",
        detail: "Records contributions and redemptions against assets.",
      },
      {
        title: "Valuations",
        detail: "Updates current market value for performance tracking.",
      },
      {
        title: "SIP",
        detail: "Tracks systematic investment plans and installments.",
      },
    ],
    workflow: [
      "Create an investment account and asset.",
      "Record contributions or redemptions.",
      "Update valuations periodically.",
      "Use SIP plans for recurring investments.",
    ],
  },
  "/goals": {
    title: "Goals",
    purpose:
      "Track financial targets, emergency coverage, planned expenses, and contributions.",
    features: [
      {
        title: "Goal listing",
        detail:
          "Shows active, paused, completed, and cancelled goals with progress.",
      },
      {
        title: "New goal",
        detail:
          "Creates targets like emergency fund, travel, car, house, education, or custom goals.",
      },
      {
        title: "Contributions",
        detail: "Adds money toward selected goals and updates progress.",
      },
      {
        title: "Emergency fund",
        detail: "Measures coverage in months based on essential expenses.",
      },
      {
        title: "Planned expenses",
        detail:
          "Reserves money for known future expenses and safe-to-spend planning.",
      },
    ],
    workflow: [
      "Create goals with target amount and date.",
      "Record contributions regularly.",
      "Check whether goals are on track.",
      "Reserve planned expenses before they become urgent.",
    ],
  },
  "/reports": {
    title: "Reports",
    purpose:
      "Analyze income, spending, cash flow, budget performance, receivables, and net worth.",
    features: [
      {
        title: "Date range",
        detail:
          "Controls the reporting period for income, spending, and cash-flow reports.",
      },
      {
        title: "Report selector",
        detail:
          "Switches between income, category, account, card, budget, receivables, and net-worth views.",
      },
      {
        title: "Visual rows",
        detail:
          "Shows relative contribution of each row with amount and progress bars.",
      },
      {
        title: "CSV export",
        detail: "Downloads the selected report for offline review.",
      },
    ],
    workflow: [
      "Pick a date range.",
      "Select the report type.",
      "Review rows and totals.",
      "Export CSV when you need external analysis.",
    ],
  },
  "/settings": {
    title: "Settings",
    purpose:
      "Manage app-level preferences used across currency, dates, and calendar behavior.",
    features: [
      {
        title: "Base currency",
        detail: "Controls the default currency shown across the app.",
      },
      {
        title: "Timezone",
        detail: "Controls how dates and times are interpreted.",
      },
      {
        title: "Date format",
        detail: "Controls preferred display format for dates.",
      },
      {
        title: "Week starts on",
        detail: "Controls calendar/week assumptions for planning.",
      },
    ],
    workflow: [
      "Set base currency to INR.",
      "Set timezone to your local region.",
      "Choose date format and week start.",
      "Save preferences before deployment or daily use.",
    ],
  },
};

export function FeatureGuide({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const guide = useMemo(() => guides[pathname] ?? guides["/"], [pathname]);

  return (
    <>
      <Button
        className="h-10 border border-[#304039] bg-[#17231e] px-3 text-[#f7fbf5] hover:bg-[#24362e]"
        onClick={() => setOpen(true)}
        type="button"
      >
        <HelpCircle className="h-4 w-4 text-[#d9ff63]" />
        Page guide
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <button
            aria-label="Close page guide backdrop"
            className="absolute inset-0"
            onClick={() => setOpen(false)}
            type="button"
          />
          <section className="relative grid max-h-[88vh] w-full max-w-3xl overflow-hidden rounded-lg border border-[#304039] bg-[#101512] text-[#f7fbf5] shadow-2xl">
            <div className="flex min-w-0 items-start justify-between gap-4 border-b border-[#304039] p-5">
              <div>
                <p className="text-xs font-bold uppercase text-[#d9ff63]">
                  Page guide
                </p>
                <h2 className="mt-2 text-2xl font-bold">{guide.title}</h2>
                <p className="mt-2 max-w-2xl text-sm text-[#9eb1a5]">
                  {guide.purpose}
                </p>
              </div>
              <button
                aria-label="Close page guide"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#17231e] text-[#9eb1a5] hover:bg-[#24362e] hover:text-[#f7fbf5]"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-5 overflow-y-auto p-5 md:grid-cols-[1.2fr_0.8fr]">
              <div className="grid content-start gap-3">
                <GuideHeading icon={Sparkles} label="Features" />
                {guide.features.map((feature) => (
                  <div
                    className="rounded-lg border border-[#304039] bg-[#17231e] p-4"
                    key={feature.title}
                  >
                    <p className="text-sm font-bold text-[#f7fbf5]">
                      {feature.title}
                    </p>
                    <p className="mt-1 text-sm leading-6 text-[#9eb1a5]">
                      {feature.detail}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid content-start gap-3">
                <GuideHeading icon={Route} label="Workflow" />
                <div className="grid gap-2 rounded-lg border border-[#304039] bg-[#17231e] p-4">
                  {guide.workflow.map((step, index) => (
                    <div
                      className="flex items-start gap-3 border-t border-[#304039] pt-3 first:border-t-0 first:pt-0"
                      key={step}
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#253229] text-xs font-bold text-[#d9ff63]">
                        {index + 1}
                      </span>
                      <p className="text-sm leading-6 text-[#dce7de]">{step}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-[#304039] bg-[#17231e] p-4">
                  <div className="flex items-start gap-3">
                    <BookOpenText className="mt-1 h-4 w-4 shrink-0 text-[#d9ff63]" />
                    <p className="text-sm leading-6 text-[#9eb1a5]">
                      This guide changes with the active page and is meant as
                      the product reference before deployment.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

function GuideHeading({
  icon: Icon,
  label,
}: {
  icon: typeof CheckCircle2;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2 text-sm font-bold uppercase text-[#d9ff63]">
      <Icon className="h-4 w-4" />
      {label}
    </div>
  );
}
