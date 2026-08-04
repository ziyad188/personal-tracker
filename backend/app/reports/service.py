import csv
import io
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountType
from app.auth.models import User
from app.auth.security import utc_now
from app.budgets.service import BudgetService
from app.dashboard.service import DashboardService
from app.ledger.models import EntrySide, TransactionEntry
from app.ledger.service import balance_delta
from app.reports.repository import ReportRepository, ReportSplit
from app.reports.schemas import (
    BudgetPerformanceReportRead,
    BudgetPerformanceRowRead,
    CashFlowReportRead,
    IncomeExpenseReportRead,
    NetWorthReportRead,
    PeriodAmountRead,
    ReceivableReportRead,
    ReportTotalsRead,
    SpendingReportRead,
    SpendingRowRead,
)
from app.transactions.models import WorkflowTransactionType

ZERO = Decimal("0.00")
HUNDRED = Decimal("100.00")
SYSTEM_ACCOUNT_PREFIX = "__system__:"


@dataclass
class SpendingAccumulator:
    id: str | None
    name: str
    amount: Decimal = ZERO
    refunds: Decimal = ZERO
    transaction_ids: set[uuid.UUID] | None = None
    currency: str = "INR"

    def add_transaction(self, transaction_id: uuid.UUID) -> None:
        if self.transaction_ids is None:
            self.transaction_ids = set()
        self.transaction_ids.add(transaction_id)


class ReportService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = ReportRepository(db)

    async def income_expense(
        self,
        *,
        user: User,
        start_date: date | None,
        end_date: date | None,
        category_id: uuid.UUID | None = None,
    ) -> IncomeExpenseReportRead:
        start, end = default_period(start_date, end_date)
        rows = await self.repository.posted_splits(
            user_id=user.id,
            start_date=start,
            end_date=end,
            category_id=category_id,
        )
        periods: dict[date, PeriodAmountRead] = {}
        currency = "INR"
        for row in rows:
            split = row.split
            currency = split.currency
            period = periods.setdefault(
                row.transaction_date,
                PeriodAmountRead(period=row.transaction_date),
            )
            if split.split_type == WorkflowTransactionType.INCOME:
                period.income += split.amount
            elif split.split_type == WorkflowTransactionType.EXPENSE:
                period.expenses += split.amount
            elif split.split_type == WorkflowTransactionType.REFUND:
                period.refunds += split.amount
        for period in periods.values():
            period.net_expenses = max(period.expenses - period.refunds, ZERO)
            period.savings = period.income - period.net_expenses
        income = sum((period.income for period in periods.values()), ZERO)
        expenses = sum((period.expenses for period in periods.values()), ZERO)
        refunds = sum((period.refunds for period in periods.values()), ZERO)
        net_expenses = max(expenses - refunds, ZERO)
        savings = income - net_expenses
        return IncomeExpenseReportRead(
            start_date=start,
            end_date=end,
            totals=ReportTotalsRead(
                currency=currency,
                income=income,
                expenses=expenses,
                refunds=refunds,
                net_expenses=net_expenses,
                savings=savings,
                savings_rate_percent=percent(savings, income),
            ),
            periods=sorted(periods.values(), key=lambda item: item.period),
        )

    async def cash_flow(
        self,
        *,
        user: User,
        start_date: date | None,
        end_date: date | None,
    ) -> CashFlowReportRead:
        start, end = default_period(start_date, end_date)
        income_expense = await self.income_expense(user=user, start_date=start, end_date=end)
        opening_entries = await self.repository.posted_entries_before(
            user_id=user.id,
            before_date=start,
        )
        ending_entries = await self.repository.posted_entries_until(user_id=user.id, end_date=end)
        opening = entry_balance(opening_entries)
        ending = entry_balance(ending_entries)
        return CashFlowReportRead(
            start_date=start,
            end_date=end,
            opening_balance=opening,
            income=income_expense.totals.income,
            expenses=income_expense.totals.net_expenses,
            refunds=income_expense.totals.refunds,
            net_cash_flow=ending - opening,
            ending_balance=ending,
            savings_rate_percent=income_expense.totals.savings_rate_percent,
            currency=income_expense.totals.currency,
        )

    async def category_spending(
        self,
        *,
        user: User,
        start_date: date | None,
        end_date: date | None,
        category_id: uuid.UUID | None = None,
    ) -> SpendingReportRead:
        start, end = default_period(start_date, end_date)
        rows = await self.repository.posted_splits(
            user_id=user.id,
            start_date=start,
            end_date=end,
            category_id=category_id,
        )
        grouped: dict[str, SpendingAccumulator] = {}
        for row in rows:
            split = row.split
            if split.split_type not in {
                WorkflowTransactionType.EXPENSE,
                WorkflowTransactionType.REFUND,
            }:
                continue
            key = str(split.category_id) if split.category_id else "uncategorized"
            name = split.category.name if split.category else "Uncategorized"
            accumulator = grouped.setdefault(key, SpendingAccumulator(id=key, name=name))
            add_spending(accumulator, row)
        return spending_report(start=start, end=end, grouped=grouped)

    async def account_spending(
        self,
        *,
        user: User,
        start_date: date | None,
        end_date: date | None,
        account_id: uuid.UUID | None = None,
    ) -> SpendingReportRead:
        start, end = default_period(start_date, end_date)
        rows = await self.repository.posted_splits(user_id=user.id, start_date=start, end_date=end)
        entries = await self.repository.entries_for_transactions(
            transaction_ids={row.transaction_id for row in rows}
        )
        grouped: dict[str, SpendingAccumulator] = {}
        for row in rows:
            account = spending_account(row, entries.get(row.transaction_id, []))
            if account is None or account.name.startswith(SYSTEM_ACCOUNT_PREFIX):
                continue
            if account_id is not None and account.id != account_id:
                continue
            key = str(account.id)
            accumulator = grouped.setdefault(
                key,
                SpendingAccumulator(id=key, name=account.name, currency=account.currency),
            )
            add_spending(accumulator, row)
        return spending_report(start=start, end=end, grouped=grouped)

    async def card_spending(
        self,
        *,
        user: User,
        start_date: date | None,
        end_date: date | None,
    ) -> SpendingReportRead:
        start, end = default_period(start_date, end_date)
        rows = await self.repository.posted_splits(user_id=user.id, start_date=start, end_date=end)
        entries = await self.repository.entries_for_transactions(
            transaction_ids={row.transaction_id for row in rows}
        )
        grouped: dict[str, SpendingAccumulator] = {}
        for row in rows:
            account = spending_account(row, entries.get(row.transaction_id, []))
            if account is None or account.account_type != AccountType.CREDIT_CARD:
                continue
            key = str(account.id)
            accumulator = grouped.setdefault(
                key,
                SpendingAccumulator(id=key, name=account.name, currency=account.currency),
            )
            add_spending(accumulator, row)
        return spending_report(start=start, end=end, grouped=grouped)

    async def net_worth(self, *, user: User) -> NetWorthReportRead:
        net_worth = await DashboardService(self.db).net_worth(user=user)
        return NetWorthReportRead(
            as_of=utc_now().date(),
            currency=net_worth.currency,
            assets=net_worth.assets,
            liabilities=net_worth.liabilities,
            net_worth=net_worth.net_worth,
            bank_balance=net_worth.bank_balance,
            investment_value=net_worth.investment_value,
            receivables=net_worth.receivables,
            credit_card_outstanding=net_worth.credit_card_outstanding,
        )

    async def receivables(self, *, user: User) -> ReceivableReportRead:
        receivables = await self.repository.receivables(user_id=user.id)
        principal = sum((item.principal_amount for item in receivables), ZERO)
        repaid = sum((item.amount_repaid for item in receivables), ZERO)
        written_off = sum((item.amount_written_off for item in receivables), ZERO)
        currency = receivables[0].currency if receivables else "INR"
        return ReceivableReportRead(
            principal=principal,
            repaid=repaid,
            written_off=written_off,
            outstanding=max(principal - repaid - written_off, ZERO),
            currency=currency,
            open_count=len(receivables),
        )

    async def budget_performance(self, *, user: User) -> BudgetPerformanceReportRead:
        budgets = await BudgetService(self.db).list_budgets(user=user)
        return BudgetPerformanceReportRead(
            rows=[
                BudgetPerformanceRowRead(
                    id=str(budget.id),
                    name=budget.name,
                    start_date=budget.start_date,
                    end_date=budget.end_date,
                    budgeted_amount=budget.amount,
                    spent_amount=budget.net_usage_amount,
                    remaining_amount=budget.remaining_amount,
                    usage_percent=budget.usage_percent,
                    currency=budget.currency,
                )
                for budget in budgets
            ]
        )


def default_period(start_date: date | None, end_date: date | None) -> tuple[date, date]:
    today = utc_now().date()
    return (start_date or today.replace(day=1), end_date or today)


def percent(value: Decimal, total: Decimal) -> Decimal:
    if total <= ZERO:
        return ZERO
    return (value / total) * HUNDRED


def add_spending(accumulator: SpendingAccumulator, row: ReportSplit) -> None:
    split = row.split
    accumulator.currency = split.currency
    if split.split_type == WorkflowTransactionType.EXPENSE:
        accumulator.amount += split.amount
    elif split.split_type == WorkflowTransactionType.REFUND:
        accumulator.refunds += split.amount
    else:
        return
    accumulator.add_transaction(row.transaction_id)


def spending_report(
    *, start: date, end: date, grouped: dict[str, SpendingAccumulator]
) -> SpendingReportRead:
    rows = [
        SpendingRowRead(
            id=accumulator.id,
            name=accumulator.name,
            amount=accumulator.amount,
            refunds=accumulator.refunds,
            net_amount=max(accumulator.amount - accumulator.refunds, ZERO),
            transaction_count=len(accumulator.transaction_ids or set()),
            currency=accumulator.currency,
        )
        for accumulator in grouped.values()
    ]
    rows.sort(key=lambda item: item.net_amount, reverse=True)
    return SpendingReportRead(
        start_date=start,
        end_date=end,
        total=sum((row.net_amount for row in rows), ZERO),
        rows=rows,
    )


def spending_account(row: ReportSplit, entries: list[TransactionEntry]) -> Account | None:
    if row.split.split_type == WorkflowTransactionType.EXPENSE:
        for entry in entries:
            if entry.side == EntrySide.CREDIT:
                return entry.account
    if row.split.split_type == WorkflowTransactionType.REFUND:
        for entry in entries:
            if entry.side == EntrySide.DEBIT:
                return entry.account
    return None


def entry_balance(entries: list[TransactionEntry]) -> Decimal:
    total = ZERO
    for entry in entries:
        if entry.account.name.startswith(SYSTEM_ACCOUNT_PREFIX):
            continue
        if not entry.account.include_in_net_worth:
            continue
        total += balance_delta(entry.side, entry.amount)
    return total


def to_csv(rows: list[dict[str, object]]) -> str:
    if not rows:
        return ""
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue()
