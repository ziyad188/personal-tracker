from typing import Generic, TypeVar

from pydantic import BaseModel

DataT = TypeVar("DataT")


class ApiError(BaseModel):
    field: str | None = None
    code: str
    message: str


class ApiResponse(BaseModel, Generic[DataT]):
    success: bool
    data: DataT | None
    message: str | None = None
    errors: list[ApiError] | None = None


class PaginatedResponse(BaseModel, Generic[DataT]):
    items: list[DataT]
    page: int
    page_size: int
    total: int
    pages: int


def ok(data: DataT, message: str | None = None) -> ApiResponse[DataT]:
    return ApiResponse(success=True, data=data, message=message, errors=None)
