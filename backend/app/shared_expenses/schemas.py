import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.ledger.schemas import TransactionRead
from app.people.schemas import ContactRead
from app.shared_expenses.models import SharedExpenseStatus
from app.transactions.schemas import CategoryRead, MerchantRead


class SharedExpenseParticipantCreate(BaseModel):
    contact_id: uuid.UUID
    share_amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    notes: str | None = Field(default=None, max_length=2000)


class SharedExpenseCreate(BaseModel):
    payer_account_id: uuid.UUID
    category_id: uuid.UUID
    merchant_id: uuid.UUID | None = None
    total_amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    user_share_amount: Decimal = Field(max_digits=18, decimal_places=2, ge=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    expense_date: date
    description: str = Field(min_length=1, max_length=255)
    participants: list[SharedExpenseParticipantCreate] = Field(min_length=1, max_length=50)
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

    @model_validator(mode="after")
    def shares_match_total(self) -> "SharedExpenseCreate":
        participant_total = sum(participant.share_amount for participant in self.participants)
        if self.user_share_amount + participant_total != self.total_amount:
            raise ValueError("User share and participant shares must equal total amount")
        return self


class SharedExpenseParticipantRead(BaseModel):
    id: uuid.UUID
    shared_expense_id: uuid.UUID
    contact_id: uuid.UUID
    contact: ContactRead | None = None
    receivable_account_id: uuid.UUID
    share_amount: Decimal
    amount_reimbursed: Decimal
    remaining_amount: Decimal
    currency: str
    status: SharedExpenseStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SharedExpenseRead(BaseModel):
    id: uuid.UUID
    payer_account_id: uuid.UUID
    transaction_id: uuid.UUID
    category_id: uuid.UUID
    category: CategoryRead | None = None
    merchant_id: uuid.UUID | None
    merchant: MerchantRead | None = None
    total_amount: Decimal
    user_share_amount: Decimal
    participant_share_amount: Decimal
    amount_reimbursed: Decimal
    remaining_reimbursement_amount: Decimal
    currency: str
    expense_date: date
    description: str
    status: SharedExpenseStatus
    notes: str | None
    participants: list[SharedExpenseParticipantRead]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReimbursementCreate(BaseModel):
    participant_id: uuid.UUID
    destination_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    paid_on: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class ReimbursementRead(BaseModel):
    id: uuid.UUID
    shared_expense_id: uuid.UUID
    participant_id: uuid.UUID
    destination_account_id: uuid.UUID
    transaction_id: uuid.UUID
    amount: Decimal
    currency: str
    paid_on: date
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SharedExpenseDetail(BaseModel):
    shared_expense: SharedExpenseRead
    reimbursements: list[ReimbursementRead]
    transaction: TransactionRead
