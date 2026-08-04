import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.accounts.schemas import AccountRead
from app.credit_cards.models import (
    CardNetwork,
    CreditCardStatus,
    StatementPaymentStatus,
    StatementStatus,
)
from app.transactions.schemas import MoneyTransactionRead


class CreditCardCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    institution_name: str | None = Field(default=None, max_length=160)
    card_number: str | None = Field(default=None, min_length=4, max_length=64)
    network: CardNetwork = CardNetwork.OTHER
    credit_limit: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    billing_day: int = Field(ge=1, le=31)
    due_day: int = Field(ge=1, le=31)
    interest_rate: Decimal | None = Field(default=None, max_digits=8, decimal_places=4)
    annual_fee: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    default_payment_account_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("name", "institution_name", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class CreditCardUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    institution_name: str | None = Field(default=None, max_length=160)
    network: CardNetwork | None = None
    credit_limit: Decimal | None = Field(
        default=None, max_digits=18, decimal_places=2, gt=Decimal("0.00")
    )
    billing_day: int | None = Field(default=None, ge=1, le=31)
    due_day: int | None = Field(default=None, ge=1, le=31)
    interest_rate: Decimal | None = Field(default=None, max_digits=8, decimal_places=4)
    annual_fee: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    reward_points: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    cashback_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    status: CreditCardStatus | None = None
    default_payment_account_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)


class CreditCardRead(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    account: AccountRead | None = None
    name: str
    institution_name: str | None
    card_number_last4: str | None
    card_number_mask: str | None
    network: CardNetwork
    credit_limit: Decimal
    billing_day: int
    due_day: int
    interest_rate: Decimal | None
    annual_fee: Decimal | None
    reward_points: Decimal
    cashback_balance: Decimal
    status: CreditCardStatus
    default_payment_account_id: uuid.UUID | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CreditCardPurchaseCreate(BaseModel):
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    category_id: uuid.UUID
    merchant_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class CreditCardRefundCreate(BaseModel):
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


class CreditCardPaymentCreate(BaseModel):
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class CreditCardSummary(BaseModel):
    credit_card: CreditCardRead
    currency: str
    credit_limit: Decimal
    current_outstanding: Decimal
    available_limit: Decimal
    utilization_percent: Decimal
    is_overpaid: bool


class CreditCardTransactionList(BaseModel):
    transactions: list[MoneyTransactionRead]


class CreditCardStatementCreate(BaseModel):
    statement_start_date: date
    statement_end_date: date
    due_date: date
    minimum_due: Decimal = Field(default=Decimal("0.00"), max_digits=18, decimal_places=2)
    notes: str | None = Field(default=None, max_length=2000)


class CreditCardStatementRead(BaseModel):
    id: uuid.UUID
    credit_card_id: uuid.UUID
    statement_start_date: date
    statement_end_date: date
    due_date: date
    statement_balance: Decimal
    minimum_due: Decimal
    total_due: Decimal
    amount_paid: Decimal
    status: StatementStatus
    payment_status: StatementPaymentStatus
    reconciled_at: datetime | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CreditCardStatementTransactionRead(BaseModel):
    id: uuid.UUID
    transaction_id: uuid.UUID
    amount: Decimal
    currency: str
    transaction: MoneyTransactionRead


class CreditCardStatementDetail(BaseModel):
    statement: CreditCardStatementRead
    transactions: list[CreditCardStatementTransactionRead]
    is_overdue: bool
    remaining_due: Decimal


class CreditCardStatementPaymentCreate(BaseModel):
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    description: str = Field(min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()
