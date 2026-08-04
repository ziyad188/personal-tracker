from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.budgets.schemas import BudgetRead, SafeToSpendRead
from app.ledger.schemas import TransactionRead


class DashboardAccountBalanceRead(BaseModel):
    account_id: str
    name: str
    account_type: str
    currency: str
    current_balance: Decimal
    available_balance: Decimal | None


class DashboardSummaryRead(BaseModel):
    currency: str
    net_worth: Decimal
    bank_balance: Decimal
    investment_value: Decimal
    credit_card_outstanding: Decimal
    receivables: Decimal
    monthly_income: Decimal
    monthly_expenses: Decimal
    monthly_savings: Decimal
    safe_to_spend: Decimal
    upcoming_payments: int
    recent_transactions: int
    budget_usage_percent: Decimal


class DashboardNetWorthRead(BaseModel):
    currency: str
    net_worth: Decimal
    assets: Decimal
    liabilities: Decimal
    bank_balance: Decimal
    cash_balance: Decimal
    wallet_balance: Decimal
    investment_value: Decimal
    receivables: Decimal
    credit_card_outstanding: Decimal
    borrowings: Decimal
    account_balances: list[DashboardAccountBalanceRead]


class DashboardCashFlowRead(BaseModel):
    currency: str
    period_start: date
    period_end: date
    income: Decimal
    expenses: Decimal
    refunds: Decimal
    savings: Decimal
    savings_rate_percent: Decimal


class DashboardUpcomingItemRead(BaseModel):
    source: str
    title: str
    due_date: date
    amount: Decimal
    currency: str
    status: str


class DashboardRecentTransactionsRead(BaseModel):
    transactions: list[TransactionRead]


class DashboardBudgetStatusRead(BaseModel):
    budget: BudgetRead | None
    safe_to_spend: SafeToSpendRead


class DashboardAlertRead(BaseModel):
    severity: str
    title: str
    message: str
    due_date: date | None = None


class DashboardAlertsRead(BaseModel):
    alerts: list[DashboardAlertRead]
