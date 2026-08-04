from fastapi import APIRouter

from app.api.routes import (
    accounts,
    auth,
    borrowings,
    budgets,
    categories,
    contacts,
    credit_card_statements,
    credit_cards,
    dashboard,
    goals,
    health,
    investments,
    ledger,
    merchants,
    receivables,
    recurring_transactions,
    reports,
    sessions,
    settings,
    shared_expenses,
    subscriptions,
    transactions,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(sessions.router, prefix="/sessions", tags=["sessions"])
api_router.include_router(settings.router, prefix="/settings", tags=["settings"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
api_router.include_router(reports.router, prefix="/reports", tags=["reports"])
api_router.include_router(accounts.router, prefix="/accounts", tags=["accounts"])
api_router.include_router(ledger.router, prefix="/ledger", tags=["ledger"])
api_router.include_router(categories.router, prefix="/categories", tags=["categories"])
api_router.include_router(merchants.router, prefix="/merchants", tags=["merchants"])
api_router.include_router(transactions.router, prefix="/transactions", tags=["transactions"])
api_router.include_router(contacts.router, prefix="/contacts", tags=["contacts"])
api_router.include_router(receivables.router, prefix="/receivables", tags=["receivables"])
api_router.include_router(borrowings.router, prefix="/borrowings", tags=["borrowings"])
api_router.include_router(budgets.router, prefix="/budgets", tags=["budgets"])
api_router.include_router(budgets.safe_to_spend_router, prefix="/safe-to-spend", tags=["budgets"])
api_router.include_router(goals.router, prefix="/goals", tags=["goals"])
api_router.include_router(
    goals.planned_expenses_router,
    prefix="/planned-expenses",
    tags=["planned-expenses"],
)
api_router.include_router(
    goals.emergency_fund_router,
    prefix="/emergency-fund",
    tags=["emergency-fund"],
)
api_router.include_router(investments.router, prefix="/investments", tags=["investments"])
api_router.include_router(investments.sips_router, prefix="/sips", tags=["sips"])
api_router.include_router(
    recurring_transactions.router,
    prefix="/recurring-transactions",
    tags=["recurring-transactions"],
)
api_router.include_router(subscriptions.router, prefix="/subscriptions", tags=["subscriptions"])
api_router.include_router(
    shared_expenses.router,
    prefix="/shared-expenses",
    tags=["shared-expenses"],
)
api_router.include_router(credit_cards.router, prefix="/credit-cards", tags=["credit-cards"])
api_router.include_router(
    credit_card_statements.router,
    prefix="/credit-card-statements",
    tags=["credit-card-statements"],
)
