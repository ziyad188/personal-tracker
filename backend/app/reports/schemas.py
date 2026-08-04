from datetime import date
from decimal import Decimal

from pydantic import BaseModel


class ReportTotalsRead(BaseModel):
    currency: str
    income: Decimal = Decimal("0.00")
    expenses: Decimal = Decimal("0.00")
    refunds: Decimal = Decimal("0.00")
    net_expenses: Decimal = Decimal("0.00")
    savings: Decimal = Decimal("0.00")
    savings_rate_percent: Decimal = Decimal("0.00")


class PeriodAmountRead(BaseModel):
    period: date
    income: Decimal = Decimal("0.00")
    expenses: Decimal = Decimal("0.00")
    refunds: Decimal = Decimal("0.00")
    net_expenses: Decimal = Decimal("0.00")
    savings: Decimal = Decimal("0.00")


class IncomeExpenseReportRead(BaseModel):
    start_date: date
    end_date: date
    totals: ReportTotalsRead
    periods: list[PeriodAmountRead]


class CashFlowReportRead(BaseModel):
    start_date: date
    end_date: date
    opening_balance: Decimal
    income: Decimal
    expenses: Decimal
    refunds: Decimal
    net_cash_flow: Decimal
    ending_balance: Decimal
    savings_rate_percent: Decimal
    currency: str


class SpendingRowRead(BaseModel):
    id: str | None
    name: str
    amount: Decimal
    refunds: Decimal = Decimal("0.00")
    net_amount: Decimal
    transaction_count: int
    currency: str


class SpendingReportRead(BaseModel):
    start_date: date
    end_date: date
    total: Decimal
    rows: list[SpendingRowRead]


class NetWorthReportRead(BaseModel):
    as_of: date
    currency: str
    assets: Decimal
    liabilities: Decimal
    net_worth: Decimal
    bank_balance: Decimal
    investment_value: Decimal
    receivables: Decimal
    credit_card_outstanding: Decimal


class ReceivableReportRead(BaseModel):
    principal: Decimal
    repaid: Decimal
    written_off: Decimal
    outstanding: Decimal
    currency: str
    open_count: int


class BudgetPerformanceRowRead(BaseModel):
    id: str
    name: str
    start_date: date
    end_date: date
    budgeted_amount: Decimal
    spent_amount: Decimal
    remaining_amount: Decimal
    usage_percent: Decimal
    currency: str


class BudgetPerformanceReportRead(BaseModel):
    rows: list[BudgetPerformanceRowRead]
