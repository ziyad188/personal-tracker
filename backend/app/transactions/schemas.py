import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.ledger.schemas import TransactionRead
from app.transactions.models import CategoryType, WorkflowTransactionType


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    category_type: CategoryType
    color: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=80)

    @field_validator("name", "color", "icon")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    category_type: CategoryType | None = None
    color: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=80)
    is_active: bool | None = None

    @field_validator("name", "color", "icon")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class CategoryRead(BaseModel):
    id: uuid.UUID
    name: str
    category_type: CategoryType
    color: str | None
    icon: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MerchantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    website: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("name", "website", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class MerchantUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    website: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None

    @field_validator("name", "website", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class MerchantRead(BaseModel):
    id: uuid.UUID
    name: str
    website: str | None
    notes: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ExpenseSplitCreate(BaseModel):
    category_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    subcategory_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)


class IncomeCreate(BaseModel):
    account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    category_id: uuid.UUID | None = None
    merchant_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=20)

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


class ExpenseCreate(BaseModel):
    account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    category_id: uuid.UUID | None = None
    merchant_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=20)
    splits: list[ExpenseSplitCreate] = Field(default_factory=list, max_length=50)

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

    @model_validator(mode="after")
    def require_category_or_splits(self) -> "ExpenseCreate":
        if not self.category_id and not self.splits:
            raise ValueError("Expense requires a category or split categories")
        if self.splits and sum(split.amount for split in self.splits) != self.amount:
            raise ValueError("Expense splits must equal the transaction amount")
        return self


class TransferCreate(BaseModel):
    source_account_id: uuid.UUID
    destination_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @model_validator(mode="after")
    def different_accounts(self) -> "TransferCreate":
        if self.source_account_id == self.destination_account_id:
            raise ValueError("Transfer source and destination must be different")
        return self


class RefundCreate(BaseModel):
    account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    original_transaction_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None
    merchant_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class TransactionSplitRead(BaseModel):
    id: uuid.UUID
    category: CategoryRead | None
    merchant: MerchantRead | None
    split_type: WorkflowTransactionType
    amount: Decimal
    currency: str
    notes: str | None

    model_config = {"from_attributes": True}


class MoneyTransactionRead(BaseModel):
    transaction: TransactionRead
    splits: list[TransactionSplitRead]
    tags: list[str]


class TransactionListResponse(BaseModel):
    transactions: list[MoneyTransactionRead]
