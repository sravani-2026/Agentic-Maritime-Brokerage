
import os
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from pydantic import BaseModel, EmailStr

from app.database import get_connection
from app.auth import verify_password


# --------------------------------------------------
# ADMIN ROUTER AND JWT SETTINGS
# --------------------------------------------------

router = APIRouter(prefix="/admin", tags=["Admin"])

SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY environment variable is missing")

ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60

security = HTTPBearer()


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class AdminLoginRequest(BaseModel):
    email: EmailStr
    password: str


class QuotationStatusUpdate(BaseModel):
    status: str


# --------------------------------------------------
# CREATE ADMIN TOKEN
# --------------------------------------------------

def create_admin_token(email: str):
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": email,
        "role": "admin",
        "exp": expire
    }

    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


# --------------------------------------------------
# VERIFY ADMIN TOKEN
# --------------------------------------------------

def get_current_admin(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        email = payload.get("sub")

        if not email or payload.get("role") != "admin":
            raise HTTPException(
                status_code=403,
                detail="Admin access required"
            )

    except JWTError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired admin token"
        )

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT id, name, email, role
            FROM users
            WHERE email = ?
            """,
            (email,)
        )

        user = cursor.fetchone()

        if not user or user["role"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Admin access denied"
            )

        return dict(user)

    finally:
        conn.close()


# --------------------------------------------------
# ADMIN LOGIN
# --------------------------------------------------

@router.post("/login")
def admin_login(data: AdminLoginRequest):

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT * FROM users WHERE email = ?",
            (data.email.lower(),)
        )

        user = cursor.fetchone()

        if (
            not user
            or user["role"] != "admin"
            or not verify_password(data.password, user["password"])
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid admin email or password"
            )

        token = create_admin_token(user["email"])

        return {
            "message": "Admin login successful",
            "access_token": token,
            "token_type": "bearer",
            "admin": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "role": user["role"]
            }
        }

    finally:
        conn.close()


# --------------------------------------------------
# GET ALL USERS
# --------------------------------------------------

@router.get("/users")
def get_all_users(
    admin_user: dict = Depends(get_current_admin)
):

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT id, name, email, role
            FROM users
            ORDER BY id DESC
            """
        )

        users = [dict(row) for row in cursor.fetchall()]

        return {
            "message": "Users retrieved successfully",
            "total_users": len(users),
            "users": users
        }

    finally:
        conn.close()


# --------------------------------------------------
# GET ALL QUOTATIONS
# --------------------------------------------------

@router.get("/quotations")
def get_all_quotations(
    admin_user: dict = Depends(get_current_admin)
):

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT
                q.id,
                q.user_id,
                q.route_id,
                q.origin,
                q.destination,
                q.containers,
                q.total_amount,
                q.status,
                q.created_at,
                u.name AS user_name,
                u.email AS user_email
            FROM quotations q
            LEFT JOIN users u ON q.user_id = u.id
            ORDER BY q.id DESC
            """
        )

        quotations = [
            dict(row) for row in cursor.fetchall()
        ]

        return {
            "message": "Quotations retrieved successfully",
            "total_quotations": len(quotations),
            "quotations": quotations
        }

    finally:
        conn.close()


# --------------------------------------------------
# APPROVE OR REJECT QUOTATION
# --------------------------------------------------

@router.patch("/quotations/{quotation_id}/status")
def update_quotation_status(
    quotation_id: int,
    data: QuotationStatusUpdate,
    admin_user: dict = Depends(get_current_admin)
):

    if data.status not in ["Approved", "Rejected"]:
        raise HTTPException(
            status_code=400,
            detail="Status must be Approved or Rejected"
        )

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT id, status
            FROM quotations
            WHERE id = ?
            """,
            (quotation_id,)
        )

        quotation = cursor.fetchone()

        if not quotation:
            raise HTTPException(
                status_code=404,
                detail="Quotation not found"
            )

        if quotation["status"] != "Pending":
            raise HTTPException(
                status_code=400,
                detail="Quotation is already processed"
            )

        cursor.execute(
            """
            UPDATE quotations
            SET status = ?
            WHERE id = ?
            """,
            (data.status, quotation_id)
        )

        conn.commit()

        return {
            "message": f"Quotation {data.status.lower()} successfully",
            "quotation_id": quotation_id,
            "status": data.status
        }

    finally:
        conn.close()


