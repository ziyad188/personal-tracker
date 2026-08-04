# Personal Finance Platform

A private personal finance platform built with a FastAPI backend, Next.js frontend, and PostgreSQL database.

This repository is being implemented one phase at a time from `PERSONAL_FINANCE_IMPLEMENTATION_PLAN.md`.

Current phase: **Phase 14 — Reports and Analytics**.

## Local Development

Run the full stack:

```bash
docker compose up --build
```

Open:

- UI: http://localhost:5080
- API docs through UI proxy: http://localhost:5080/api/docs
- API health through UI proxy: http://localhost:5080/api/health
- DB health through UI proxy: http://localhost:5080/api/health/db

Default local owner created by Compose:

- Email: `owner@example.com`
- Password: `change-me-now`

Change these values before any real deployment.

## Services

- `frontend/`: Next.js + TypeScript finance workspace
- `backend/`: FastAPI REST API
- `db`: PostgreSQL 16

## Implemented API Areas

- Auth: login, logout, refresh, password reset, current user
- Settings: user finance preferences
- Accounts: create, list, update, archive, balance, summary
- Ledger: create draft transaction, post, reverse, get transaction, account entries
- Categories and merchants: CRUD with soft deactivation
- Transactions: income, expense, transfer, refund, list/detail, reverse
- Credit cards: profile, purchase, refund, payment, summary, transactions
- Credit card statements: cycles, generation, linked transactions, payment, reconciliation
- People ledger: contacts, receivables, borrowings, repayments, due dates, write-off
- Shared expenses: split expense posting, participant receivables, partial reimbursement, settlement
- Budgets: overall/category budgets, usage, alerts, forecast, safe-to-spend
- Recurring: recurring transactions, due generation, pause/resume/skip, subscriptions
- Investments: accounts, assets, contributions, redemptions, valuations, portfolio, SIPs
- Goals: financial goals, progress, contributions, emergency fund, planned expenses
- Dashboard: summary, net worth, cash flow, upcoming, recent transactions, budget status, alerts
- Reports: income/expense, cash flow, category/account/card spending, net worth, receivables, budget performance, CSV export

## Database Schema

This project does not use Alembic migrations. The backend can create the current SQLAlchemy tables on startup for local development with:

```env
CREATE_TABLES_ON_STARTUP=true
```

If production bootstrap scripts are needed later, keep them as explicit SQL/bootstrap scripts and do not add Alembic.

## Local Checks

Backend:

```bash
python3 -m pip install -r backend/requirements-dev.txt
ruff check backend
mypy
pytest
```

Frontend:

```bash
cd frontend
npm install
npm run lint
npm run typecheck
npm run build
```

## Docker Images

The root `Dockerfile` builds the UI image from the repository root:

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t ziyad188/personal-tracker:ui \
  --push \
  .
```

Build and push the API image:

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -f backend/Dockerfile \
  -t ziyad188/personal-tracker:api \
  --push \
  backend
```

Use a `:prod` tag for the image version you deploy to production:

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t ziyad188/personal-tracker:prod \
  --push \
  .
```

## Environment

Backend:

```env
DATABASE_URL=postgresql+asyncpg://tracker:tracker@db:5432/personal_tracker
CORS_ORIGINS=http://localhost:3000,http://localhost:8080
CREATE_TABLES_ON_STARTUP=true
AUTH_SECRET_KEY=change-this-secret
INITIAL_OWNER_EMAIL=owner@example.com
INITIAL_OWNER_PASSWORD=change-me-now
```

Frontend:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Copy `.env.example` when you need local overrides.
