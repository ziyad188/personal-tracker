import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.accounts.models import AccountStatus, AccountType


class InstitutionRead(BaseModel):
    id: uuid.UUID
    name: str
    website: str | None
    color: str | None
    icon: str | None

    model_config = {"from_attributes": True}


class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    account_type: AccountType
    currency: str = Field(min_length=3, max_length=3)
    institution_id: uuid.UUID | None = None
    institution_name: str | None = Field(default=None, min_length=1, max_length=160)
    current_balance: Decimal = Field(default=Decimal("0.00"), max_digits=18, decimal_places=2)
    available_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    account_number: str | None = Field(default=None, min_length=4, max_length=64)
    branch: str | None = Field(default=None, max_length=160)
    ifsc: str | None = Field(default=None, max_length=32)
    minimum_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    notes: str | None = Field(default=None, max_length=2000)
    color: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=80)
    include_in_net_worth: bool = True
    include_in_safe_to_spend: bool = True

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("institution_name", "branch", "ifsc", "notes", "color", "icon")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    account_type: AccountType | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    institution_id: uuid.UUID | None = None
    institution_name: str | None = Field(default=None, min_length=1, max_length=160)
    current_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    available_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    account_number: str | None = Field(default=None, min_length=4, max_length=64)
    branch: str | None = Field(default=None, max_length=160)
    ifsc: str | None = Field(default=None, max_length=32)
    minimum_balance: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    notes: str | None = Field(default=None, max_length=2000)
    color: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=80)
    include_in_net_worth: bool | None = None
    include_in_safe_to_spend: bool | None = None

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        return value.upper() if value else None

    @field_validator("institution_name", "branch", "ifsc", "notes", "color", "icon")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class AccountRead(BaseModel):
    id: uuid.UUID
    institution_id: uuid.UUID | None
    institution: InstitutionRead | None = None
    name: str
    account_type: AccountType
    currency: str
    current_balance: Decimal
    available_balance: Decimal | None
    account_number_last4: str | None
    account_number_mask: str | None
    branch: str | None
    ifsc: str | None
    minimum_balance: Decimal | None
    status: AccountStatus
    notes: str | None
    color: str | None
    icon: str | None
    include_in_net_worth: bool
    include_in_safe_to_spend: bool
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AccountBalanceRead(BaseModel):
    account_id: uuid.UUID
    currency: str
    current_balance: Decimal
    available_balance: Decimal | None
    latest_snapshot_at: datetime | None


class AccountSummaryRead(BaseModel):
    account: AccountRead
    balance: AccountBalanceRead
    snapshot_count: int


class AccountListSummary(BaseModel):
    active_count: int
    archived_count: int
    net_worth_total: Decimal
    safe_to_spend_total: Decimal
    by_type: dict[AccountType, int]


class AccountListResponse(BaseModel):
    accounts: list[AccountRead]
    summary: AccountListSummary
