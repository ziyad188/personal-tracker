import enum
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Date, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin
from app.ledger.models import Transaction
from app.people.models import Contact
from app.transactions.models import Category, Merchant


class SharedExpenseStatus(str, enum.Enum):
    OPEN = "OPEN"
    PARTIAL = "PARTIAL"
    SETTLED = "SETTLED"


class SharedExpense(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "shared_expenses"

    payer_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="RESTRICT"),
        unique=True,
        nullable=False,
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("categories.id", ondelete="RESTRICT"),
        nullable=False,
    )
    merchant_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("merchants.id", ondelete="SET NULL"),
        nullable=True,
    )
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    user_share_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    participant_share_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    amount_reimbursed: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[SharedExpenseStatus] = mapped_column(
        Enum(SharedExpenseStatus, name="shared_expense_status"),
        default=SharedExpenseStatus.OPEN,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    payer_account: Mapped[Account] = relationship()
    transaction: Mapped[Transaction] = relationship()
    category: Mapped[Category] = relationship()
    merchant: Mapped[Merchant | None] = relationship()
    participants: Mapped[list["SharedExpenseParticipant"]] = relationship(
        back_populates="shared_expense",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("ix_shared_expenses_user_status_date", "user_id", "status", "expense_date"),
    )


class SharedExpenseParticipant(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "shared_expense_participants"

    shared_expense_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("shared_expenses.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    contact_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    receivable_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        unique=True,
        nullable=False,
    )
    share_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    amount_reimbursed: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    status: Mapped[SharedExpenseStatus] = mapped_column(
        Enum(SharedExpenseStatus, name="shared_expense_status"),
        default=SharedExpenseStatus.OPEN,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    shared_expense: Mapped[SharedExpense] = relationship(back_populates="participants")
    contact: Mapped[Contact] = relationship()
    receivable_account: Mapped[Account] = relationship()

    __table_args__ = (
        Index(
            "ix_shared_expense_participants_unique",
            "shared_expense_id",
            "contact_id",
            unique=True,
        ),
    )


class Reimbursement(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "reimbursements"

    shared_expense_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("shared_expenses.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    participant_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("shared_expense_participants.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    destination_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="RESTRICT"),
        unique=True,
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    paid_on: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    shared_expense: Mapped[SharedExpense] = relationship()
    participant: Mapped[SharedExpenseParticipant] = relationship()
    destination_account: Mapped[Account] = relationship()
    transaction: Mapped[Transaction] = relationship()
