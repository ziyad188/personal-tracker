import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Boolean, Date, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin


class GoalType(str, enum.Enum):
    EMERGENCY_FUND = "EMERGENCY_FUND"
    CAR = "CAR"
    TRAVEL = "TRAVEL"
    HOUSE = "HOUSE"
    MARRIAGE = "MARRIAGE"
    BUSINESS = "BUSINESS"
    LAPTOP = "LAPTOP"
    EDUCATION = "EDUCATION"
    RETIREMENT = "RETIREMENT"
    CUSTOM = "CUSTOM"


class GoalStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class PlannedExpenseStatus(str, enum.Enum):
    PLANNED = "PLANNED"
    FUNDED = "FUNDED"
    PAID = "PAID"
    CANCELLED = "CANCELLED"


class FinancialGoal(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "financial_goals"

    name: Mapped[str] = mapped_column(String(180), nullable=False)
    goal_type: Mapped[GoalType] = mapped_column(
        Enum(GoalType, name="goal_type"),
        default=GoalType.CUSTOM,
        index=True,
        nullable=False,
    )
    target_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    current_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    target_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    monthly_contribution: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    priority: Mapped[int] = mapped_column(default=3, nullable=False)
    status: Mapped[GoalStatus] = mapped_column(
        Enum(GoalStatus, name="goal_status"),
        default=GoalStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    include_linked_balances: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    accounts: Mapped[list["GoalAccount"]] = relationship(
        back_populates="goal",
        cascade="all, delete-orphan",
    )
    contributions: Mapped[list["GoalContribution"]] = relationship(
        back_populates="goal",
        cascade="all, delete-orphan",
        order_by="GoalContribution.contribution_date.desc()",
    )

    __table_args__ = (
        Index("ix_financial_goals_user_status_target", "user_id", "status", "target_date"),
    )


class GoalAccount(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "goal_accounts"

    goal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("financial_goals.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )

    goal: Mapped[FinancialGoal] = relationship(back_populates="accounts")
    account: Mapped[Account] = relationship()

    __table_args__ = (
        Index("ix_goal_accounts_goal_account_unique", "goal_id", "account_id", unique=True),
    )


class GoalContribution(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "goal_contributions"

    goal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("financial_goals.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    contribution_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    goal: Mapped[FinancialGoal] = relationship(back_populates="contributions")
    account: Mapped[Account | None] = relationship()

    __table_args__ = (Index("ix_goal_contributions_goal_date", "goal_id", "contribution_date"),)


class PlannedExpense(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "planned_expenses"

    name: Mapped[str] = mapped_column(String(180), nullable=False)
    expected_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    saved_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    expected_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    priority: Mapped[int] = mapped_column(default=3, nullable=False)
    linked_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    monthly_allocation: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    include_in_safe_to_spend: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status: Mapped[PlannedExpenseStatus] = mapped_column(
        Enum(PlannedExpenseStatus, name="planned_expense_status"),
        default=PlannedExpenseStatus.PLANNED,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    linked_account: Mapped[Account | None] = relationship()

    __table_args__ = (
        Index("ix_planned_expenses_user_status_date", "user_id", "status", "expected_date"),
    )
