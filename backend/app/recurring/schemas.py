import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.accounts.schemas import AccountRead
from app.recurring.models import (
    OccurrenceStatus,
    RecurrenceFrequency,
    RecurringMode,
    RecurringStatus,
    SubscriptionStatus,
)
from app.transactions.models import WorkflowTransactionType
from app.transactions.schemas import CategoryRead, MerchantRead, MoneyTransactionRead


class RecurringTransactionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    transaction_type: WorkflowTransactionType
    mode: RecurringMode = RecurringMode.REMINDER
    frequency: RecurrenceFrequency
    interval_count: int = Field(default=1, ge=1, le=365)
    start_date: date
    end_date: date | None = None
    source_account_id: uuid.UUID | None = None
    destination_account_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None
    merchant_id: uuid.UUID | None = None
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("name", "description", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_accounts(self) -> "RecurringTransactionCreate":
        if (
            self.transaction_type
            in (
                WorkflowTransactionType.EXPENSE,
                WorkflowTransactionType.REFUND,
            )
            and not self.source_account_id
        ):
            raise ValueError("Expense and refund recurring transactions require a source account")
        if (
            self.transaction_type == WorkflowTransactionType.INCOME
            and not self.destination_account_id
        ):
            raise ValueError("Income recurring transactions require a destination account")
        if self.transaction_type == WorkflowTransactionType.TRANSFER and (
            not self.source_account_id or not self.destination_account_id
        ):
            raise ValueError("Transfer recurring transactions require source and destination")
        if self.transaction_type == WorkflowTransactionType.EXPENSE and not self.category_id:
            raise ValueError("Expense recurring transactions require a category")
        if self.end_date and self.start_date > self.end_date:
            raise ValueError("Start date must be before end date")
        return self


class RecurringTransactionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    mode: RecurringMode | None = None
    frequency: RecurrenceFrequency | None = None
    interval_count: int | None = Field(default=None, ge=1, le=365)
    end_date: date | None = None
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    description: str | None = Field(default=None, min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)


class RecurringOccurrenceRead(BaseModel):
    id: uuid.UUID
    recurring_transaction_id: uuid.UUID
    scheduled_date: date
    status: OccurrenceStatus
    transaction_id: uuid.UUID | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class RecurringTransactionRead(BaseModel):
    id: uuid.UUID
    name: str
    transaction_type: WorkflowTransactionType
    mode: RecurringMode
    status: RecurringStatus
    frequency: RecurrenceFrequency
    interval_count: int
    start_date: date
    end_date: date | None
    next_due_date: date | None
    source_account_id: uuid.UUID | None
    source_account: AccountRead | None
    destination_account_id: uuid.UUID | None
    destination_account: AccountRead | None
    category_id: uuid.UUID | None
    category: CategoryRead | None
    merchant_id: uuid.UUID | None
    merchant: MerchantRead | None
    amount: Decimal
    currency: str
    description: str
    notes: str | None
    is_missed: bool
    occurrences: list[RecurringOccurrenceRead]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class GeneratedOccurrenceRead(BaseModel):
    occurrence: RecurringOccurrenceRead
    transaction: MoneyTransactionRead | None


class SubscriptionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    account_id: uuid.UUID
    category_id: uuid.UUID | None = None
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    frequency: RecurrenceFrequency
    started_on: date
    next_due_date: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("name", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class SubscriptionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    frequency: RecurrenceFrequency | None = None
    next_due_date: date | None = None
    status: SubscriptionStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)


class SubscriptionRead(BaseModel):
    id: uuid.UUID
    name: str
    account_id: uuid.UUID
    account: AccountRead | None
    category_id: uuid.UUID | None
    category: CategoryRead | None
    recurring_transaction_id: uuid.UUID | None
    amount: Decimal
    currency: str
    frequency: RecurrenceFrequency
    annual_cost: Decimal
    started_on: date
    next_due_date: date
    status: SubscriptionStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
