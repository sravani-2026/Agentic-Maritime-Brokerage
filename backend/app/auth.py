
import sqlite3
import hashlib
import secrets
import os
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from .database import get_connection

router = APIRouter(prefix="/auth", tags=["Authentication"])

SECRET_KEY = os.getenv("JWT_SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY environment variable is missing")

ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60
security = HTTPBearer()


class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    phone: str = Field(min_length=7, max_length=30)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Full name cannot be empty.")
        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value):
        value = value.strip()
        digits = re.sub(r"\D", "", value)
        if (
            not re.fullmatch(r"\+?[0-9\s().-]+", value)
            or not 7 <= len(digits) <= 15
        ):
            raise ValueError(
                "Enter a valid phone number with 7 to 15 digits."
            )
        return value


class PasswordUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_password_confirmation(self):
        if self.new_password != self.confirm_password:
            raise ValueError("New password and confirmation do not match.")
        return self


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    hashed = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode(),
        salt.encode(),
        100000
    ).hex()

    return f"{salt}:{hashed}"


def verify_password(password: str, stored_password: str) -> bool:
    try:
        salt, original_hash = stored_password.split(":")
        hashed = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode(),
            salt.encode(),
            100000
        ).hex()

        return secrets.compare_digest(hashed, original_hash)
    except (ValueError, AttributeError):
        return False


def create_user_token(email: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=TOKEN_EXPIRE_MINUTES
    )
    return jwt.encode(
        {
            "sub": email,
            "role": "user",
            "exp": expire
        },
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )
        email = payload.get("sub")

        if not email or payload.get("role") != "user":
            raise HTTPException(
                status_code=403,
                detail="Customer access required"
            )
    except JWTError as err:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired customer token"
        ) from err

    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, name, email, role, is_active
            FROM users
            WHERE email = ?
            """,
            (email,)
        )
        user = cursor.fetchone()

        if not user or user["role"] != "user":
            raise HTTPException(
                status_code=403,
                detail="Customer access denied"
            )
        if not user["is_active"]:
            raise HTTPException(
                status_code=403,
                detail="This account is deactivated. Contact an administrator."
            )

        return dict(user)
    finally:
        conn.close()


@router.get("/profile")
def get_customer_profile(current_user: dict = Depends(get_current_user)):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, name, email, phone
            FROM users
            WHERE id = ? AND role = 'user'
            """,
            (current_user["id"],)
        )
        user = cursor.fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="Customer not found.")
        return dict(user)
    finally:
        conn.close()


@router.patch("/profile")
def update_customer_profile(
    data: ProfileUpdateRequest,
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE users
            SET name = ?, phone = ?
            WHERE id = ? AND role = 'user'
            """,
            (data.name, data.phone, current_user["id"])
        )
        if cursor.rowcount != 1:
            raise HTTPException(status_code=404, detail="Customer not found.")
        conn.commit()
        return {
            "message": "Profile updated successfully.",
            "name": data.name,
            "phone": data.phone
        }
    finally:
        conn.close()


@router.patch("/password")
def update_customer_password(
    data: PasswordUpdateRequest,
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT password
            FROM users
            WHERE id = ? AND role = 'user'
            """,
            (current_user["id"],)
        )
        user = cursor.fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="Customer not found.")
        if not verify_password(data.current_password, user["password"]):
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect."
            )
        cursor.execute(
            """
            UPDATE users
            SET password = ?
            WHERE id = ? AND role = 'user'
            """,
            (hash_password(data.new_password), current_user["id"])
        )
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="Customer password changed before this update."
            )
        conn.commit()
        return {"message": "Password changed successfully."}
    finally:
        conn.close()


@router.post("/register")
def register_user(data: RegisterRequest):
    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            "SELECT id FROM users WHERE lower(email) = lower(?)",
            (data.email,)
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="Email already registered"
            )

        cursor.execute(
            """
            INSERT INTO users (
                name, email, password, role, is_active, created_at
            )
            VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
            """,
            (
                data.name,
                data.email,
                hash_password(data.password),
                "user"
            )
        )

        conn.commit()

        return {"message": "Registration successful"}

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )
    finally:
        conn.close()


@router.post("/login")
def login_user(data: LoginRequest):
    conn = get_connection()
    cursor = conn.cursor()

    try:
        identifier = data.email.strip()
        cursor.execute(
            "SELECT * FROM users WHERE lower(email) = lower(?)",
            (identifier,)
        )
        user = cursor.fetchone()

        if not user and "@" not in identifier:
            cursor.execute(
                """
                SELECT *
                FROM users
                WHERE lower(name) = lower(?) AND role = 'user'
                ORDER BY id
                LIMIT 2
                """,
                (identifier,)
            )
            matching_users = cursor.fetchall()
            if len(matching_users) == 1:
                user = matching_users[0]

        if not user or not verify_password(
            data.password,
            user["password"]
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email, username or password"
            )
        if not user["is_active"]:
            raise HTTPException(
                status_code=403,
                detail="This account is deactivated. Contact an administrator."
            )

        return {
            "message": "Login successful",
            "user_id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "role": user["role"],
            "access_token": create_user_token(user["email"]),
            "token_type": "bearer"
        }
    finally:
        conn.close()
