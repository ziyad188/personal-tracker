import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin


class TransactionStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    POSTED = "POSTED"
    REVERSED = "REVERSED"


class TransactionType(str, enum.Enum):
    GENERAL = "GENERAL"
    OPENING_BALANCE = "OPENING_BALANCE"
    ADJUSTMENT = "ADJUSTMENT"
    REVERSAL = "REVERSAL"


class EntrySide(str, enum.Enum):
    DEBIT = "DEBIT"
    CREDIT = "CREDIT"


class TransactionLinkType(str, enum.Enum):
    REVERSAL = "REVERSAL"
    RELATED = "RELATED"


class Transaction(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "transactions"

    transaction_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    transaction_type: Mapped[TransactionType] = mapped_column(
        Enum(TransactionType, name="transaction_type"),
        default=TransactionType.GENERAL,
        index=True,
        nullable=False,
    )
    status: Mapped[TransactionStatus] = mapped_column(
        Enum(TransactionStatus, name="transaction_status"),
        default=TransactionStatus.DRAFT,
        index=True,
        nullable=False,
    )
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reversed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    entries: Mapped[list["TransactionEntry"]] = relationship(
        back_populates="transaction",
        cascade="all, delete-orphan",
        order_by="TransactionEntry.line_number",
    )

    __table_args__ = (
        Index("ix_transactions_user_status_date", "user_id", "status", "transaction_date"),
    )


class TransactionEntry(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "transaction_entries"

    transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    side: Mapped[EntrySide] = mapped_column(
        Enum(EntrySide, name="entry_side"),
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    memo: Mapped[str | None] = mapped_column(String(255), nullable=True)
    line_number: Mapped[int] = mapped_column(nullable=False)

    account: Mapped[Account] = relationship()
    transaction: Mapped[Transaction] = relationship(back_populates="entries")

    __table_args__ = (
        Index("ix_transaction_entries_user_account", "user_id", "account_id"),
        Index("ix_transaction_entries_transaction_line", "transaction_id", "line_number"),
    )


class TransactionLink(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "transaction_links"

    source_transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    target_transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    link_type: Mapped[TransactionLinkType] = mapped_column(
        Enum(TransactionLinkType, name="transaction_link_type"),
        nullable=False,
    )

    __table_args__ = (
        Index(
            "ix_transaction_links_source_target_type",
            "source_transaction_id",
            "target_transaction_id",
            "link_type",
            unique=True,
        ),
    )
