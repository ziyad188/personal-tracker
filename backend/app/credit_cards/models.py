import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Index, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Account
from app.db.base import Base, TimestampMixin, UserOwnedMixin, UUIDPrimaryKeyMixin
from app.ledger.models import Transaction


class CreditCardStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class CardNetwork(str, enum.Enum):
    VISA = "VISA"
    MASTERCARD = "MASTERCARD"
    AMEX = "AMEX"
    RUPAY = "RUPAY"
    DISCOVER = "DISCOVER"
    OTHER = "OTHER"


class StatementStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    GENERATED = "GENERATED"
    RECONCILED = "RECONCILED"


class StatementPaymentStatus(str, enum.Enum):
    UNPAID = "UNPAID"
    PARTIAL = "PARTIAL"
    PAID = "PAID"
    OVERPAID = "OVERPAID"


class CreditCard(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "credit_cards"

    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        unique=True,
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    institution_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    card_number_last4: Mapped[str | None] = mapped_column(String(4), nullable=True)
    card_number_mask: Mapped[str | None] = mapped_column(String(32), nullable=True)
    network: Mapped[CardNetwork] = mapped_column(
        Enum(CardNetwork, name="card_network"),
        default=CardNetwork.OTHER,
        nullable=False,
    )
    credit_limit: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    billing_day: Mapped[int] = mapped_column(nullable=False)
    due_day: Mapped[int] = mapped_column(nullable=False)
    interest_rate: Mapped[Decimal | None] = mapped_column(Numeric(8, 4), nullable=True)
    annual_fee: Mapped[Decimal | None] = mapped_column(Numeric(18, 2), nullable=True)
    reward_points: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    cashback_balance: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    status: Mapped[CreditCardStatus] = mapped_column(
        Enum(CreditCardStatus, name="credit_card_status"),
        default=CreditCardStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    default_payment_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    account: Mapped[Account] = relationship(foreign_keys=[account_id])
    default_payment_account: Mapped[Account | None] = relationship(
        foreign_keys=[default_payment_account_id]
    )

    __table_args__ = (
        Index("ix_credit_cards_user_status", "user_id", "status"),
        Index("ix_credit_cards_user_name", "user_id", "name"),
    )


class CreditCardStatement(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "credit_card_statements"

    credit_card_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("credit_cards.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    statement_start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    statement_end_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    statement_balance: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    minimum_due: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    total_due: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    amount_paid: Mapped[Decimal] = mapped_column(
        Numeric(18, 2), default=Decimal("0.00"), nullable=False
    )
    status: Mapped[StatementStatus] = mapped_column(
        Enum(StatementStatus, name="credit_card_statement_status"),
        default=StatementStatus.DRAFT,
        index=True,
        nullable=False,
    )
    payment_status: Mapped[StatementPaymentStatus] = mapped_column(
        Enum(StatementPaymentStatus, name="credit_card_statement_payment_status"),
        default=StatementPaymentStatus.UNPAID,
        index=True,
        nullable=False,
    )
    reconciled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    credit_card: Mapped[CreditCard] = relationship()

    __table_args__ = (
        Index(
            "ix_credit_card_statements_card_cycle",
            "credit_card_id",
            "statement_start_date",
            "statement_end_date",
            unique=True,
        ),
    )


class CreditCardStatementTransaction(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "credit_card_statement_transactions"

    statement_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("credit_card_statements.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)

    statement: Mapped[CreditCardStatement] = relationship()
    transaction: Mapped[Transaction] = relationship()

    __table_args__ = (
        Index(
            "ix_credit_card_statement_transactions_unique",
            "statement_id",
            "transaction_id",
            unique=True,
        ),
    )


class CreditCardPayment(UUIDPrimaryKeyMixin, TimestampMixin, UserOwnedMixin, Base):
    __tablename__ = "credit_card_payments"

    credit_card_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("credit_cards.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    source_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("transactions.id", ondelete="RESTRICT"),
        unique=True,
        index=True,
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)

    credit_card: Mapped[CreditCard] = relationship()
    source_account: Mapped[Account] = relationship()
    transaction: Mapped[Transaction] = relationship()

    __table_args__ = (
        Index("ix_credit_card_payments_card_created", "credit_card_id", "created_at"),
    )
