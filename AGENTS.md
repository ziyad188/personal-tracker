# Project Rules

## Source of Truth

- Read `PERSONAL_FINANCE_IMPLEMENTATION_PLAN.md` before implementing finance features.
- Implement one phase at a time unless the user explicitly changes scope.

## Project Overrides

- Do not use Alembic migrations in this project.
- Do not add Alembic dependencies, configuration, revision files, or migration commands.
- Database schema setup should be handled through application startup/table creation for development, and explicit SQL/bootstrap scripts only if production setup needs them later.

## Backend Rules

- Follow Route -> Service -> Repository for business features.
- Repositories must not commit transactions.
- Services own transaction boundaries.
- Use UUID primary keys for new business tables.
- Use `Decimal` in Python and PostgreSQL `NUMERIC` for money.
- Store timestamps in UTC.
- Do not hard delete posted financial records.
- Do not store banking credentials, PINs, CVVs, OTPs, or passwords for external banking.

## Frontend Rules

- Keep screens focused on the phase being implemented.
- Include loading, empty, validation, and error states for user-facing flows.
