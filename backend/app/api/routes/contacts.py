import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.people.schemas import ContactCreate, ContactLedger, ContactRead, ContactUpdate
from app.people.service import PeopleService

router = APIRouter()


@router.post("", response_model=ApiResponse[ContactRead])
async def create_contact(
    payload: ContactCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ContactRead]:
    contact = await PeopleService(db).create_contact(user=user, payload=payload)
    return ok(ContactRead.model_validate(contact))


@router.get("", response_model=ApiResponse[list[ContactRead]])
async def list_contacts(
    include_inactive: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[ContactRead]]:
    contacts = await PeopleService(db).list_contacts(
        user=user,
        include_inactive=include_inactive,
    )
    return ok([ContactRead.model_validate(contact) for contact in contacts])


@router.get("/{contact_id}", response_model=ApiResponse[ContactRead])
async def get_contact(
    contact_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ContactRead]:
    contact = await PeopleService(db).get_contact(user=user, contact_id=contact_id)
    return ok(ContactRead.model_validate(contact))


@router.patch("/{contact_id}", response_model=ApiResponse[ContactRead])
async def update_contact(
    contact_id: uuid.UUID,
    payload: ContactUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ContactRead]:
    contact = await PeopleService(db).update_contact(
        user=user,
        contact_id=contact_id,
        payload=payload,
    )
    return ok(ContactRead.model_validate(contact))


@router.delete("/{contact_id}", response_model=ApiResponse[ContactRead])
async def deactivate_contact(
    contact_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ContactRead]:
    contact = await PeopleService(db).deactivate_contact(user=user, contact_id=contact_id)
    return ok(ContactRead.model_validate(contact))


@router.get("/{contact_id}/ledger", response_model=ApiResponse[ContactLedger])
async def get_contact_ledger(
    contact_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ContactLedger]:
    ledger = await PeopleService(db).get_contact_ledger(user=user, contact_id=contact_id)
    return ok(ledger)
