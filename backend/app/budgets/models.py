import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Enum, ForeignKey, Index, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin
from app.transactions.models import Category


class BudgetPeriodType(str, enum.Enum):
    MONTHLY = "MONTHLY"
    WEEKLY = "WEEKLY"


class BudgetAlertStatus(str, enum.Enum):
    OK = "OK"
    WARNING = "WARNING"
    EXCEEDED = "EXCEEDED"


class Budget(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "budgets"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    period_type: Mapped[BudgetPeriodType] = mapped_column(
        Enum(BudgetPeriodType, name="budget_period_type"),
        default=BudgetPeriodType.MONTHLY,
        index=True,
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    reserved_emergency_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(String(2000), nullable=True)

    periods: Mapped[list["BudgetPeriod"]] = relationship(
        back_populates="budget",
        cascade="all, delete-orphan",
    )
    categories: Mapped[list["BudgetCategory"]] = relationship(
        back_populates="budget",
        cascade="all, delete-orphan",
    )
    alerts: Mapped[list["BudgetAlert"]] = relationship(
        back_populates="budget",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("ix_budgets_user_active_period", "user_id", "is_active", "start_date", "end_date"),
    )


class BudgetPeriod(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "budget_periods"

    budget_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("budgets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    budgeted_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)

    budget: Mapped[Budget] = relationship(back_populates="periods")

    __table_args__ = (
        Index("ix_budget_periods_budget_dates", "budget_id", "start_date", "end_date"),
    )


class BudgetCategory(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "budget_categories"

    budget_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("budgets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("categories.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)

    budget: Mapped[Budget] = relationship(back_populates="categories")
    category: Mapped[Category] = relationship()

    __table_args__ = (
        Index("ix_budget_categories_unique", "budget_id", "category_id", unique=True),
    )


class BudgetAlert(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "budget_alerts"

    budget_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("budgets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    threshold_percent: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    status: Mapped[BudgetAlertStatus] = mapped_column(
        Enum(BudgetAlertStatus, name="budget_alert_status"),
        default=BudgetAlertStatus.OK,
        nullable=False,
    )
    triggered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    budget: Mapped[Budget] = relationship(back_populates="alerts")
