import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.budgets.models import BudgetAlertStatus, BudgetPeriodType
from app.transactions.schemas import CategoryRead


class BudgetCategoryCreate(BaseModel):
    category_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))


class BudgetCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    currency: str = Field(min_length=3, max_length=3)
    period_type: BudgetPeriodType = BudgetPeriodType.MONTHLY
    start_date: date
    end_date: date
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    reserved_emergency_amount: Decimal = Field(
        default=Decimal("0.00"),
        max_digits=18,
        decimal_places=2,
        ge=Decimal("0.00"),
    )
    categories: list[BudgetCategoryCreate] = Field(default_factory=list, max_length=100)
    alert_thresholds: list[Decimal] = Field(
        default_factory=lambda: [Decimal("80.00"), Decimal("100.00")],
        max_length=10,
    )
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
    def valid_period(self) -> "BudgetCreate":
        if self.start_date > self.end_date:
            raise ValueError("Budget start date must be before end date")
        category_total = sum(category.amount for category in self.categories)
        if category_total > self.amount:
            raise ValueError("Category budgets cannot exceed overall budget")
        return self


class BudgetUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    end_date: date | None = None
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    reserved_emergency_amount: Decimal | None = Field(
        default=None,
        max_digits=18,
        decimal_places=2,
    )
    is_active: bool | None = None
    notes: str | None = Field(default=None, max_length=2000)


class BudgetCategoryRead(BaseModel):
    id: uuid.UUID
    category_id: uuid.UUID
    category: CategoryRead | None
    amount: Decimal
    spent_amount: Decimal
    remaining_amount: Decimal
    usage_percent: Decimal

    model_config = {"from_attributes": True}


class BudgetAlertRead(BaseModel):
    id: uuid.UUID
    threshold_percent: Decimal
    status: BudgetAlertStatus
    triggered_at: datetime | None

    model_config = {"from_attributes": True}


class BudgetRead(BaseModel):
    id: uuid.UUID
    name: str
    currency: str
    period_type: BudgetPeriodType
    start_date: date
    end_date: date
    amount: Decimal
    spent_amount: Decimal
    refunded_amount: Decimal
    net_usage_amount: Decimal
    remaining_amount: Decimal
    usage_percent: Decimal
    forecast_amount: Decimal
    reserved_emergency_amount: Decimal
    is_active: bool
    notes: str | None
    categories: list[BudgetCategoryRead]
    alerts: list[BudgetAlertRead]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SafeToSpendRead(BaseModel):
    currency: str
    spendable_balance: Decimal
    reserved_emergency_amount: Decimal
    planned_expense_reserve_amount: Decimal = Decimal("0.00")
    budget_remaining_amount: Decimal
    safe_to_spend: Decimal
    budget: BudgetRead | None
