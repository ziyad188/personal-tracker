import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.accounts.schemas import AccountRead
from app.investments.models import (
    InvestmentAssetType,
    InvestmentTransactionType,
    SipFrequency,
    SipInstallmentStatus,
    SipStatus,
)
from app.ledger.schemas import TransactionRead


class InvestmentAccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    provider: str | None = Field(default=None, max_length=180)
    currency: str = Field(min_length=3, max_length=3)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("name", "provider", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class InvestmentAccountRead(BaseModel):
    id: uuid.UUID
    account_id: uuid.UUID
    account: AccountRead
    name: str
    provider: str | None
    currency: str
    is_active: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class InvestmentAssetCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    asset_type: InvestmentAssetType
    symbol: str | None = Field(default=None, max_length=80)
    isin: str | None = Field(default=None, max_length=32)
    currency: str = Field(min_length=3, max_length=3)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("name", "symbol", "isin", "notes")
    @classmethod
    def strip_blank_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class InvestmentAssetUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    symbol: str | None = Field(default=None, max_length=80)
    isin: str | None = Field(default=None, max_length=32)
    is_active: bool | None = None
    notes: str | None = Field(default=None, max_length=2000)


class InvestmentAssetRead(BaseModel):
    id: uuid.UUID
    name: str
    asset_type: InvestmentAssetType
    symbol: str | None
    isin: str | None
    currency: str
    is_active: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class InvestmentContributionCreate(BaseModel):
    investment_account_id: uuid.UUID
    asset_id: uuid.UUID
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    units: Decimal = Field(max_digits=24, decimal_places=6, gt=Decimal("0.000000"))
    price_per_unit: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    fees: Decimal = Field(default=Decimal("0.00"), max_digits=18, decimal_places=2)
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class InvestmentRedemptionCreate(BaseModel):
    investment_account_id: uuid.UUID
    asset_id: uuid.UUID
    destination_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    units: Decimal = Field(max_digits=24, decimal_places=6, gt=Decimal("0.000000"))
    price_per_unit: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    fees: Decimal = Field(default=Decimal("0.00"), max_digits=18, decimal_places=2)
    currency: str = Field(min_length=3, max_length=3)
    transaction_date: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class InvestmentTransactionRead(BaseModel):
    id: uuid.UUID
    investment_account: InvestmentAccountRead
    asset: InvestmentAssetRead
    cash_account: AccountRead
    ledger_transaction: TransactionRead
    transaction_type: InvestmentTransactionType
    transaction_date: date
    amount: Decimal
    units: Decimal
    price_per_unit: Decimal | None
    fees: Decimal
    currency: str
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class InvestmentValuationCreate(BaseModel):
    investment_account_id: uuid.UUID
    asset_id: uuid.UUID
    valuation_date: date
    units: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    price_per_unit: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    market_value: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_market_value_or_unit_price(self) -> "InvestmentValuationCreate":
        if self.market_value is None and (self.units is None or self.price_per_unit is None):
            raise ValueError("Valuation requires market value or units and price per unit")
        return self


class InvestmentValuationRead(BaseModel):
    id: uuid.UUID
    investment_account: InvestmentAccountRead
    asset: InvestmentAssetRead
    valuation_date: date
    units: Decimal | None
    price_per_unit: Decimal | None
    market_value: Decimal
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PortfolioHoldingRead(BaseModel):
    investment_account: InvestmentAccountRead
    asset: InvestmentAssetRead
    units: Decimal
    total_contributed: Decimal
    total_redeemed: Decimal
    net_invested: Decimal
    current_value: Decimal
    profit_loss: Decimal
    latest_valuation: InvestmentValuationRead | None


class PortfolioSummaryRead(BaseModel):
    currency: str
    total_contributed: Decimal
    total_redeemed: Decimal
    total_invested: Decimal
    current_value: Decimal
    profit_loss: Decimal
    holdings: list[PortfolioHoldingRead]


class SipCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    investment_account_id: uuid.UUID
    asset_id: uuid.UUID
    source_account_id: uuid.UUID
    amount: Decimal = Field(max_digits=18, decimal_places=2, gt=Decimal("0.00"))
    currency: str = Field(min_length=3, max_length=3)
    frequency: SipFrequency = SipFrequency.MONTHLY
    start_date: date
    next_due_date: date
    end_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()


class SipUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    next_due_date: date | None = None
    end_date: date | None = None
    status: SipStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)


class SipInstallmentCreate(BaseModel):
    due_date: date
    paid_on: date | None = None
    amount: Decimal | None = Field(default=None, max_digits=18, decimal_places=2)
    units: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    price_per_unit: Decimal | None = Field(default=None, max_digits=24, decimal_places=6)
    status: SipInstallmentStatus = SipInstallmentStatus.PLANNED
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def paid_installment_requires_units(self) -> "SipInstallmentCreate":
        if self.status == SipInstallmentStatus.PAID and (
            self.paid_on is None or self.units is None
        ):
            raise ValueError("Paid SIP installment requires paid_on and units")
        return self


class SipInstallmentRead(BaseModel):
    id: uuid.UUID
    investment_transaction_id: uuid.UUID | None
    due_date: date
    paid_on: date | None
    amount: Decimal
    units: Decimal | None
    price_per_unit: Decimal | None
    status: SipInstallmentStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SipRead(BaseModel):
    id: uuid.UUID
    name: str
    investment_account: InvestmentAccountRead
    asset: InvestmentAssetRead
    source_account: AccountRead
    amount: Decimal
    currency: str
    frequency: SipFrequency
    start_date: date
    next_due_date: date
    end_date: date | None
    status: SipStatus
    notes: str | None
    installments: list[SipInstallmentRead]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
