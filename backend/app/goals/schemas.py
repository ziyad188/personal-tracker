import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.accounts.schemas import AccountRead
from app.goals.models import GoalStatus, GoalType, PlannedExpenseStatus


class GoalCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    goal_type: GoalType = GoalType.CUSTOM
    target_amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    current_amount: Decimal = Field(
        default=Decimal("0.00"),
        max_digits=18,
        decimal_places=2,
        ge=Decimal("0.00"),
    )
    currency: str = Field(min_length=3, max_length=3)
    target_date: date
    monthly_contribution: Decimal = Field(
        default=Decimal("0.00"),
        max_digits=18,
        decimal_places=2,
        ge=Decimal("0.00"),
    )
    priority: int = Field(default=3, ge=1, le=5)
    include_linked_balances: bool = True
    linked_account_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)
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


class GoalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    target_amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    current_amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    target_date: date | None = None
    monthly_contribution: Decimal | None = Field(
        default=None,
        max_digits=18,
        decimal_places=2,
    )
    priority: int | None = Field(default=None, ge=1, le=5)
    status: GoalStatus | None = None
    include_linked_balances: bool | None = None
    linked_account_ids: list[uuid.UUID] | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=2000)


class GoalContributionCreate(BaseModel):
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    contribution_date: date
    account_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class GoalAccountRead(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    account: AccountRead

    model_config = {"from_attributes": True}


class GoalContributionRead(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID | None
    account: AccountRead | None
    contribution_date: date
    amount: Decimal
    currency: str
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class GoalProgressRead(BaseModel):
    goal_id: uuid.UUID
    currency: str
    target_amount: Decimal
    manual_current_amount: Decimal
    contribution_amount: Decimal
    linked_balance_amount: Decimal
    current_amount: Decimal
    remaining_amount: Decimal
    progress_percent: Decimal
    required_monthly_contribution: Decimal
    planned_monthly_contribution: Decimal
    months_remaining: int
    estimated_completion_date: date | None
    is_on_track: bool


class GoalRead(BaseModel):
    id: uuid.UUID
    name: str
    goal_type: GoalType
    target_amount: Decimal
    current_amount: Decimal
    currency: str
    target_date: date
    monthly_contribution: Decimal
    priority: int
    status: GoalStatus
    include_linked_balances: bool
    notes: str | None
    linked_accounts: list[GoalAccountRead]
    contributions: list[GoalContributionRead]
    progress: GoalProgressRead
    created_at: datetime
    updated_at: datetime


class PlannedExpenseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    expected_amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    saved_amount: Decimal = Field(
        default=Decimal("0.00"),
        max_digits=18,
        decimal_places=2,
        ge=Decimal("0.00"),
    )
    currency: str = Field(min_length=3, max_length=3)
    expected_date: date
    priority: int = Field(default=3, ge=1, le=5)
    linked_account_id: uuid.UUID | None = None
    monthly_allocation: Decimal = Field(
        default=Decimal("0.00"),
        max_digits=18,
        decimal_places=2,
        ge=Decimal("0.00"),
    )
    include_in_safe_to_spend: bool = True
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

    @model_validator(mode="after")
    def saved_cannot_exceed_expected(self) -> "PlannedExpenseCreate":
        if self.saved_amount > self.expected_amount:
            raise ValueError("Saved amount cannot exceed expected amount")
        return self


class PlannedExpenseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    expected_amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    saved_amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    expected_date: date | None = None
    priority: int | None = Field(default=None, ge=1, le=5)
    linked_account_id: uuid.UUID | None = None
    monthly_allocation: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    include_in_safe_to_spend: bool | None = None
    status: PlannedExpenseStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)


class PlannedExpenseRead(BaseModel):
    id: uuid.UUID
    name: str
    expected_amount: Decimal
    saved_amount: Decimal
    remaining_amount: Decimal
    currency: str
    expected_date: date
    priority: int
    linked_account_id: uuid.UUID | None
    linked_account: AccountRead | None
    monthly_allocation: Decimal
    include_in_safe_to_spend: bool
    status: PlannedExpenseStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class EmergencyFundRead(BaseModel):
    currency: str
    target_amount: Decimal
    current_amount: Decimal
    linked_balance_amount: Decimal
    monthly_essential_expense: Decimal
    months_covered: Decimal
    progress_percent: Decimal
    goal: GoalRead | None
