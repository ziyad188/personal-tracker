import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.accounts.schemas import AccountRead
from app.ledger.models import EntrySide, TransactionStatus, TransactionType


class TransactionEntryCreate(BaseModel):
    account_id: uuid.UUID
    side: EntrySide
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    memo: str | None = Field(default=None, max_length=255)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("memo")
    @classmethod
    def strip_blank_memo(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class TransactionCreate(BaseModel):
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    transaction_type: TransactionType = TransactionType.GENERAL
    reference: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=2000)
    entries: list[TransactionEntryCreate] = Field(min_length=2)

    @field_validator("description", "reference", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class TransactionEntryRead(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    account: AccountRead | None = None
    side: EntrySide
    amount: Decimal
    currency: str
    memo: str | None
    line_number: int
    created_at: datetime

    model_config = {"from_attributes": True}


class TransactionRead(BaseModel):
    id: uuid.UUID
    transaction_date: date
    description: str
    transaction_type: TransactionType
    status: TransactionStatus
    reference: str | None
    notes: str | None
    posted_at: datetime | None
    reversed_at: datetime | None
    entries: list[TransactionEntryRead]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AccountLedgerEntriesResponse(BaseModel):
    account_id: uuid.UUID
    entries: list[TransactionEntryRead]
    running_balance: Decimal


class TransactionListResponse(BaseModel):
    transactions: list[TransactionRead]
