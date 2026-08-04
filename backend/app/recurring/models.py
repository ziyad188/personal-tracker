import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Date, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin
from app.ledger.models import Transaction
from app.transactions.models import Category, Merchant, WorkflowTransactionType


class RecurrenceFrequency(str, enum.Enum):
    DAILY = "DAILY"
    WEEKLY = "WEEKLY"
    MONTHLY = "MONTHLY"
    YEARLY = "YEARLY"


class RecurringMode(str, enum.Enum):
    REMINDER = "REMINDER"
    AUTO_CREATE = "AUTO_CREATE"


class RecurringStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    ENDED = "ENDED"


class OccurrenceStatus(str, enum.Enum):
    UPCOMING = "UPCOMING"
    CREATED = "CREATED"
    SKIPPED = "SKIPPED"
    MISSED = "MISSED"


class SubscriptionStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    CANCELLED = "CANCELLED"


class RecurringTransaction(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "recurring_transactions"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    transaction_type: Mapped[WorkflowTransactionType] = mapped_column(
        Enum(WorkflowTransactionType, name="workflow_transaction_type"),
        index=True,
        nullable=False,
    )
    mode: Mapped[RecurringMode] = mapped_column(
        Enum(RecurringMode, name="recurring_mode"),
        default=RecurringMode.REMINDER,
        nullable=False,
    )
    status: Mapped[RecurringStatus] = mapped_column(
        Enum(RecurringStatus, name="recurring_status"),
        default=RecurringStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    frequency: Mapped[RecurrenceFrequency] = mapped_column(
        Enum(RecurrenceFrequency, name="recurrence_frequency"),
        nullable=False,
    )
    interval_count: Mapped[int] = mapped_column(default=1, nullable=False)
    start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)
    next_due_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)
    source_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    destination_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    merchant_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("merchants.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    source_account: Mapped[Account | None] = relationship(foreign_keys=[source_account_id])
    destination_account: Mapped[Account | None] = relationship(
        foreign_keys=[destination_account_id]
    )
    category: Mapped[Category | None] = relationship()
    merchant: Mapped[Merchant | None] = relationship()
    occurrences: Mapped[list["RecurringOccurrence"]] = relationship(
        back_populates="recurring_transaction",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("ix_recurring_transactions_user_status_due", "user_id", "status", "next_due_date"),
    )


class RecurringOccurrence(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "recurring_occurrences"

    recurring_transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("recurring_transactions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    scheduled_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    status: Mapped[OccurrenceStatus] = mapped_column(
        Enum(OccurrenceStatus, name="recurring_occurrence_status"),
        default=OccurrenceStatus.UPCOMING,
        index=True,
        nullable=False,
    )
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    recurring_transaction: Mapped[RecurringTransaction] = relationship(back_populates="occurrences")
    transaction: Mapped[Transaction | None] = relationship()

    __table_args__ = (
        Index(
            "ix_recurring_occurrences_unique_date",
            "recurring_transaction_id",
            "scheduled_date",
            unique=True,
        ),
    )


class Subscription(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "subscriptions"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    recurring_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("recurring_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    frequency: Mapped[RecurrenceFrequency] = mapped_column(
        Enum(RecurrenceFrequency, name="recurrence_frequency"),
        nullable=False,
    )
    started_on: Mapped[date] = mapped_column(Date, nullable=False)
    next_due_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    status: Mapped[SubscriptionStatus] = mapped_column(
        Enum(SubscriptionStatus, name="subscription_status"),
        default=SubscriptionStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    account: Mapped[Account] = relationship()
    category: Mapped[Category | None] = relationship()
    recurring_transaction: Mapped[RecurringTransaction | None] = relationship()

    __table_args__ = (
        Index("ix_subscriptions_user_status_due", "user_id", "status", "next_due_date"),
    )
