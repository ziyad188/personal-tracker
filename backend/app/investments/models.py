import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Date, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin
from app.ledger.models import Transaction


class InvestmentAssetType(str, enum.Enum):
    MUTUAL_FUND = "MUTUAL_FUND"
    STOCK = "STOCK"
    ETF = "ETF"
    BOND = "BOND"
    CRYPTO = "CRYPTO"
    OTHER = "OTHER"


class InvestmentTransactionType(str, enum.Enum):
    CONTRIBUTION = "CONTRIBUTION"
    REDEMPTION = "REDEMPTION"


class SipStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    CANCELLED = "CANCELLED"


class SipInstallmentStatus(str, enum.Enum):
    PLANNED = "PLANNED"
    PAID = "PAID"
    MISSED = "MISSED"
    SKIPPED = "SKIPPED"


class SipFrequency(str, enum.Enum):
    WEEKLY = "WEEKLY"
    MONTHLY = "MONTHLY"
    QUARTERLY = "QUARTERLY"
    YEARLY = "YEARLY"


class InvestmentAsset(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "investment_assets"

    name: Mapped[str] = mapped_column(String(180), nullable=False)
    asset_type: Mapped[InvestmentAssetType] = mapped_column(
        Enum(InvestmentAssetType, name="investment_asset_type"),
        index=True,
        nullable=False,
    )
    symbol: Mapped[str | None] = mapped_column(String(80), nullable=True)
    isin: Mapped[str | None] = mapped_column(String(32), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        Index("ix_investment_assets_user_name", "user_id", "name"),
        Index("ix_investment_assets_user_symbol", "user_id", "symbol"),
    )


class InvestmentAccount(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "investment_accounts"

    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    provider: Mapped[str | None] = mapped_column(String(180), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    account: Mapped[Account] = relationship()

    __table_args__ = (Index("ix_investment_accounts_user_active", "user_id", "is_active"),)


class InvestmentTransaction(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "investment_transactions"

    investment_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_assets.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    cash_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    ledger_transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    transaction_type: Mapped[InvestmentTransactionType] = mapped_column(
        Enum(InvestmentTransactionType, name="investment_transaction_type"),
        index=True,
        nullable=False,
    )
    transaction_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    units: Mapped[Decimal] = mapped_column(Numeric(24, 6), nullable=False)
    price_per_unit: Mapped[Decimal | None] = mapped_column(Numeric(24, 6), nullable=True)
    fees: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0.00"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    investment_account: Mapped[InvestmentAccount] = relationship()
    asset: Mapped[InvestmentAsset] = relationship()
    cash_account: Mapped[Account] = relationship(foreign_keys=[cash_account_id])
    ledger_transaction: Mapped[Transaction] = relationship()

    __table_args__ = (
        Index(
            "ix_investment_transactions_user_date",
            "user_id",
            "transaction_date",
        ),
    )


class InvestmentValuation(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "investment_valuations"

    investment_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_accounts.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_assets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    valuation_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    units: Mapped[Decimal | None] = mapped_column(Numeric(24, 6), nullable=True)
    price_per_unit: Mapped[Decimal | None] = mapped_column(Numeric(24, 6), nullable=True)
    market_value: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    investment_account: Mapped[InvestmentAccount] = relationship()
    asset: Mapped[InvestmentAsset] = relationship()

    __table_args__ = (
        Index(
            "ix_investment_valuations_account_asset_date",
            "investment_account_id",
            "asset_id",
            "valuation_date",
        ),
    )


class SipPlan(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "sip_plans"

    name: Mapped[str] = mapped_column(String(180), nullable=False)
    investment_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_assets.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    source_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    frequency: Mapped[SipFrequency] = mapped_column(
        Enum(SipFrequency, name="sip_frequency"),
        default=SipFrequency.MONTHLY,
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    next_due_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[SipStatus] = mapped_column(
        Enum(SipStatus, name="sip_status"),
        default=SipStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    investment_account: Mapped[InvestmentAccount] = relationship()
    asset: Mapped[InvestmentAsset] = relationship()
    source_account: Mapped[Account] = relationship()
    installments: Mapped[list["SipInstallment"]] = relationship(
        back_populates="sip_plan",
        cascade="all, delete-orphan",
        order_by="SipInstallment.due_date.desc()",
    )

    __table_args__ = (Index("ix_sip_plans_user_status_due", "user_id", "status", "next_due_date"),)


class SipInstallment(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "sip_installments"

    sip_plan_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sip_plans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    investment_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("investment_transactions.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    due_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    paid_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    units: Mapped[Decimal | None] = mapped_column(Numeric(24, 6), nullable=True)
    price_per_unit: Mapped[Decimal | None] = mapped_column(Numeric(24, 6), nullable=True)
    status: Mapped[SipInstallmentStatus] = mapped_column(
        Enum(SipInstallmentStatus, name="sip_installment_status"),
        default=SipInstallmentStatus.PLANNED,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    sip_plan: Mapped[SipPlan] = relationship(back_populates="installments")
    investment_transaction: Mapped[InvestmentTransaction | None] = relationship()

    __table_args__ = (
        Index("ix_sip_installments_plan_due_unique", "sip_plan_id", "due_date", unique=True),
    )
