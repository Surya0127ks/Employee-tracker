from pydantic import BaseModel, Field
from typing import Optional


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=6, max_length=128)
    company_code: Optional[str] = Field(None, max_length=50)
    register_as_admin: bool = False


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str


class UserResponse(BaseModel):
    id: int
    name: str
    email: str
    company_code: Optional[str] = None
    is_admin: bool = False
    admin_level: int = 0
    workday_hours: int = 8

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    token: str
    user: UserResponse


class UpdateUserRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None
    workday_hours: Optional[int] = None


class AdminRegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=6, max_length=128)
    company_code: Optional[str] = Field(None, max_length=50)
