# Personal Finance Platform — Complete Product Specification & Implementation Plan

## 1. Document Purpose

This document is the single source of truth for building a private personal finance platform.

The application is intended to manage all aspects of one user's financial life, including:

- Multiple bank accounts
- Cash
- Credit cards
- Expenses
- Income
- Transfers
- Money lent to friends
- Money borrowed
- Mutual funds and SIPs
- Budgets
- Recurring payments
- Bills
- Subscriptions
- Financial goals
- Documents
- Dashboard
- Reports
- Notifications
- Data import and reconciliation

This application should first be built as a private single-user platform, but the database and ownership model should support multiple users in the future.

---

# 2. Product Goal

The platform must answer the following questions at any time:

- How much money do I have across all bank accounts?
- How much cash do I have?
- How much do I owe on credit cards?
- How much money have I lent to friends?
- How much money do friends still owe me?
- How much have I invested?
- What is my current net worth?
- How much have I spent this month?
- Where did my money go?
- How much can I safely spend?
- What bills are coming soon?
- Are my credit card bills paid?
- Am I staying within my budget?
- How much am I saving every month?
- What financial goals am I working toward?

---

# 3. Core Product Principles

## 3.1 Single Source of Truth

All financial activity must be recorded in one system.

The application must not maintain separate disconnected totals for banks, cards, loans, investments, or people.

## 3.2 Ledger-Based Accounting

All money movement must use a ledger model.

Examples:

### Expense paid using a bank account

```text
Debit: Expense Account
Credit: Bank Account
```

### Credit card purchase

```text
Debit: Expense Account
Credit: Credit Card Liability Account
```

### Credit card payment

```text
Debit: Credit Card Liability Account
Credit: Bank Account
```

### Money lent to a friend

```text
Debit: Friend Receivable Account
Credit: Bank Account
```

### Friend repayment

```text
Debit: Bank Account
Credit: Friend Receivable Account
```

### SIP investment

```text
Debit: Investment Account
Credit: Bank Account
```

## 3.3 No Duplicate Expense Recognition

Credit card purchases are expenses when the purchase is made.

Paying the credit card bill is not another expense.

## 3.4 Transfers Are Not Expenses

Transfers between owned accounts must not increase monthly expense totals.

Examples:

- Bank to bank
- Bank to cash
- Bank to investment
- Bank to credit card
- Wallet recharge

## 3.5 Money Must Never Use Float

All money values must use:

- Python `Decimal`
- PostgreSQL `NUMERIC`
- Correct rounding
- Explicit currency

## 3.6 Financial Records Must Be Auditable

Posted financial transactions must not be hard deleted.

Corrections should use:

- Reversal transactions
- Adjustment transactions
- Audit logs

---

# 4. Recommended Technology Stack

## Backend

- FastAPI
- PostgreSQL
- SQLAlchemy Async
- Alembic
- Pydantic
- Python Decimal
- Redis only when required
- Background worker only when required

## Frontend

- Next.js
- TypeScript
- Tailwind CSS
- shadcn/ui
- TanStack Query
- React Hook Form
- Zod
- Recharts

## Infrastructure

- Docker
- Docker Compose
- Nginx
- PostgreSQL
- Optional Redis
- S3-compatible object storage for documents

---

# 5. Architecture Rules

The backend must follow:

```text
Route
  ↓
Service
  ↓
Repository
  ↓
Database
```

## Route Responsibilities

- HTTP parsing
- Authentication
- Authorization
- Request validation
- Response serialization

## Service Responsibilities

- Business logic
- Financial rules
- Transaction boundaries
- Ledger posting
- Validation
- Orchestration

## Repository Responsibilities

- Database queries
- Inserts
- Updates
- Reads
- No commits
- No business logic

## Required Rules

- Repository functions must never commit.
- Service functions own transaction boundaries.
- Use UUID primary keys.
- Store timestamps in UTC.
- Use soft deletion where applicable.
- Posted ledger entries must be immutable.
- Sensitive information must be masked.
- Full account numbers must not be exposed.
- Never store PIN, CVV, OTP, banking passwords, or internet banking credentials.

---

# 6. User Roles

For the first version:

- `OWNER`

Future-ready roles:

- `OWNER`
- `VIEWER`
- `ACCOUNTANT`

Every business table should contain:

```text
user_id
created_at
updated_at
created_by
updated_by
```

Where applicable:

```text
deleted_at
deleted_by
is_active
```

---

# 7. Main Navigation

```text
Dashboard

Accounts
- Bank Accounts
- Cash
- Wallets
- Investment Accounts
- Liability Accounts

Transactions

Credit Cards
- Cards
- Statements
- Payments

People
- Money Lent
- Money Borrowed
- Shared Expenses
- Reimbursements

Budgets

Investments
- Portfolio
- SIPs
- Fixed Deposits
- Other Investments

Recurring Payments

Subscriptions

Goals

Calendar

Reports

Documents

Notifications

Settings
```

---

# 8. Complete Feature List

## 8.1 Authentication and Security

- User login
- Logout
- Refresh token
- Password reset
- Change password
- Session management
- Optional two-factor authentication
- Login history
- Device/session list
- Revoke session
- Account lockout
- Rate limiting
- Audit logs
- Optional app PIN
- Automatic session timeout

---

## 8.2 Dashboard

The dashboard must show:

- Total net worth
- Total bank balance
- Total cash
- Total investments
- Total receivables
- Total liabilities
- Total credit card outstanding
- Current month income
- Current month expenses
- Current month investments
- Current month savings
- Savings rate
- Safe-to-spend amount
- Budget usage
- Upcoming bills
- Upcoming SIPs
- Upcoming card payments
- Upcoming receivables
- Recent transactions
- Net worth trend
- Spending trend
- Expense category distribution
- Account balance summary
- Financial alerts

---

## 8.3 Account Management

Supported account types:

- Bank
- Cash
- Wallet
- Credit card
- Investment
- Receivable
- Liability
- Fixed deposit
- Recurring deposit

For each account:

- Account name
- Institution
- Account type
- Currency
- Opening balance
- Current balance
- Available balance
- Last four digits
- Account number mask
- Branch
- IFSC
- Minimum balance
- Account status
- Notes
- Color/icon
- Include in net worth
- Include in safe-to-spend
- Archived status

Features:

- Create account
- Edit account
- Archive account
- View account ledger
- View account balance
- View inflow and outflow
- Reconcile balance
- Add opening balance
- Balance adjustment
- Account statement upload

---

## 8.4 Transaction Management

Supported transaction types:

- Income
- Expense
- Transfer
- Credit card purchase
- Credit card payment
- Refund
- Investment contribution
- Investment redemption
- Money lent
- Money received
- Money borrowed
- Loan repayment
- Cashback
- Reward redemption
- Reimbursement
- Bank fee
- Tax payment
- Interest income
- Interest expense
- Adjustment
- Reversal

Transaction fields:

- Transaction number
- Date
- Time
- Description
- Amount
- Currency
- Source account
- Destination account
- Category
- Subcategory
- Merchant
- Contact/person
- Payment method
- Notes
- Tags
- Receipt
- Statement reference
- Recurring reference
- Location
- Status
- Cleared status
- Reconciled status
- Related transaction
- Parent transaction
- Refund transaction
- Reversal transaction
- External reference
- Import batch

Features:

- Add transaction
- Edit draft transaction
- Post transaction
- Reverse transaction
- Duplicate transaction
- Split transaction
- Add attachments
- Mark cleared
- Mark reconciled
- Search
- Filter
- Export
- Import
- Bulk categorization
- Bulk tagging

---

## 8.5 Categories and Subcategories

Default categories:

### Income

- Salary
- Freelance
- Bonus
- Incentive
- Interest
- Dividend
- Cashback
- Reimbursement
- Business income
- Gift
- Other income

### Expenses

- Food
- Dining
- Groceries
- Fuel
- Travel
- Rent
- Utilities
- Internet
- Mobile
- Shopping
- Clothing
- Gadgets
- Subscriptions
- Entertainment
- Fitness
- Medical
- Insurance
- Family
- Gifts
- Education
- Personal care
- Vehicle maintenance
- Charity
- Taxes
- Bank charges
- Credit card charges
- Other

Category features:

- Create category
- Create subcategory
- Edit category
- Archive category
- Category icon
- Category color
- Income/expense classification
- Essential/discretionary classification
- Fixed/variable classification
- Budget eligibility
- Reporting inclusion

---

## 8.6 Transfers

Transfer types:

- Bank to bank
- Bank to cash
- Cash to bank
- Bank to wallet
- Wallet to bank
- Bank to credit card
- Bank to investment
- Investment to bank
- Credit card balance transfer
- Internal account transfer

Transfer fields:

- Source account
- Destination account
- Amount
- Date
- Fee
- Reference
- Status
- Notes

Rules:

- Transfer must not count as expense.
- Transfer fees may count as expense.
- Both sides must be created atomically.
- Reversals must reverse both sides.

---

## 8.7 Credit Card Management

For each credit card:

- Card name
- Institution
- Last four digits
- Network
- Credit limit
- Available limit
- Current outstanding
- Unbilled amount
- Statement balance
- Minimum due
- Total due
- Billing day
- Due day
- Interest rate
- Annual fee
- Reward points
- Cashback balance
- Status
- Default payment account
- Notes

Features:

- Add credit card
- Edit credit card
- Record purchase
- Record refund
- Record fee
- Record interest
- Record payment
- View utilization
- View current cycle
- View statement history
- View payment history
- Mark card inactive
- High utilization warning

---

## 8.8 Credit Card Statements

Statement fields:

- Statement number
- Credit card
- Period start
- Period end
- Statement date
- Due date
- Opening balance
- Purchases
- Refunds
- Fees
- Interest
- Payments
- Closing balance
- Minimum due
- Total due
- Amount paid
- Remaining amount
- Status
- Statement document
- Reconciliation status

Statement statuses:

- Draft
- Generated
- Partially paid
- Paid
- Overdue
- Closed

Features:

- Create statement manually
- Generate statement from card transactions
- Upload statement PDF
- Link transactions
- Reconcile
- Mark payment
- Support partial payment
- Support overpayment
- Detect mismatch
- Track outstanding amount

---

## 8.9 Money Lent to Friends

Contact fields:

- Name
- Phone
- Email
- Notes

Receivable fields:

- Contact
- Amount lent
- Date lent
- Source account
- Reason
- Expected repayment date
- Interest type
- Interest rate
- Notes
- Attachments
- Status
- Total repaid
- Remaining amount

Statuses:

- Active
- Partially repaid
- Fully repaid
- Overdue
- Extended
- Written off
- Cancelled

Features:

- Multiple loans per person
- Partial repayment
- Repayment history
- Extend due date
- Add notes
- Attach proof
- Person ledger
- Overdue warning
- Total receivable summary
- Write-off with reason
- Reminder history

---

## 8.10 Money Borrowed

Fields:

- Lender
- Amount borrowed
- Date borrowed
- Receiving account
- Due date
- Interest rate
- Installment amount
- Total repaid
- Remaining amount
- Status
- Notes
- Attachments

Features:

- Partial repayment
- Installment schedule
- Due reminders
- Liability summary
- Payment history
- Overdue warning

---

## 8.11 Shared Expenses

Fields:

- Expense
- Paid by
- Participants
- Total amount
- User share
- Other party share
- Amount receivable
- Amount payable
- Settlement status

Features:

- Split equally
- Split by amount
- Split by percentage
- Partial settlement
- Group expense
- Settlement history
- Person-wise balance

---

## 8.12 Reimbursements

Fields:

- Original expense
- Reimbursement source
- Expected amount
- Expected date
- Received amount
- Remaining amount
- Status
- Notes
- Attachments

Statuses:

- Pending
- Partially received
- Received
- Overdue
- Cancelled

---

## 8.13 Income Management

Income types:

- Salary
- Bonus
- Incentive
- Freelance
- Business
- Interest
- Dividend
- Cashback
- Reimbursement
- Gift
- Other

Features:

- Gross amount
- Net amount
- Tax deducted
- Receiving account
- Employer/client
- Recurring income
- Income history
- Monthly comparison
- Income source report

---

## 8.14 Expense Management

Features:

- Category
- Subcategory
- Merchant
- Payment account
- Need/want
- Essential/discretionary
- Fixed/variable
- Receipt
- Notes
- Tags
- Split expense
- Refund link
- Shared expense
- Reimbursable expense
- Recurring expense
- Expense history
- Monthly comparison

---

## 8.15 Budget Management

Budget types:

- Overall monthly
- Category monthly
- Weekly
- Account-based
- Credit-card-based
- Custom period
- Event/travel budget

Budget fields:

- Name
- Period
- Amount
- Category
- Account
- Start date
- End date
- Rollover enabled
- Alert thresholds
- Status

Features:

- Actual spent
- Remaining amount
- Percentage used
- Daily recommended spending
- Weekly recommended spending
- Forecasted month-end spending
- Overspending status
- Previous period comparison

---

## 8.16 Safe-to-Spend

Formula:

```text
Available cash
- Upcoming credit card bills
- Upcoming SIPs
- Fixed expenses
- Reserved emergency fund
- Planned expenses
- Other liabilities
= Safe-to-spend
```

Show:

- Safe to spend today
- Safe to spend this week
- Safe to spend this month
- Reserved money
- Uncommitted money
- Daily allowance

---

## 8.17 Recurring Transactions

Supported recurring items:

- Salary
- SIP
- Rent
- Internet
- Mobile bill
- Insurance
- Subscriptions
- Credit card payments
- Loan payments
- Gym
- Family payments

Fields:

- Name
- Type
- Amount
- Variable amount allowed
- Frequency
- Start date
- End date
- Next run date
- Source account
- Destination account
- Category
- Auto-create
- Reminder-only
- Status

Features:

- Daily
- Weekly
- Monthly
- Quarterly
- Yearly
- Custom intervals
- Pause
- Resume
- Skip occurrence
- History
- Missed occurrence

---

## 8.18 Subscription Management

Fields:

- Subscription name
- Provider
- Amount
- Billing frequency
- Payment account
- Renewal date
- Trial end date
- Auto-renewal
- Usage status
- Category
- Notes

Features:

- Upcoming renewal
- Annual cost
- Price history
- Active/inactive
- Cancellation notes
- Unused subscription flag

---

## 8.19 Investment Management

Supported investment types:

- Mutual fund
- SIP
- Stock
- ETF
- Fixed deposit
- Recurring deposit
- Gold
- Bond
- Provident fund
- NPS
- Crypto
- Other asset

Investment fields:

- Investment name
- Provider
- Account
- Type
- Quantity/units
- Purchase price
- Average cost
- Current price
- Total invested
- Current value
- Profit/loss
- Notes
- Goal link
- Include in net worth

Features:

- Add contribution
- Add redemption
- Update valuation
- Investment history
- Portfolio summary
- Asset allocation
- Profit/loss calculation

---

## 8.20 SIP Management

Fields:

- Fund
- SIP amount
- Debit account
- Debit date
- Start date
- End date
- Frequency
- Status
- Step-up percentage
- Next debit date
- Total installments
- Missed installments
- Total contribution
- Current value
- Goal link

Features:

- Activate
- Pause
- Resume
- Stop
- Record installment
- SIP history
- Contribution trend

---

## 8.21 Net Worth

Formula:

```text
Bank balances
+ Cash
+ Investments
+ Fixed deposits
+ Receivables
+ Other assets
- Credit card outstanding
- Borrowings
- Other liabilities
```

Features:

- Current net worth
- Monthly net worth history
- Asset summary
- Liability summary
- Net worth trend
- Account contribution
- Manual asset valuation
- Include/exclude account

---

## 8.22 Goals

Goal types:

- Emergency fund
- Car
- Travel
- House
- Marriage
- Business
- Laptop
- Education
- Retirement
- Custom

Fields:

- Goal name
- Target amount
- Current amount
- Target date
- Monthly contribution
- Linked accounts
- Linked investments
- Priority
- Status
- Notes

Features:

- Progress percentage
- Required monthly contribution
- Estimated completion date
- On-track/off-track status
- Contribution history

---

## 8.23 Emergency Fund

Features:

- Emergency fund target
- Current amount
- Linked accounts
- Monthly essential expense
- Months covered
- Liquid amount
- Progress
- Usage history
- Replenishment tracking

---

## 8.24 Planned Expenses

Examples:

- Travel
- Gadget purchase
- Insurance
- Vehicle maintenance
- Medical
- Gifts
- Tax
- Family event

Fields:

- Name
- Expected amount
- Expected date
- Saved amount
- Remaining amount
- Priority
- Linked account
- Monthly allocation
- Notes

---

## 8.25 Cash Management

Features:

- Cash account
- Cash withdrawals
- Cash deposits
- Cash expenses
- Cash reconciliation
- Missing cash adjustment
- Cash history

---

## 8.26 Merchant Management

Fields:

- Name
- Category
- Contact details
- Notes

Features:

- Total spent
- Transaction count
- Last transaction
- Average transaction
- Merge duplicate merchants
- Default category

---

## 8.27 Search and Filters

Search by:

- Amount
- Date
- Account
- Credit card
- Category
- Merchant
- Person
- Notes
- Tags
- Payment method
- Transaction type
- Status
- Reference

Filters:

- Today
- This week
- This month
- Custom date
- Income
- Expense
- Transfer
- Pending
- High-value
- Unreconciled
- Imported
- Reversed

---

## 8.28 Statement Import

Supported formats:

- CSV
- Excel
- PDF later
- Manual template

Features:

- Upload file
- Column mapping
- Preview
- Validation
- Duplicate detection
- Auto-categorization rules
- Import batch
- Import history
- Import rollback
- Error report

---

## 8.29 Reconciliation

Features:

- Statement balance
- Application balance
- Difference
- Matched transactions
- Unmatched transactions
- Duplicate transactions
- Missing transactions
- Manual match
- Suggested match
- Reconciliation status
- Reconciliation history

---

## 8.30 Documents and Attachments

Supported documents:

- Receipts
- Invoices
- Bank statements
- Credit card statements
- Loan proofs
- Friend payment proofs
- Investment documents
- Tax documents
- Warranty documents

Features:

- Upload
- Preview
- Download
- Tags
- Notes
- Document type
- Expiry date
- Search
- Link to transaction/account/contact

---

## 8.31 Notifications

Notification types:

- Credit card due
- Statement generated
- SIP due
- Budget threshold
- Low balance
- High spending
- Friend repayment due
- Subscription renewal
- Planned expense due
- Goal behind schedule
- Duplicate transaction
- Reconciliation mismatch

Channels:

- In-app
- Email later
- WhatsApp later
- Push notification later

---

## 8.32 Reports

Required reports:

- Monthly income vs expense
- Monthly cash flow
- Category spending
- Merchant spending
- Account spending
- Credit card spending
- Bank balances
- Savings rate
- Investment contribution
- Net worth trend
- Money lent
- Money borrowed
- Subscription cost
- Budget performance
- Fixed vs variable expenses
- Essential vs discretionary expenses
- Daily spending
- Weekly spending
- Annual summary
- Largest expenses

No AI is required.

---

## 8.33 Calendar

Show:

- Salary date
- SIP date
- Credit card statement date
- Credit card due date
- Subscription renewal
- Loan payment
- Friend repayment
- Planned expense
- Insurance renewal
- Goal contribution

---

## 8.34 Rules and Automation

Rule examples:

```text
Merchant contains "Swiggy"
→ Category = Dining
```

```text
Description contains "Salary"
→ Type = Income
→ Category = Salary
```

```text
Source account = Salary Bank
Destination account = Mutual Fund
→ Type = Investment
```

Features:

- Description rules
- Merchant rules
- Account rules
- Amount rules
- Tag rules
- Rule priority
- Rule testing
- Enable/disable

---

## 8.35 Export and Backup

Export formats:

- CSV
- Excel
- JSON
- PDF later

Exportable data:

- Transactions
- Accounts
- Budgets
- Credit cards
- Friend ledgers
- Investments
- Net worth
- Reports
- Full backup

Backup features:

- Manual backup
- Scheduled backup
- Restore
- Backup history
- Encrypted backup

---

## 8.36 Settings

Settings:

- Currency
- Time zone
- Date format
- Financial month start
- Default bank account
- Default credit card
- Budget thresholds
- Notification preferences
- Theme
- Number formatting
- Dashboard layout
- Safe-to-spend settings
- Emergency reserve amount

---

# 9. Suggested Database Modules

## Core

- users
- sessions
- audit_logs
- user_settings

## Accounts

- institutions
- accounts
- account_balance_snapshots
- account_adjustments

## Ledger

- transactions
- transaction_entries
- transaction_splits
- transaction_tags
- transaction_attachments
- transaction_links

## Categories

- categories
- subcategories
- merchants
- tags

## Credit Cards

- credit_cards
- credit_card_statements
- credit_card_statement_transactions
- credit_card_payments

## People

- contacts
- receivables
- receivable_repayments
- borrowings
- borrowing_repayments
- shared_expenses
- shared_expense_participants
- reimbursements

## Budgets

- budgets
- budget_categories
- budget_periods
- budget_alerts

## Recurring

- recurring_transactions
- recurring_occurrences
- subscriptions

## Investments

- investment_assets
- investment_accounts
- investment_transactions
- investment_valuations
- sip_plans
- sip_installments

## Goals

- financial_goals
- goal_accounts
- goal_contributions
- planned_expenses

## Documents

- documents
- document_links

## Imports

- import_batches
- import_rows
- reconciliation_sessions
- reconciliation_matches

## Notifications

- notifications
- notification_preferences

---

# 10. Implementation Plan

# Phase 0 — Repository and Project Foundation

## Objective

Prepare a reliable development foundation.

## Features

- Backend scaffolding
- Frontend scaffolding
- Environment configuration
- Docker Compose
- PostgreSQL connection
- Alembic configuration
- Logging
- Error handling
- API response structure
- Linting
- Formatting
- Type checking
- Testing framework
- CI workflow
- README
- AGENTS.md
- `.env.example`

## Backend Deliverables

- FastAPI application
- Health endpoint
- Database session
- Base model
- UUID utilities
- Timestamp mixins
- Exception handlers
- Configuration management
- Structured logging

## Frontend Deliverables

- Next.js application
- Global layout
- Authentication layout
- Dashboard layout
- API client
- Query client
- Form utilities
- UI component foundation

## Acceptance Criteria

- Backend starts successfully.
- Frontend starts successfully.
- PostgreSQL connection works.
- Alembic migration runs.
- Health endpoint returns success.
- CI runs format, lint, type checks, and tests.

---

# Phase 1 — Authentication, User Settings, and Security

## Objective

Create secure user access.

## Features

- Login
- Logout
- Refresh token
- Password reset
- Change password
- Session management
- User profile
- User settings
- Audit logging

## Tables

- users
- sessions
- password_reset_tokens
- user_settings
- audit_logs

## APIs

- POST `/auth/login`
- POST `/auth/logout`
- POST `/auth/refresh`
- POST `/auth/forgot-password`
- POST `/auth/reset-password`
- POST `/auth/change-password`
- GET `/auth/me`
- GET `/sessions`
- DELETE `/sessions/{id}`
- GET `/settings`
- PATCH `/settings`

## Acceptance Criteria

- User can log in and log out.
- Expired tokens are rejected.
- Refresh token rotation works.
- Passwords are securely hashed.
- Sessions can be revoked.
- Audit logs are created for authentication events.

---

# Phase 2 — Account Management

## Objective

Manage all financial accounts.

## Features

- Create bank account
- Create cash account
- Create wallet
- Create investment account
- Create liability account
- Opening balance
- Account details
- Account archive
- Account summary
- Account balance view

## Tables

- institutions
- accounts
- account_balance_snapshots

## APIs

- POST `/accounts`
- GET `/accounts`
- GET `/accounts/{id}`
- PATCH `/accounts/{id}`
- POST `/accounts/{id}/archive`
- GET `/accounts/{id}/balance`
- GET `/accounts/{id}/summary`

## Acceptance Criteria

- User can create multiple bank accounts.
- User can create cash, wallet, card, investment, and liability accounts.
- Opening balances are stored using ledger transactions.
- Archived accounts remain visible in history.
- Account numbers are masked.

---

# Phase 3 — Ledger Engine

## Objective

Build the double-entry accounting foundation.

## Features

- Transactions
- Transaction entries
- Posting
- Validation
- Reversals
- Adjustments
- Balance calculation
- Draft and posted statuses
- Transaction linking

## Tables

- transactions
- transaction_entries
- transaction_links

## Rules

- Every posted transaction must balance.
- Sum of debits must equal sum of credits.
- Posted entries cannot be edited.
- Posted transactions cannot be hard deleted.
- Corrections use reversal.
- All postings occur atomically.

## APIs

- POST `/ledger/transactions`
- POST `/ledger/transactions/{id}/post`
- POST `/ledger/transactions/{id}/reverse`
- GET `/ledger/transactions/{id}`
- GET `/ledger/accounts/{id}/entries`

## Tests

- Balanced transaction
- Unbalanced transaction rejection
- Opening balance
- Reversal
- Account balance
- Multi-entry transaction
- Atomic rollback

## Acceptance Criteria

- Ledger balances are always correct.
- Invalid postings fail safely.
- Reversal restores balances.
- Decimal precision is preserved.
- Posted transactions are immutable.

---

# Phase 4 — Categories, Merchants, Income, Expenses, and Transfers

## Objective

Support daily money management.

## Features

- Categories
- Subcategories
- Merchants
- Income
- Expense
- Transfer
- Split transaction
- Refund
- Tags
- Notes
- Attachments

## Tables

- categories
- subcategories
- merchants
- tags
- transaction_tags
- transaction_splits

## APIs

- CRUD `/categories`
- CRUD `/merchants`
- POST `/transactions/income`
- POST `/transactions/expense`
- POST `/transactions/transfer`
- POST `/transactions/refund`
- GET `/transactions`
- GET `/transactions/{id}`
- POST `/transactions/{id}/reverse`

## Acceptance Criteria

- Expenses reduce the selected bank/cash account.
- Income increases the selected account.
- Transfers affect both accounts but not expense totals.
- Split expenses support multiple categories.
- Refunds link to original expenses.
- Filters and search work.

---

# Phase 5 — Credit Cards

## Objective

Manage both credit cards accurately.

## Features

- Credit card profile
- Credit limit
- Statement cycle
- Current outstanding
- Unbilled amount
- Purchase
- Refund
- Payment
- Utilization
- Fees
- Interest

## Tables

- credit_cards
- credit_card_payments

## APIs

- POST `/credit-cards`
- GET `/credit-cards`
- GET `/credit-cards/{id}`
- PATCH `/credit-cards/{id}`
- POST `/credit-cards/{id}/purchase`
- POST `/credit-cards/{id}/refund`
- POST `/credit-cards/{id}/payment`
- GET `/credit-cards/{id}/summary`
- GET `/credit-cards/{id}/transactions`

## Rules

- Credit card purchase creates an expense.
- Credit card payment is a transfer.
- Card payment must not create another expense.
- Available limit updates correctly.
- Overpayment is supported.

## Acceptance Criteria

- Card outstanding matches ledger balance.
- Utilization is calculated correctly.
- Payments reduce liability.
- Refunds reduce card liability.
- Full and partial payments work.

---

# Phase 6 — Credit Card Statements

## Objective

Track billing cycles and payments.

## Features

- Statement generation
- Statement upload
- Statement transaction linking
- Minimum due
- Total due
- Partial payment
- Full payment
- Overdue status
- Reconciliation

## Tables

- credit_card_statements
- credit_card_statement_transactions

## APIs

- POST `/credit-cards/{id}/statements`
- GET `/credit-cards/{id}/statements`
- GET `/credit-card-statements/{id}`
- POST `/credit-card-statements/{id}/generate`
- POST `/credit-card-statements/{id}/reconcile`
- POST `/credit-card-statements/{id}/payment`

## Acceptance Criteria

- Statement totals are correct.
- Transactions inside the cycle are linkable.
- Payment status is accurate.
- Partial payment is supported.
- Overdue statements are identifiable.

---

# Phase 7 — People Ledger, Money Lent, Money Borrowed

## Objective

Track money exchanged with people.

## Features

- Contacts
- Money lent
- Partial repayment
- Due dates
- Overdue
- Money borrowed
- Borrowing repayment
- Person ledger
- Write-off
- Notes and attachments

## Tables

- contacts
- receivables
- receivable_repayments
- borrowings
- borrowing_repayments

## APIs

- CRUD `/contacts`
- POST `/receivables`
- GET `/receivables`
- GET `/receivables/{id}`
- POST `/receivables/{id}/repayments`
- POST `/receivables/{id}/extend`
- POST `/receivables/{id}/write-off`
- POST `/borrowings`
- POST `/borrowings/{id}/repayments`
- GET `/contacts/{id}/ledger`

## Acceptance Criteria

- Money lent creates a receivable asset.
- Repayment reduces receivable.
- Partial repayment works.
- Remaining amount is accurate.
- Overdue state is calculated from due date.
- Multiple receivables per person are supported.

---

# Phase 8 — Shared Expenses and Reimbursements

## Objective

Track shared payments and pending reimbursements.

## Features

- Shared expense
- Participants
- User share
- Other share
- Settlement
- Reimbursement
- Partial reimbursement

## Tables

- shared_expenses
- shared_expense_participants
- reimbursements

## Acceptance Criteria

- Shared balances are accurate.
- Settlement updates receivable/payable.
- Partial reimbursement works.
- Original expense remains linked.

---

# Phase 9 — Budgets and Safe-to-Spend

## Objective

Control monthly spending.

## Features

- Overall monthly budget
- Category budgets
- Weekly budgets
- Budget alerts
- Budget usage
- Forecast
- Safe-to-spend
- Reserved emergency amount

## Tables

- budgets
- budget_periods
- budget_categories
- budget_alerts

## APIs

- POST `/budgets`
- GET `/budgets`
- GET `/budgets/current`
- GET `/budgets/{id}`
- PATCH `/budgets/{id}`
- GET `/safe-to-spend`

## Acceptance Criteria

- Budget usage updates from posted expenses.
- Transfers do not affect budget.
- Refunds reduce budget usage.
- Safe-to-spend excludes reserved and upcoming obligations.
- Budget threshold statuses work.

---

# Phase 10 — Recurring Transactions and Subscriptions

## Objective

Manage predictable future transactions.

## Features

- Recurring salary
- Recurring SIP
- Recurring bills
- Recurring subscriptions
- Auto-create
- Reminder-only
- Pause
- Resume
- Skip occurrence

## Tables

- recurring_transactions
- recurring_occurrences
- subscriptions

## APIs

- CRUD `/recurring-transactions`
- POST `/recurring-transactions/{id}/pause`
- POST `/recurring-transactions/{id}/resume`
- POST `/recurring-transactions/{id}/skip`
- CRUD `/subscriptions`

## Acceptance Criteria

- Next occurrence is calculated correctly.
- Missed occurrence is visible.
- Auto-created transactions are idempotent.
- Paused items do not generate transactions.
- Subscription annual cost is calculated.

---

# Phase 11 — Investments and SIPs

## Objective

Track investment contributions and valuations.

## Features

- Investment assets
- Mutual funds
- SIP plans
- SIP installments
- Contributions
- Redemptions
- Valuation updates
- Profit/loss
- Portfolio summary

## Tables

- investment_assets
- investment_accounts
- investment_transactions
- investment_valuations
- sip_plans
- sip_installments

## APIs

- CRUD `/investments/assets`
- POST `/investments/contributions`
- POST `/investments/redemptions`
- POST `/investments/valuations`
- CRUD `/sips`
- POST `/sips/{id}/installments`
- GET `/investments/portfolio`

## Acceptance Criteria

- Contribution reduces bank and increases investment asset.
- Redemption reduces investment and increases bank.
- Total invested is correct.
- Current value uses latest valuation.
- Profit/loss is calculated.
- SIP contribution history is available.

---

# Phase 12 — Goals, Emergency Fund, and Planned Expenses

## Objective

Plan future financial targets.

## Features

- Financial goals
- Goal progress
- Goal account linking
- Emergency fund
- Planned expenses
- Monthly contribution calculation

## Tables

- financial_goals
- goal_accounts
- goal_contributions
- planned_expenses

## APIs

- CRUD `/goals`
- POST `/goals/{id}/contributions`
- GET `/goals/{id}/progress`
- CRUD `/planned-expenses`
- GET `/emergency-fund`

## Acceptance Criteria

- Goal progress is accurate.
- Linked balances are included.
- Required monthly contribution is calculated.
- Planned expenses reduce safe-to-spend when configured.
- Emergency fund months covered is calculated.

---

# Phase 13 — Dashboard

## Objective

Provide one complete financial overview.

## APIs

- GET `/dashboard/summary`
- GET `/dashboard/net-worth`
- GET `/dashboard/cash-flow`
- GET `/dashboard/upcoming`
- GET `/dashboard/recent-transactions`
- GET `/dashboard/budget-status`
- GET `/dashboard/alerts`

## Acceptance Criteria

Dashboard displays:

- Net worth
- Bank balances
- Investments
- Credit card outstanding
- Receivables
- Monthly income
- Monthly expenses
- Monthly savings
- Safe-to-spend
- Upcoming payments
- Recent transactions
- Budget status

---

# Phase 14 — Reports and Analytics

## Objective

Provide practical non-AI reporting.

## Reports

- Income vs expense
- Cash flow
- Category spending
- Merchant spending
- Account spending
- Credit card spending
- Bank balances
- Savings rate
- Net worth trend
- Investment contribution
- Receivables
- Borrowings
- Subscription cost
- Budget performance
- Fixed vs variable
- Essential vs discretionary
- Daily spending
- Weekly spending
- Annual summary
- Largest expenses

## APIs

- GET `/reports/income-expense`
- GET `/reports/cash-flow`
- GET `/reports/category-spending`
- GET `/reports/account-spending`
- GET `/reports/card-spending`
- GET `/reports/net-worth`
- GET `/reports/receivables`
- GET `/reports/budget-performance`

## Acceptance Criteria

- Reports use posted transactions only.
- Transfers are excluded from expense totals.
- Refunds reduce expense totals.
- Date filters work.
- Account and category filters work.
- Export is supported.

---

# Phase 15 — Calendar and Notifications

## Objective

Show future financial events and warnings.

## Features

- Calendar view
- Upcoming bills
- Card due dates
- SIP dates
- Salary dates
- Friend repayment dates
- Subscription renewals
- Planned expenses
- In-app notifications

## Tables

- notifications
- notification_preferences

## APIs

- GET `/calendar`
- GET `/notifications`
- POST `/notifications/{id}/read`
- PATCH `/notification-preferences`

## Acceptance Criteria

- Future events appear correctly.
- Overdue items are highlighted.
- Duplicate notifications are prevented.
- Read/unread state works.

---

# Phase 16 — Documents and Attachments

## Objective

Store supporting financial documents.

## Features

- Receipt upload
- Statement upload
- Proof upload
- File metadata
- Linking
- Preview
- Download
- Search

## Tables

- documents
- document_links

## APIs

- POST `/documents`
- GET `/documents`
- GET `/documents/{id}`
- DELETE `/documents/{id}`
- POST `/documents/{id}/link`

## Acceptance Criteria

- Files are stored securely.
- Documents can be linked to transactions, cards, contacts, and investments.
- Unauthorized access is blocked.
- File types and sizes are validated.

---

# Phase 17 — Imports and Reconciliation

## Objective

Reduce manual entry and verify balances.

## Features

- CSV import
- Excel import
- Column mapping
- Preview
- Duplicate detection
- Import history
- Rollback
- Reconciliation sessions
- Manual matching

## Tables

- import_batches
- import_rows
- reconciliation_sessions
- reconciliation_matches

## APIs

- POST `/imports`
- POST `/imports/{id}/preview`
- POST `/imports/{id}/commit`
- POST `/imports/{id}/rollback`
- POST `/reconciliations`
- POST `/reconciliations/{id}/match`
- POST `/reconciliations/{id}/complete`

## Acceptance Criteria

- Duplicate transactions are detected.
- Invalid rows are reported.
- Import is atomic.
- Rollback removes imported entries safely.
- Reconciliation difference is accurate.

---

# Phase 18 — Rules and Automation

## Objective

Automate repetitive categorization.

## Features

- Merchant rules
- Description rules
- Amount rules
- Account rules
- Auto-category
- Auto-tag
- Rule priority
- Test rule

## Tables

- automation_rules
- automation_rule_runs

## Acceptance Criteria

- Rules execute in priority order.
- Rule results are predictable.
- Rule testing works before activation.
- Rules can be disabled.
- Applied rule is traceable.

---

# Phase 19 — Export, Backup, and Restore

## Objective

Protect user data and support portability.

## Features

- CSV export
- Excel export
- JSON export
- Full backup
- Restore
- Backup history
- Scheduled backup later

## Acceptance Criteria

- User can export all data.
- Backup includes relational data.
- Restore validates compatibility.
- Backup files are encrypted when configured.
- Restore does not create duplicate records.

---

# Phase 20 — Production Hardening

## Objective

Prepare for reliable production use.

## Work Items

- Security review
- Authorization review
- Performance profiling
- Database indexing
- Query optimization
- Pagination
- Rate limiting
- Structured logs
- Health checks
- Database backup strategy
- Monitoring
- Error tracking
- Dependency scanning
- Secret management
- Deployment documentation

## Acceptance Criteria

- No sensitive data appears in logs.
- Slow queries are identified.
- Critical API endpoints are indexed.
- Backups are tested.
- Application can recover from restart.
- Production environment variables are documented.

---

# 11. UI Implementation Order

Recommended screen order:

1. Login
2. Dashboard shell
3. Account list
4. Account details
5. Transaction list
6. Add income
7. Add expense
8. Add transfer
9. Categories
10. Credit card list
11. Credit card details
12. Card statements
13. Contacts
14. Money lent
15. Money borrowed
16. Budgets
17. Recurring transactions
18. Subscriptions
19. Investments
20. SIPs
21. Goals
22. Reports
23. Calendar
24. Documents
25. Settings

---

# 12. API Standards

## Response Structure

```json
{
  "success": true,
  "data": {},
  "message": null,
  "errors": null
}
```

## Pagination

```json
{
  "items": [],
  "page": 1,
  "page_size": 20,
  "total": 0,
  "pages": 0
}
```

## Error Structure

```json
{
  "success": false,
  "data": null,
  "message": "Validation failed",
  "errors": [
    {
      "field": "amount",
      "code": "INVALID_AMOUNT",
      "message": "Amount must be greater than zero"
    }
  ]
}
```

---

# 13. Coding Standards for Codex

Codex must follow these instructions:

- Read this document before implementation.
- Implement one phase at a time.
- Do not implement future phases early.
- Do not modify unrelated modules.
- Add migration for every schema change.
- Add tests for business rules.
- Use Decimal for money.
- Use UTC timestamps.
- Use UUID primary keys.
- Do not commit inside repositories.
- Service layer owns transactions.
- Add indexes for frequently filtered columns.
- Add authorization checks to every user-owned resource.
- Do not hard delete posted financial records.
- Use reversals for corrections.
- Update documentation when behavior changes.
- Run formatting, linting, typing, and tests after every task.
- Report failed tests honestly.
- Never store secret banking credentials.
- Never log sensitive financial data.
- Mask account and card numbers.

---

# 14. Required Test Coverage

## Ledger Tests

- Balanced posting
- Unbalanced rejection
- Reversal
- Opening balance
- Account balance
- Multi-entry split
- Atomic rollback

## Transaction Tests

- Income
- Expense
- Transfer
- Refund
- Split
- Reversal

## Credit Card Tests

- Purchase
- Refund
- Full payment
- Partial payment
- Overpayment
- Utilization
- Statement generation

## Receivable Tests

- Money lent
- Partial repayment
- Full repayment
- Overdue
- Extension
- Write-off

## Budget Tests

- Usage
- Refund adjustment
- Transfer exclusion
- Threshold alerts

## Investment Tests

- Contribution
- Redemption
- Valuation
- Profit/loss

## Security Tests

- Cross-user access denied
- Session expiry
- Revoked session
- Masked fields
- Unauthorized document access

---

# 15. MVP Scope Recommendation

The first production-usable version should include:

- Authentication
- Accounts
- Ledger
- Categories
- Income
- Expenses
- Transfers
- Credit cards
- Credit card statements
- Money lent
- Money borrowed
- Budgets
- Recurring transactions
- SIPs
- Dashboard
- Basic reports
- Calendar
- Notifications
- CSV import
- Backup/export

Do not include AI in the MVP.

Do not include direct bank API integrations in the MVP.

Do not include automatic PDF parsing in the MVP.

---

# 16. Suggested Codex Prompt

Use the following prompt when starting each phase:

```text
Read AGENTS.md and PERSONAL_FINANCE_IMPLEMENTATION_PLAN.md fully.

Implement Phase <PHASE_NUMBER> only.

Before coding:
1. Summarize the phase.
2. Identify any ambiguity.
3. List expected files and migrations.
4. Describe the implementation approach.

Implementation rules:
- Follow Route → Service → Repository.
- Repository functions must not commit.
- Service layer owns transaction boundaries.
- Use UUID primary keys.
- Use Decimal and PostgreSQL NUMERIC for all money values.
- Store timestamps in UTC.
- Add authorization checks.
- Add Alembic migrations.
- Add unit and integration tests.
- Do not modify unrelated modules.
- Do not implement later phases.

After implementation:
1. Run formatting.
2. Run linting.
3. Run type checking.
4. Run tests.
5. Summarize files changed.
6. Report any failures or assumptions.
```

---

# 17. Definition of Done

A phase is complete only when:

- Database migration exists
- Models are implemented
- Schemas are implemented
- Repository is implemented
- Service is implemented
- Routes are implemented
- Authorization is implemented
- Tests are implemented
- Tests pass
- API documentation is updated
- Frontend screen is implemented where applicable
- Error states are handled
- Loading states are handled
- Empty states are handled
- Validation is complete
- No unrelated changes are included

---

# 18. Final Product Outcome

When all phases are complete, the application will provide one unified view of:

- All bank accounts
- All cash
- All credit cards
- All income
- All expenses
- All transfers
- All investments
- All money lent
- All money borrowed
- All budgets
- All bills
- All subscriptions
- All financial goals
- All upcoming obligations
- Current safe-to-spend
- Current net worth
- Complete financial history

The application should become the user's private financial system of record.
