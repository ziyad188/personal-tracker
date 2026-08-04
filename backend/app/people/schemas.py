import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.ledger.schemas import TransactionRead
from app.people.models import ContactStatus, PeopleLedgerStatus


class ContactCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("name", "phone", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ContactUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    status: ContactStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("name", "phone", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ContactRead(BaseModel):
    id: uuid.UUID
    name: str
    email: str | None
    phone: str | None
    status: ContactStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReceivableCreate(BaseModel):
    contact_id: uuid.UUID
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    lent_on: date
    due_date: date | None = None
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("description", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ReceivableExtend(BaseModel):
    due_date: date
    notes: str | None = Field(default=None, max_length=2000)


class ReceivableRepaymentCreate(BaseModel):
    destination_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    paid_on: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class ReceivableWriteOffCreate(BaseModel):
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    written_off_on: date
    notes: str | None = Field(default=None, max_length=2000)


class ReceivableRead(BaseModel):
    id: uuid.UUID
    contact_id: uuid.UUID
    contact: ContactRead | None = None
    account_id: uuid.UUID
    source_account_id: uuid.UUID
    transaction_id: uuid.UUID
    principal_amount: Decimal
    amount_repaid: Decimal
    amount_written_off: Decimal
    remaining_amount: Decimal
    currency: str
    lent_on: date
    due_date: date | None
    status: PeopleLedgerStatus
    is_overdue: bool
    description: str
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReceivableRepaymentRead(BaseModel):
    id: uuid.UUID
    receivable_id: uuid.UUID
    destination_account_id: uuid.UUID
    transaction_id: uuid.UUID
    amount: Decimal
    currency: str
    paid_on: date
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReceivableDetail(BaseModel):
    receivable: ReceivableRead
    repayments: list[ReceivableRepaymentRead]
    transaction: TransactionRead


class BorrowingCreate(BaseModel):
    contact_id: uuid.UUID
    destination_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    borrowed_on: date
    due_date: date | None = None
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("description", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class BorrowingRepaymentCreate(BaseModel):
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    paid_on: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class BorrowingRead(BaseModel):
    id: uuid.UUID
    contact_id: uuid.UUID
    contact: ContactRead | None = None
    account_id: uuid.UUID
    destination_account_id: uuid.UUID
    transaction_id: uuid.UUID
    principal_amount: Decimal
    amount_repaid: Decimal
    remaining_amount: Decimal
    currency: str
    borrowed_on: date
    due_date: date | None
    status: PeopleLedgerStatus
    is_overdue: bool
    description: str
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class BorrowingRepaymentRead(BaseModel):
    id: uuid.UUID
    borrowing_id: uuid.UUID
    source_account_id: uuid.UUID
    transaction_id: uuid.UUID
    amount: Decimal
    currency: str
    paid_on: date
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class BorrowingDetail(BaseModel):
    borrowing: BorrowingRead
    repayments: list[BorrowingRepaymentRead]
    transaction: TransactionRead


class ContactLedger(BaseModel):
    contact: ContactRead
    receivables: list[ReceivableRead]
    borrowings: list[BorrowingRead]
    total_receivable: Decimal
    total_borrowed: Decimal
    net_position: Decimal
    currency: str | None
