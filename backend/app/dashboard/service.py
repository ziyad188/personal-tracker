from datetime import date
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import AccountType
from app.auth.models import User
from app.auth.security import utc_now
from app.budgets.service import BudgetService
from app.dashboard.repository import DashboardRepository, account_total
from app.dashboard.schemas import (
    DashboardAccountBalanceRead,
    DashboardAlertRead,
    DashboardAlertsRead,
    DashboardBudgetStatusRead,
    DashboardCashFlowRead,
    DashboardNetWorthRead,
    DashboardRecentTransactionsRead,
    DashboardSummaryRead,
    DashboardUpcomingItemRead,
)
from app.investments.service import InvestmentService
from app.ledger.schemas import TransactionRead
from app.transactions.models import WorkflowTransactionType

ZERO = Decimal("0.00")
HUNDRED = Decimal("100.00")


class DashboardService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = DashboardRepository(db)

    async def summary(self, *, user: User) -> DashboardSummaryRead:
        net_worth = await self.net_worth(user=user)
        cash_flow = await self.cash_flow(user=user)
        safe_to_spend = await BudgetService(self.db).safe_to_spend(user=user)
        budget_status = await self.budget_status(user=user)
        upcoming = await self.upcoming(user=user)
        recent = await self.recent_transactions(user=user)
        return DashboardSummaryRead(
            currency=net_worth.currency,
            net_worth=net_worth.net_worth,
            bank_balance=net_worth.bank_balance,
            investment_value=net_worth.investment_value,
            credit_card_outstanding=net_worth.credit_card_outstanding,
            receivables=net_worth.receivables,
            monthly_income=cash_flow.income,
            monthly_expenses=cash_flow.expenses,
            monthly_savings=cash_flow.savings,
            safe_to_spend=safe_to_spend.safe_to_spend,
            upcoming_payments=len(upcoming),
            recent_transactions=len(recent.transactions),
            budget_usage_percent=(
                budget_status.budget.usage_percent if budget_status.budget else ZERO
            ),
        )

    async def net_worth(self, *, user: User) -> DashboardNetWorthRead:
        accounts = await self.repository.active_accounts(user_id=user.id)
        credit_cards = await self.repository.active_credit_cards(user_id=user.id)
        receivables = await self.repository.open_receivables(user_id=user.id)
        borrowings = await self.repository.open_borrowings(user_id=user.id)
        portfolio = await InvestmentService(self.db).portfolio(user=user)
        currency = accounts[0].currency if accounts else portfolio.currency

        bank_balance = account_total(accounts, {AccountType.BANK})
        cash_balance = account_total(accounts, {AccountType.CASH})
        wallet_balance = account_total(accounts, {AccountType.WALLET})
        account_investment_balance = account_total(
            accounts,
            {AccountType.INVESTMENT, AccountType.FIXED_DEPOSIT, AccountType.RECURRING_DEPOSIT},
        )
        investment_value = portfolio.current_value or account_investment_balance
        receivable_total: Decimal = sum(
            (
                item.principal_amount - item.amount_repaid - item.amount_written_off
                for item in receivables
            ),
            ZERO,
        )
        borrowing_total: Decimal = sum(
            (item.principal_amount - item.amount_repaid for item in borrowings),
            ZERO,
        )
        credit_card_outstanding = abs(
            sum((card.account.current_balance for card in credit_cards), ZERO)
        )
        assets = bank_balance + cash_balance + wallet_balance + investment_value + receivable_total
        liabilities = credit_card_outstanding + borrowing_total
        return DashboardNetWorthRead(
            currency=currency,
            net_worth=assets - liabilities,
            assets=assets,
            liabilities=liabilities,
            bank_balance=bank_balance,
            cash_balance=cash_balance,
            wallet_balance=wallet_balance,
            investment_value=investment_value,
            receivables=receivable_total,
            credit_card_outstanding=credit_card_outstanding,
            borrowings=borrowing_total,
            account_balances=[
                DashboardAccountBalanceRead(
                    account_id=str(account.id),
                    name=account.name,
                    account_type=account.account_type.value,
                    currency=account.currency,
                    current_balance=account.current_balance,
                    available_balance=account.available_balance,
                )
                for account in accounts
            ],
        )

    async def cash_flow(self, *, user: User) -> DashboardCashFlowRead:
        today = utc_now().date()
        period_start = today.replace(day=1)
        splits = await self.repository.transaction_splits_for_period(
            user_id=user.id,
            start_date=period_start,
            end_date=today,
        )
        income = ZERO
        expenses = ZERO
        refunds = ZERO
        currency = "INR"
        for split in splits:
            currency = split.currency
            if split.split_type == WorkflowTransactionType.INCOME:
                income += split.amount
            elif split.split_type == WorkflowTransactionType.EXPENSE:
                expenses += split.amount
            elif split.split_type == WorkflowTransactionType.REFUND:
                refunds += split.amount
        net_expenses = max(expenses - refunds, ZERO)
        savings = income - net_expenses
        return DashboardCashFlowRead(
            currency=currency,
            period_start=period_start,
            period_end=today,
            income=income,
            expenses=net_expenses,
            refunds=refunds,
            savings=savings,
            savings_rate_percent=percent(savings, income),
        )

    async def upcoming(self, *, user: User) -> list[DashboardUpcomingItemRead]:
        today = utc_now().date()
        horizon = add_days(today, 45)
        items: list[DashboardUpcomingItemRead] = []
        for recurring in await self.repository.upcoming_recurring(
            user_id=user.id,
            today=today,
            horizon=horizon,
        ):
            if recurring.next_due_date:
                items.append(
                    DashboardUpcomingItemRead(
                        source="recurring",
                        title=recurring.name,
                        due_date=recurring.next_due_date,
                        amount=recurring.amount,
                        currency=recurring.currency,
                        status=recurring.status.value,
                    )
                )
        for subscription in await self.repository.upcoming_subscriptions(
            user_id=user.id,
            today=today,
            horizon=horizon,
        ):
            items.append(
                DashboardUpcomingItemRead(
                    source="subscription",
                    title=subscription.name,
                    due_date=subscription.next_due_date,
                    amount=subscription.amount,
                    currency=subscription.currency,
                    status=subscription.status.value,
                )
            )
        for statement in await self.repository.upcoming_credit_card_statements(
            user_id=user.id,
            today=today,
            horizon=horizon,
        ):
            items.append(
                DashboardUpcomingItemRead(
                    source="credit_card_statement",
                    title=f"{statement.credit_card.name} statement",
                    due_date=statement.due_date,
                    amount=max(statement.total_due - statement.amount_paid, ZERO),
                    currency="INR",
                    status=statement.payment_status.value,
                )
            )
        for expense in await self.repository.upcoming_planned_expenses(
            user_id=user.id,
            today=today,
            horizon=horizon,
        ):
            items.append(
                DashboardUpcomingItemRead(
                    source="planned_expense",
                    title=expense.name,
                    due_date=expense.expected_date,
                    amount=max(expense.expected_amount - expense.saved_amount, ZERO),
                    currency=expense.currency,
                    status=expense.status.value,
                )
            )
        for sip in await self.repository.upcoming_sips(
            user_id=user.id,
            today=today,
            horizon=horizon,
        ):
            items.append(
                DashboardUpcomingItemRead(
                    source="sip",
                    title=sip.name,
                    due_date=sip.next_due_date,
                    amount=sip.amount,
                    currency=sip.currency,
                    status=sip.status.value,
                )
            )
        return sorted(items, key=lambda item: item.due_date)[:20]

    async def recent_transactions(self, *, user: User) -> DashboardRecentTransactionsRead:
        transactions = await self.repository.recent_transactions(user_id=user.id)
        return DashboardRecentTransactionsRead(
            transactions=[
                TransactionRead.model_validate(transaction) for transaction in transactions
            ]
        )

    async def budget_status(self, *, user: User) -> DashboardBudgetStatusRead:
        budget_service = BudgetService(self.db)
        return DashboardBudgetStatusRead(
            budget=await budget_service.get_current_budget(user=user),
            safe_to_spend=await budget_service.safe_to_spend(user=user),
        )

    async def alerts(self, *, user: User) -> DashboardAlertsRead:
        budget_status = await self.budget_status(user=user)
        upcoming = await self.upcoming(user=user)
        alerts: list[DashboardAlertRead] = []
        if budget_status.budget and budget_status.budget.usage_percent >= Decimal("100.00"):
            alerts.append(
                DashboardAlertRead(
                    severity="critical",
                    title="Budget exceeded",
                    message=f"{budget_status.budget.name} is over budget.",
                )
            )
        elif budget_status.budget and budget_status.budget.usage_percent >= Decimal("80.00"):
            alerts.append(
                DashboardAlertRead(
                    severity="warning",
                    title="Budget nearing limit",
                    message=f"{budget_status.budget.name} has crossed 80% usage.",
                )
            )
        for item in upcoming[:5]:
            if item.due_date <= add_days(utc_now().date(), 7):
                alerts.append(
                    DashboardAlertRead(
                        severity="info",
                        title="Upcoming payment",
                        message=f"{item.title} is due soon.",
                        due_date=item.due_date,
                    )
                )
        return DashboardAlertsRead(alerts=alerts)


def percent(value: Decimal, total: Decimal) -> Decimal:
    if total <= ZERO:
        return ZERO
    return (value / total) * HUNDRED


def add_days(value: date, days: int) -> date:
    from datetime import timedelta

    return value + timedelta(days=days)
