
import json
import sqlite3
import os
from calendar import month_name, monthrange
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional, get_args

from fastapi import APIRouter, HTTPException, Depends, Query
from fastapi.responses import Response
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    field_validator,
    model_validator
)

from .database import get_connection
from .auth import hash_password, verify_password
from .agents.route_agent import route_agent
from .models import (
    CargoType,
    QuotationRequest,
    SHIPMENT_STAGES,
    ShipmentStatusUpdate
)
from .services.quotation_service import QuotationService
from .services.report_export_service import (
    XLSX_MIME_TYPE,
    build_report_export
)


router = APIRouter(prefix="/admin", tags=["Admin"])

SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY environment variable is missing")

ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60

security = HTTPBearer()
quotation_service = QuotationService()
VALID_CARGO_TYPES = get_args(CargoType)

PRICING_COMPONENTS = {
    "base_freight": ("Base Freight", "USD"),
    "fuel_surcharge": ("Fuel Surcharge", "USD"),
    "port_charge": ("Port Charge", "USD"),
    "risk_surcharge": ("Risk Surcharge", "USD"),
    "demand_factor": ("Demand Factor", "factor"),
    "profit_margin": ("Profit Margin", "%")
}

APPROVAL_INSTRUCTIONS = (
    "Route and pricing verified.",
    "Shipment details verified.",
    "Pricing approved.",
    "Delivery requirements confirmed.",
    "Other – Add custom instruction."
)
REJECTION_REASONS = (
    "Requested route is unavailable.",
    "Port congestion.",
    "Pricing requires revision.",
    "Incomplete shipment details.",
    "Delivery requirements cannot be met.",
    "Other – Add custom reason."
)
OTHER_APPROVAL_INSTRUCTION = APPROVAL_INSTRUCTIONS[-1]
OTHER_REJECTION_REASON = REJECTION_REASONS[-1]


def _snapshot_before_pricing_change():
    result = quotation_service.snapshot_existing_quotations()
    if result["unavailable"]:
        first_unavailable = result["unavailable"][0]
        raise HTTPException(
            status_code=409,
            detail=(
                "Pricing cannot be changed until existing quotation "
                f"#{first_unavailable['quotation_id']} can be snapshotted: "
                f"{first_unavailable['message']}"
            )
        )


def _write_pricing_history(
    cursor,
    configuration,
    action,
    previous_value,
    updated_value,
    admin_user
):
    cursor.execute(
        """
        INSERT INTO pricing_history (
            pricing_id, component_key, component_name, route_id, action,
            previous_value, updated_value, unit, admin_id, admin_name
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            configuration.get("id"),
            configuration["component_key"],
            configuration["component_name"],
            configuration.get("route_id"),
            action,
            previous_value,
            updated_value,
            configuration["unit"],
            admin_user["id"],
            admin_user["name"]
        )
    )


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class AdminLoginRequest(BaseModel):
    email: EmailStr
    password: str


class AdminCredentialsUpdate(BaseModel):
    current_password: str
    email: Optional[EmailStr] = None
    new_password: Optional[str] = Field(default=None, min_length=1)


class QuotationStatusUpdate(BaseModel):
    status: str
    instructions: Optional[str] = Field(default=None, max_length=2000)
    custom_explanation: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("instructions", "custom_explanation")
    @classmethod
    def strip_quotation_feedback(cls, value):
        return value.strip() if value is not None else None


class AdminUserUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    email: EmailStr
    role: Literal["user", "admin"]

    @field_validator("name")
    @classmethod
    def strip_user_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Name cannot be empty.")
        return value

    @field_validator("email")
    @classmethod
    def normalize_user_email(cls, value):
        return str(value).strip().lower()


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class RouteFields(BaseModel):
    origin: str = Field(min_length=1, max_length=100)
    destination: str = Field(min_length=1, max_length=100)
    cargo_type: str = Field(min_length=1, max_length=100)
    distance_nm: int = Field(gt=0)
    transit_days: int = Field(gt=0)
    transshipments: int = Field(ge=0)
    service_level: Literal["Alternative", "Express", "Standard"]
    base_freight_usd: float = Field(gt=0, allow_inf_nan=False)

    @field_validator("transit_days", mode="before")
    @classmethod
    def require_transit_days(cls, value):
        if value is None or (
            isinstance(value, str) and not value.strip()
        ):
            raise ValueError("Transit days is required.")
        return value

    @field_validator("transshipments", mode="before")
    @classmethod
    def require_transshipments(cls, value):
        if value is None or (
            isinstance(value, str) and not value.strip()
        ):
            raise ValueError(
                "Transshipments is required; enter 0 if there are no transfers."
            )
        return value

    @field_validator("origin", "destination")
    @classmethod
    def strip_port_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Port names cannot be empty.")
        return value

    @field_validator("cargo_type")
    @classmethod
    def strip_cargo_type(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Cargo type cannot be empty.")
        return value

    @model_validator(mode="after")
    def ports_must_differ(self):
        if self.origin.casefold() == self.destination.casefold():
            raise ValueError("Origin and destination must be different.")
        return self


class RouteCreate(RouteFields):
    route_id: str = Field(
        min_length=1,
        max_length=40,
        pattern=r"^[A-Za-z0-9_-]+$"
    )

    @field_validator("route_id")
    @classmethod
    def strip_route_id(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Route ID cannot be empty.")
        return value


class PricingConfigurationInput(BaseModel):
    component_key: Literal[
        "base_freight",
        "fuel_surcharge",
        "port_charge",
        "risk_surcharge",
        "demand_factor",
        "profit_margin"
    ]
    value: float = Field(gt=0, allow_inf_nan=False)
    route_id: Optional[str] = Field(default=None, max_length=40)
    description: str = Field(default="", max_length=1000)
    applicable_conditions: str = Field(default="", max_length=1000)

    @field_validator("route_id")
    @classmethod
    def strip_route_id(cls, value):
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("description", "applicable_conditions")
    @classmethod
    def strip_optional_text(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def validate_component_value(self):
        if self.component_key == "profit_margin" and self.value >= 100:
            raise ValueError("Profit margin must be below 100%.")
        return self


class RoutePricingConfigurationInput(BaseModel):
    route_id: str = Field(
        min_length=1,
        max_length=40,
        pattern=r"^[A-Za-z0-9_-]+$"
    )
    fuel_surcharge_usd: float = Field(gt=0, allow_inf_nan=False)
    port_charge_usd: float = Field(gt=0, allow_inf_nan=False)
    demand_factor: float = Field(gt=0, allow_inf_nan=False)
    risk_surcharge_usd: float = Field(gt=0, allow_inf_nan=False)
    target_margin_percent: float = Field(gt=0, allow_inf_nan=False)

    @field_validator("route_id")
    @classmethod
    def strip_route_id(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Route ID cannot be empty.")
        return value

    @model_validator(mode="after")
    def validate_target_margin(self):
        if self.target_margin_percent >= 100:
            raise ValueError("Target margin must be below 100%.")
        return self


class CreateRoutePricingConfigurationInput(RoutePricingConfigurationInput):
    pricing_id: str = Field(
        min_length=4,
        max_length=32,
        pattern=r"^P\d{3,}$"
    )

    @field_validator("pricing_id", mode="before")
    @classmethod
    def strip_pricing_id(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("pricing_id")
    @classmethod
    def reject_zero_pricing_id(cls, value):
        if int(value[1:]) == 0:
            raise ValueError("Pricing ID number must be greater than zero.")
        return value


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

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


# --------------------------------------------------
# VERIFY ADMIN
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
            SELECT id, name, email, role, is_active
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
        if not user["is_active"]:
            raise HTTPException(
                status_code=403,
                detail="Admin account is deactivated."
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
            or not verify_password(
                data.password,
                user["password"]
            )
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid admin email or password"
            )
        if not user["is_active"]:
            raise HTTPException(
                status_code=403,
                detail="Admin account is deactivated."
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


@router.patch("/account/credentials")
def update_admin_credentials(
    data: AdminCredentialsUpdate,
    admin_user: dict = Depends(get_current_admin)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id, name, email, password, role
            FROM users
            WHERE id = ?
            """,
            (admin_user["id"],)
        )
        current_admin = cursor.fetchone()

        if not current_admin or current_admin["role"] != "admin":
            raise HTTPException(
                status_code=403,
                detail="Admin access denied"
            )

        if not verify_password(
            data.current_password,
            current_admin["password"]
        ):
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect"
            )

        new_email = current_admin["email"]
        if data.email is not None:
            new_email = str(data.email).strip().lower()
            cursor.execute(
                """
                SELECT id
                FROM users
                WHERE lower(email) = lower(?) AND id != ?
                """,
                (new_email, current_admin["id"])
            )
            if cursor.fetchone():
                raise HTTPException(
                    status_code=409,
                    detail="Email address is already in use"
                )

        email_changed = new_email != current_admin["email"]
        password_changed = data.new_password is not None
        if not email_changed and not password_changed:
            raise HTTPException(
                status_code=400,
                detail="Enter a new email address or password"
            )

        if email_changed and password_changed:
            cursor.execute(
                """
                UPDATE users
                SET email = ?, password = ?
                WHERE id = ? AND role = 'admin'
                """,
                (
                    new_email,
                    hash_password(data.new_password),
                    current_admin["id"]
                )
            )
        elif email_changed:
            cursor.execute(
                """
                UPDATE users
                SET email = ?
                WHERE id = ? AND role = 'admin'
                """,
                (new_email, current_admin["id"])
            )
        else:
            cursor.execute(
                """
                UPDATE users
                SET password = ?
                WHERE id = ? AND role = 'admin'
                """,
                (
                    hash_password(data.new_password),
                    current_admin["id"]
                )
            )

        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="Admin credentials changed before this update"
            )

        conn.commit()
        return {
            "message": "Admin credentials updated successfully",
            "access_token": create_admin_token(new_email),
            "token_type": "bearer",
            "admin": {
                "id": current_admin["id"],
                "name": current_admin["name"],
                "email": new_email,
                "role": "admin"
            }
        }
    except sqlite3.IntegrityError as err:
        conn.rollback()
        raise HTTPException(
            status_code=409,
            detail="Email address is already in use"
        ) from err
    finally:
        conn.close()


# --------------------------------------------------
# MANAGE ROUTES
# --------------------------------------------------

def _save_route_base_freight(route_id, value, admin_user):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id, component_key, component_name, value, unit, route_id
            FROM pricing_configurations
            WHERE component_key = 'base_freight' AND route_id = ?
            """,
            (route_id,)
        )
        existing = cursor.fetchone()

        if existing:
            configuration = dict(existing)
            cursor.execute(
                """
                UPDATE pricing_configurations
                SET value = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (value, admin_user["id"], configuration["id"])
            )
            _write_pricing_history(
                cursor,
                configuration,
                "updated",
                configuration["value"],
                value,
                admin_user
            )
        else:
            cursor.execute(
                """
                INSERT INTO pricing_configurations (
                    component_key, component_name, value, unit, currency,
                    route_id, description, applicable_conditions, updated_by
                )
                VALUES ('base_freight', 'Base Freight', ?, 'USD', 'USD', ?, ?, ?, ?)
                """,
                (
                    value,
                    route_id,
                    "Base freight configured with the shipping route.",
                    f"Applies to route {route_id}.",
                    admin_user["id"]
                )
            )
            configuration = {
                "id": cursor.lastrowid,
                "component_key": "base_freight",
                "component_name": "Base Freight",
                "unit": "USD",
                "route_id": route_id
            }
            _write_pricing_history(
                cursor,
                configuration,
                "created",
                None,
                value,
                admin_user
            )

        connection.commit()
    finally:
        connection.close()


@router.get("/routes")
def get_all_routes(
    admin_user: dict = Depends(get_current_admin)
):
    routes = route_agent.list_routes()

    return {
        "message": "Routes retrieved successfully",
        "admin": admin_user["name"],
        "total_routes": len(routes),
        "routes": routes
    }


@router.post("/routes", status_code=201)
def create_route(
    data: RouteCreate,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    try:
        route = route_agent.create_route(data.model_dump())
    except ValueError as err:
        raise HTTPException(
            status_code=409,
            detail=str(err)
        ) from err

    _save_route_base_freight(
        route["route_id"],
        route["base_freight_usd"],
        admin_user
    )

    return {
        "message": "Route created successfully",
        "route": route
    }


@router.put("/routes/{route_id}")
def update_route(
    route_id: str,
    data: RouteFields,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    try:
        route = route_agent.update_route(
            route_id,
            data.model_dump()
        )
    except KeyError as err:
        raise HTTPException(
            status_code=404,
            detail="Route not found"
        ) from err

    _save_route_base_freight(
        route["route_id"],
        route["base_freight_usd"],
        admin_user
    )

    return {
        "message": "Route updated successfully",
        "route": route
    }


@router.delete("/routes/{route_id}")
def delete_route(
    route_id: str,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    try:
        route_agent.delete_route(route_id)
    except KeyError as err:
        raise HTTPException(
            status_code=404,
            detail="Route not found"
        ) from err

    return {
        "message": "Route deleted successfully",
        "route_id": route_id
    }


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
            SELECT id, name, email, role, is_active, created_at
            FROM users
            ORDER BY id DESC
            """
        )

        users = [dict(row) for row in cursor.fetchall()]

        return {
            "message": "Users retrieved successfully",
            "admin": admin_user["name"],
            "total_users": len(users),
            "users": users
        }

    finally:
        conn.close()


def _ensure_another_active_admin(cursor, user_id):
    cursor.execute(
        """
        SELECT COUNT(*) AS remaining
        FROM users
        WHERE role = 'admin' AND is_active = 1 AND id != ?
        """,
        (user_id,)
    )
    if cursor.fetchone()["remaining"] == 0:
        raise HTTPException(
            status_code=409,
            detail="At least one active administrator must remain."
        )


@router.get("/users/{user_id}")
def get_user_details(
    user_id: int,
    admin_user: dict = Depends(get_current_admin)
):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                u.id, u.name, u.email, u.role, u.is_active, u.created_at,
                (SELECT COUNT(*) FROM route_selections r
                 WHERE r.user_id = u.id) AS route_selection_count,
                (SELECT COUNT(*) FROM quotations q
                 WHERE q.user_id = u.id) AS quotation_count,
                (SELECT COUNT(*) FROM shipments s
                 WHERE s.user_id = u.id) AS shipment_count
            FROM users u
            WHERE u.id = ?
            """,
            (user_id,)
        )
        user = cursor.fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="User not found.")
        return {
            "message": "User details retrieved successfully.",
            "user": dict(user)
        }
    finally:
        conn.close()


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    data: AdminUserUpdate,
    admin_user: dict = Depends(get_current_admin)
):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id, name, email, role, is_active, created_at
            FROM users
            WHERE id = ?
            """,
            (user_id,)
        )
        existing_user = cursor.fetchone()
        if not existing_user:
            raise HTTPException(status_code=404, detail="User not found.")

        if user_id == admin_user["id"] and data.role != existing_user["role"]:
            raise HTTPException(
                status_code=400,
                detail="You cannot change your own administrator role."
            )

        email = str(data.email).strip().lower()
        cursor.execute(
            """
            SELECT id
            FROM users
            WHERE lower(email) = lower(?) AND id != ?
            """,
            (email, user_id)
        )
        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="Email address is already in use."
            )

        if (
            existing_user["role"] == "admin"
            and existing_user["is_active"]
            and data.role != "admin"
        ):
            _ensure_another_active_admin(cursor, user_id)

        cursor.execute(
            """
            UPDATE users
            SET name = ?, email = ?, role = ?
            WHERE id = ?
            """,
            (data.name, email, data.role, user_id)
        )
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="User details changed before this update."
            )

        conn.commit()
        response = {
            "message": "User details updated successfully.",
            "user": {
                "id": user_id,
                "name": data.name,
                "email": email,
                "role": data.role,
                "is_active": existing_user["is_active"],
                "created_at": existing_user["created_at"]
            }
        }
        if (
            user_id == admin_user["id"]
            and email != existing_user["email"]
        ):
            response["access_token"] = create_admin_token(email)
            response["token_type"] = "bearer"
            response["admin"] = {
                "id": user_id,
                "name": data.name,
                "email": email,
                "role": data.role
            }
        return response
    except sqlite3.IntegrityError as err:
        raise HTTPException(
            status_code=409,
            detail="Email address is already in use."
        ) from err
    finally:
        if conn.in_transaction:
            conn.rollback()
        conn.close()


@router.patch("/users/{user_id}/status")
def update_user_status(
    user_id: int,
    data: AdminUserStatusUpdate,
    admin_user: dict = Depends(get_current_admin)
):
    if user_id == admin_user["id"] and not data.is_active:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate your own account."
        )

    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            "SELECT id, role, is_active FROM users WHERE id = ?",
            (user_id,)
        )
        target_user = cursor.fetchone()
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found.")

        if (
            target_user["role"] == "admin"
            and target_user["is_active"]
            and not data.is_active
        ):
            _ensure_another_active_admin(cursor, user_id)

        cursor.execute(
            "UPDATE users SET is_active = ? WHERE id = ?",
            (int(data.is_active), user_id)
        )
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="User status changed before this update."
            )
        conn.commit()
        return {
            "message": (
                "User account activated successfully."
                if data.is_active
                else "User account deactivated successfully."
            ),
            "user_id": user_id,
            "is_active": data.is_active
        }
    finally:
        if conn.in_transaction:
            conn.rollback()
        conn.close()


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin_user: dict = Depends(get_current_admin)
):
    if user_id == admin_user["id"]:
        raise HTTPException(
            status_code=400,
            detail="You cannot delete your own account."
        )

    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            "SELECT id, role, is_active FROM users WHERE id = ?",
            (user_id,)
        )
        target_user = cursor.fetchone()
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found.")

        if target_user["role"] == "admin" and target_user["is_active"]:
            _ensure_another_active_admin(cursor, user_id)

        cursor.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM route_selections WHERE user_id = ?) AS routes,
                (SELECT COUNT(*) FROM quotations WHERE user_id = ?) AS quotations,
                (SELECT COUNT(*) FROM shipments WHERE user_id = ?) AS shipments
            """,
            (user_id, user_id, user_id)
        )
        related_records = dict(cursor.fetchone())
        if any(related_records.values()):
            raise HTTPException(
                status_code=409,
                detail=(
                    "This user has related records and cannot be deleted. "
                    f"Route selections: {related_records['routes']}; "
                    f"quotations: {related_records['quotations']}; "
                    f"shipments: {related_records['shipments']}. "
                    "Deactivate the account instead."
                )
            )

        cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="User changed before deletion."
            )
        conn.commit()
        return {
            "message": "User deleted successfully.",
            "user_id": user_id
        }
    finally:
        if conn.in_transaction:
            conn.rollback()
        conn.close()


# --------------------------------------------------
# GET ALL QUOTATIONS
# --------------------------------------------------

def _pricing_configuration_values(data):
    component_name, unit = PRICING_COMPONENTS[data.component_key]
    return {
        "component_key": data.component_key,
        "component_name": component_name,
        "value": data.value,
        "unit": unit,
        "currency": "USD" if unit == "USD" else None,
        "route_id": data.route_id,
        "description": data.description,
        "applicable_conditions": data.applicable_conditions
    }


def _ensure_pricing_target_is_unique(cursor, values, exclude_id=None):
    cursor.execute(
        """
        SELECT id
        FROM pricing_configurations
        WHERE component_key = ?
          AND COALESCE(route_id, '') = COALESCE(?, '')
          AND (? IS NULL OR id != ?)
        """,
        (
            values["component_key"],
            values["route_id"],
            exclude_id,
            exclude_id
        )
    )
    if cursor.fetchone():
        raise HTTPException(
            status_code=409,
            detail=(
                "A pricing configuration already exists for this "
                "component and route."
            )
        )


def _route_pricing_values(data):
    return (
        ("fuel_surcharge", data.fuel_surcharge_usd),
        ("port_charge", data.port_charge_usd),
        ("demand_factor", data.demand_factor),
        ("risk_surcharge", data.risk_surcharge_usd),
        ("profit_margin", data.target_margin_percent)
    )


@router.get("/pricing")
def get_pricing_configurations(
    admin_user: dict = Depends(get_current_admin)
):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id, component_key, component_name, value, unit, currency,
                   route_id, description, applicable_conditions, updated_at
            FROM pricing_configurations
            WHERE is_active = 1
            ORDER BY component_name, route_id IS NOT NULL, route_id
            """
        )
        configurations = [dict(row) for row in cursor.fetchall()]
        return {
            "message": "Pricing configurations retrieved successfully.",
            "total": len(configurations),
            "pricing_configurations": configurations
        }
    finally:
        connection.close()


@router.get("/pricing/routes")
def get_route_pricing_configurations(
    admin_user: dict = Depends(get_current_admin)
):
    component_fields = {
        "fuel_surcharge": "fuel_surcharge_usd",
        "port_charge": "port_charge_usd",
        "demand_factor": "demand_factor",
        "risk_surcharge": "risk_surcharge_usd",
        "profit_margin": "target_margin_percent"
    }
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT route_id, component_key, value, updated_at
            FROM pricing_configurations
            WHERE route_id IS NOT NULL
              AND component_key IN (
                  'fuel_surcharge', 'port_charge', 'demand_factor',
                  'risk_surcharge', 'profit_margin'
              )
            ORDER BY route_id, component_key
            """
        )
        grouped = {}
        for row in cursor.fetchall():
            route_id = row["route_id"]
            configuration = grouped.setdefault(
                route_id,
                {
                    "route_id": route_id,
                    **{field: None for field in component_fields.values()},
                    "updated_at": row["updated_at"]
                }
            )
            configuration[component_fields[row["component_key"]]] = float(
                row["value"]
            )
            if row["updated_at"] and (
                not configuration["updated_at"]
                or row["updated_at"] > configuration["updated_at"]
            ):
                configuration["updated_at"] = row["updated_at"]

        cursor.execute("SELECT route_id, pricing_id FROM route_pricing_ids")
        pricing_ids = {
            row["route_id"]: row["pricing_id"]
            for row in cursor.fetchall()
        }
        for route_id, configuration in grouped.items():
            configuration["pricing_id"] = pricing_ids.get(route_id)

        return {
            "message": "Route pricing configurations retrieved successfully.",
            "route_pricing": [
                grouped[route_id] for route_id in sorted(grouped)
            ],
            "routes": route_agent.list_routes()
        }
    finally:
        connection.close()


@router.post("/pricing/routes", status_code=201)
def create_route_pricing_configuration(
    data: CreateRoutePricingConfigurationInput,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    route_id = data.route_id
    if not any(
        route["route_id"] == route_id for route in route_agent.list_routes()
    ):
        raise HTTPException(
            status_code=404,
            detail=(
                f"Route {route_id} does not exist. Create it in Route "
                "Management before adding pricing."
            )
        )

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT component_key
            FROM pricing_configurations
            WHERE route_id = ?
              AND component_key IN (
                  'fuel_surcharge', 'port_charge', 'demand_factor',
                  'risk_surcharge', 'profit_margin'
              )
            """,
            (route_id,)
        )
        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="Route pricing already exists. Edit the existing route."
            )

        cursor.execute(
            """
            SELECT pricing_id, route_id
            FROM route_pricing_ids
            WHERE pricing_id = ? OR route_id = ?
            """,
            (data.pricing_id, route_id)
        )
        existing_pricing_id = cursor.fetchone()
        if existing_pricing_id:
            if existing_pricing_id["pricing_id"] == data.pricing_id:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Pricing ID {data.pricing_id} already exists. "
                        "Enter a unique Pricing ID."
                    )
                )
            raise HTTPException(
                status_code=409,
                detail="A Pricing ID is already assigned to this route."
            )

        cursor.execute(
            """
            INSERT INTO route_pricing_ids (pricing_id, route_id)
            VALUES (?, ?)
            """,
            (data.pricing_id, route_id)
        )
        for component_key, value in _route_pricing_values(data):
            component_name, unit = PRICING_COMPONENTS[component_key]
            cursor.execute(
                """
                INSERT INTO pricing_configurations (
                    component_key, component_name, value, unit, currency,
                    route_id, description, applicable_conditions, updated_by
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    component_key,
                    component_name,
                    value,
                    unit,
                    "USD" if unit == "USD" else None,
                    route_id,
                    f"Route-specific {component_name.lower()} configuration.",
                    f"Applies to route {route_id}.",
                    admin_user["id"]
                )
            )
            configuration = {
                "id": cursor.lastrowid,
                "component_key": component_key,
                "component_name": component_name,
                "unit": unit,
                "route_id": route_id
            }
            _write_pricing_history(
                cursor,
                configuration,
                "created",
                None,
                value,
                admin_user
            )

        connection.commit()
        return {
            "message": "Route pricing configuration created successfully.",
            "route_id": route_id,
            "pricing_id": data.pricing_id
        }
    except HTTPException:
        connection.rollback()
        raise
    except sqlite3.IntegrityError as err:
        connection.rollback()
        raise HTTPException(
            status_code=409,
            detail=(
                "Pricing ID or route pricing already exists. Use a unique "
                "Pricing ID and route."
            )
        ) from err
    finally:
        connection.close()


@router.put("/pricing/routes/{route_id}")
def update_route_pricing_configuration(
    route_id: str,
    data: RoutePricingConfigurationInput,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    if data.route_id != route_id:
        raise HTTPException(
            status_code=400,
            detail="Route ID cannot be changed while editing pricing."
        )

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id
            FROM pricing_configurations
            WHERE route_id = ?
              AND component_key IN (
                  'fuel_surcharge', 'port_charge', 'demand_factor',
                  'risk_surcharge', 'profit_margin'
              )
            """,
            (route_id,)
        )
        if not cursor.fetchone():
            raise HTTPException(
                status_code=404,
                detail="Route pricing configuration not found."
            )

        for component_key, value in _route_pricing_values(data):
            component_name, unit = PRICING_COMPONENTS[component_key]
            cursor.execute(
                """
                SELECT id, value
                FROM pricing_configurations
                WHERE component_key = ? AND route_id = ?
                """,
                (component_key, route_id)
            )
            existing = cursor.fetchone()
            if existing:
                cursor.execute(
                    """
                    UPDATE pricing_configurations
                    SET value = ?, updated_by = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (value, admin_user["id"], existing["id"])
                )
                pricing_id = existing["id"]
                action = "updated"
                previous_value = existing["value"]
            else:
                cursor.execute(
                    """
                    INSERT INTO pricing_configurations (
                        component_key, component_name, value, unit, currency,
                        route_id, description, applicable_conditions,
                        updated_by
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        component_key,
                        component_name,
                        value,
                        unit,
                        "USD" if unit == "USD" else None,
                        route_id,
                        f"Route-specific {component_name.lower()} configuration.",
                        f"Applies to route {route_id}.",
                        admin_user["id"]
                    )
                )
                pricing_id = cursor.lastrowid
                action = "created"
                previous_value = None

            _write_pricing_history(
                cursor,
                {
                    "id": pricing_id,
                    "component_key": component_key,
                    "component_name": component_name,
                    "unit": unit,
                    "route_id": route_id
                },
                action,
                previous_value,
                value,
                admin_user
            )

        connection.commit()
        return {
            "message": "Route pricing configuration updated successfully.",
            "route_id": route_id
        }
    except HTTPException:
        connection.rollback()
        raise
    except sqlite3.IntegrityError as err:
        connection.rollback()
        raise HTTPException(
            status_code=409,
            detail="Route pricing could not be saved without duplicates."
        ) from err
    finally:
        connection.close()


@router.delete("/pricing/routes/{route_id}")
def delete_route_pricing_configuration(
    route_id: str,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    component_keys = (
        "fuel_surcharge",
        "port_charge",
        "demand_factor",
        "risk_surcharge",
        "profit_margin"
    )
    active_routes = {
        route["route_id"] for route in route_agent.list_routes()
    }
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        placeholders = ", ".join("?" for _ in component_keys)
        cursor.execute(
            f"""
            SELECT id, component_key, component_name, value, unit, route_id
            FROM pricing_configurations
            WHERE route_id = ? AND component_key IN ({placeholders})
            """,
            (route_id, *component_keys)
        )
        configurations = [dict(row) for row in cursor.fetchall()]
        if not configurations:
            raise HTTPException(
                status_code=404,
                detail="Route pricing configuration not found."
            )

        pricing_ids = {configuration["id"] for configuration in configurations}
        cursor.execute(
            """
            SELECT id, pricing_snapshot
            FROM quotations
            WHERE admin_status = 'Pending' AND customer_status = 'Pending'
            """
        )
        for quotation in cursor.fetchall():
            snapshot = json.loads(quotation["pricing_snapshot"] or "{}")
            if pricing_ids.intersection(snapshot.get("pricing_config_ids", [])):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "This route pricing is used by pending quotation "
                        f"#{quotation['id']} and cannot be deleted."
                    )
                )

        if route_id in active_routes:
            for component_key in component_keys:
                if not any(
                    item["component_key"] == component_key
                    for item in configurations
                ):
                    continue
                cursor.execute(
                    """
                    SELECT id
                    FROM pricing_configurations
                    WHERE component_key = ? AND route_id IS NULL
                    """,
                    (component_key,)
                )
                if not cursor.fetchone():
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            "Route pricing cannot be deleted because "
                            f"{component_key.replace('_', ' ')} has no "
                            "active fallback configuration."
                        )
                    )

        for configuration in configurations:
            _write_pricing_history(
                cursor,
                configuration,
                "deleted",
                configuration["value"],
                None,
                admin_user
            )
            cursor.execute(
                "DELETE FROM pricing_configurations WHERE id = ?",
                (configuration["id"],)
            )

        cursor.execute(
            "DELETE FROM route_pricing_ids WHERE route_id = ?",
            (route_id,)
        )
        connection.commit()
        return {
            "message": "Route pricing configuration deleted successfully.",
            "route_id": route_id
        }
    except HTTPException:
        connection.rollback()
        raise
    finally:
        connection.close()


@router.post("/pricing", status_code=201)
def create_pricing_configuration(
    data: PricingConfigurationInput,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    values = _pricing_configuration_values(data)
    if values["route_id"] and not any(
        route["route_id"] == values["route_id"]
        for route in route_agent.list_routes()
    ):
        raise HTTPException(
            status_code=404,
            detail="Route not found for this pricing configuration."
        )

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        _ensure_pricing_target_is_unique(cursor, values)
        cursor.execute(
            """
            INSERT INTO pricing_configurations (
                component_key, component_name, value, unit, currency,
                route_id, description, applicable_conditions, updated_by
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                values["component_key"],
                values["component_name"],
                values["value"],
                values["unit"],
                values["currency"],
                values["route_id"],
                values["description"],
                values["applicable_conditions"],
                admin_user["id"]
            )
        )
        configuration = {
            "id": cursor.lastrowid,
            **values
        }
        _write_pricing_history(
            cursor,
            configuration,
            "created",
            None,
            values["value"],
            admin_user
        )
        connection.commit()
        return {
            "message": "Pricing configuration created successfully.",
            "pricing_configuration": configuration
        }
    except sqlite3.IntegrityError as err:
        connection.rollback()
        raise HTTPException(
            status_code=409,
            detail="A pricing configuration already exists for this route."
        ) from err
    finally:
        connection.close()


@router.put("/pricing/{pricing_id}")
def update_pricing_configuration(
    pricing_id: int,
    data: PricingConfigurationInput,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    values = _pricing_configuration_values(data)
    if values["route_id"] and not any(
        route["route_id"] == values["route_id"]
        for route in route_agent.list_routes()
    ):
        raise HTTPException(
            status_code=404,
            detail="Route not found for this pricing configuration."
        )

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id, component_key, component_name, value, unit, currency,
                   route_id, description, applicable_conditions
            FROM pricing_configurations
            WHERE id = ? AND is_active = 1
            """,
            (pricing_id,)
        )
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(
                status_code=404,
                detail="Pricing configuration not found."
            )

        if (
            values["component_key"] != existing["component_key"]
            or values["route_id"] != existing["route_id"]
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    "The component and route scope cannot be changed when "
                    "editing a configuration. Create a new configuration instead."
                )
            )

        _ensure_pricing_target_is_unique(cursor, values, pricing_id)
        previous = dict(existing)
        cursor.execute(
            """
            UPDATE pricing_configurations
            SET component_key = ?, component_name = ?, value = ?, unit = ?,
                currency = ?, route_id = ?, description = ?,
                applicable_conditions = ?, updated_by = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (
                values["component_key"],
                values["component_name"],
                values["value"],
                values["unit"],
                values["currency"],
                values["route_id"],
                values["description"],
                values["applicable_conditions"],
                admin_user["id"],
                pricing_id
            )
        )
        configuration = {
            "id": pricing_id,
            **values
        }
        _write_pricing_history(
            cursor,
            configuration,
            "updated",
            previous["value"],
            values["value"],
            admin_user
        )
        connection.commit()
        return {
            "message": "Pricing configuration updated successfully.",
            "pricing_configuration": configuration
        }
    except sqlite3.IntegrityError as err:
        connection.rollback()
        raise HTTPException(
            status_code=409,
            detail="A pricing configuration already exists for this route."
        ) from err
    finally:
        connection.close()


@router.delete("/pricing/{pricing_id}")
def delete_pricing_configuration(
    pricing_id: int,
    admin_user: dict = Depends(get_current_admin)
):
    _snapshot_before_pricing_change()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT id, component_key, component_name, value, unit, route_id
            FROM pricing_configurations
            WHERE id = ? AND is_active = 1
            """,
            (pricing_id,)
        )
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(
                status_code=404,
                detail="Pricing configuration not found."
            )
        configuration = dict(existing)

        cursor.execute(
            """
            SELECT id, pricing_snapshot
            FROM quotations
            WHERE admin_status = 'Pending' AND customer_status = 'Pending'
            """
        )
        for quotation in cursor.fetchall():
            snapshot = json.loads(quotation["pricing_snapshot"] or "{}")
            if pricing_id in snapshot.get("pricing_config_ids", []):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "This pricing configuration is used by pending "
                        f"quotation #{quotation['id']} and cannot be deleted."
                    )
                )

        active_routes = {
            route["route_id"] for route in route_agent.list_routes()
        }
        if configuration["route_id"] is None:
            for route_id in active_routes:
                cursor.execute(
                    """
                    SELECT id
                    FROM pricing_configurations
                    WHERE component_key = ? AND route_id = ?
                      AND is_active = 1 AND id != ?
                    """,
                    (
                        configuration["component_key"],
                        route_id,
                        pricing_id
                    )
                )
                if not cursor.fetchone():
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            "This fallback configuration is still needed "
                            f"by route {route_id}."
                        )
                    )
        elif (
            configuration["route_id"] in active_routes
            and not any(
                row["id"] != pricing_id
                for row in cursor.execute(
                    """
                    SELECT id
                    FROM pricing_configurations
                    WHERE component_key = ? AND route_id IS NULL
                      AND is_active = 1
                    """,
                    (configuration["component_key"],)
                ).fetchall()
            )
        ):
            raise HTTPException(
                status_code=409,
                detail=(
                    "This route-specific configuration is still needed "
                    "and has no active fallback."
                )
            )

        _write_pricing_history(
            cursor,
            configuration,
            "deleted",
            configuration["value"],
            None,
            admin_user
        )
        cursor.execute(
            "DELETE FROM pricing_configurations WHERE id = ?",
            (pricing_id,)
        )
        connection.commit()
        return {
            "message": "Pricing configuration deleted successfully.",
            "pricing_id": pricing_id
        }
    finally:
        connection.close()


@router.get("/pricing/history")
def get_pricing_history(
    admin_user: dict = Depends(get_current_admin)
):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id, pricing_id, component_key, component_name, route_id,
                   action, previous_value, updated_value, unit, changed_at,
                   admin_id, admin_name
            FROM pricing_history
            ORDER BY id DESC
            """
        )
        history = [dict(row) for row in cursor.fetchall()]
        return {
            "message": "Pricing history retrieved successfully.",
            "total": len(history),
            "history": history
        }
    finally:
        connection.close()


@router.post("/pricing/generate")
def generate_admin_quotation(
    request: QuotationRequest,
    admin_user: dict = Depends(get_current_admin)
):
    return quotation_service.generate_quotation(
        origin=request.origin,
        destination=request.destination,
        cargo_type=request.cargo_type,
        containers=request.containers,
        service_level=request.service_level
    )


@router.get("/quotations")
def get_all_quotations(
    admin_user: dict = Depends(get_current_admin)
):

    quotation_service.snapshot_existing_quotations()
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
                q.cargo_type,
                q.service_level,
                q.containers,
                q.total_amount,
                CASE
                    WHEN q.customer_status = 'Rejected' THEN 'Declined'
                    ELSE q.status
                END AS status,
                q.admin_status,
                CASE
                    WHEN q.customer_status = 'Rejected' THEN 'Declined'
                    ELSE q.customer_status
                END AS customer_status,
                q.admin_instructions,
                q.admin_feedback_option,
                q.admin_custom_explanation,
                q.admin_reviewed_at,
                q.created_at,
                q.pricing_snapshot,
                u.name AS user_name,
                u.email AS user_email
            FROM quotations q
            LEFT JOIN users u
                ON q.user_id = u.id
            ORDER BY q.id DESC
            """
        )

        quotations = [
            dict(row) for row in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(
                    CASE
                        WHEN admin_status = 'Pending'
                         AND customer_status = 'Pending'
                        THEN 1 ELSE 0
                    END
                ), 0) AS pending,
                COALESCE(SUM(
                    CASE WHEN admin_status = 'Approved'
                    THEN 1 ELSE 0 END
                ), 0) AS approved,
                COALESCE(SUM(
                    CASE WHEN customer_status = 'Accepted'
                    THEN 1 ELSE 0 END
                ), 0) AS accepted,
                COALESCE(SUM(
                    CASE WHEN admin_status = 'Rejected'
                    THEN 1 ELSE 0 END
                ), 0) AS rejected,
                COALESCE(SUM(
                    CASE WHEN customer_status = 'Rejected'
                    THEN 1 ELSE 0 END
                ), 0) AS declined
            FROM quotations
            """
        )
        status_counts = dict(cursor.fetchone())

        for quotation in quotations:
            snapshot = quotation.pop("pricing_snapshot")
            quotation["pricing_details"] = (
                json.loads(snapshot)
                if snapshot
                else {
                    "status": "unavailable",
                    "message": (
                        "Pricing details for this existing quotation "
                        "could not be snapshotted."
                    )
                }
            )

        return {
            "message": "Quotations retrieved successfully",
            "total_quotations": len(quotations),
            "status_counts": status_counts,
            "quotations": quotations
        }

    finally:
        conn.close()


@router.get("/quotation-analytics")
def get_quotation_analytics(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=1, le=9999),
    admin_user: dict = Depends(get_current_admin)
):
    month_start = f"{year:04d}-{month:02d}-01"
    next_month = month % 12 + 1
    next_month_year = year + (month // 12)
    month_end = f"{next_month_year:04d}-{next_month:02d}-01"

    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN admin_status = 'Approved'
                    THEN 1 ELSE 0 END), 0) AS approved,
                COALESCE(SUM(CASE WHEN admin_status = 'Rejected'
                    THEN 1 ELSE 0 END), 0) AS rejected,
                COALESCE(SUM(CASE WHEN admin_status = 'Pending'
                    THEN 1 ELSE 0 END), 0) AS pending
            FROM quotations
            WHERE created_at >= ? AND created_at < ?
            """,
            (month_start, month_end)
        )
        status_counts = dict(cursor.fetchone())
        total = status_counts["total"]
        status_percentages = {
            status: round(status_counts[status] * 100 / total, 2)
            if total else 0
            for status in ("approved", "rejected", "pending")
        }

        cursor.execute(
            """
            SELECT substr(created_at, 1, 10) AS quotation_date,
                   COUNT(*) AS count
            FROM quotations
            WHERE created_at >= ? AND created_at < ?
            GROUP BY substr(created_at, 1, 10)
            """,
            (month_start, month_end)
        )
        daily_totals = {
            row["quotation_date"]: row["count"]
            for row in cursor.fetchall()
        }
        days_in_month = monthrange(year, month)[1]
        daily_counts = [
            {
                "date": f"{year:04d}-{month:02d}-{day:02d}",
                "count": daily_totals.get(
                    f"{year:04d}-{month:02d}-{day:02d}", 0
                )
            }
            for day in range(1, days_in_month + 1)
        ]

        cursor.execute(
            """
            SELECT cargo_type, COUNT(*) AS count
            FROM quotations
            WHERE created_at >= ? AND created_at < ?
            GROUP BY cargo_type
            """,
            (month_start, month_end)
        )
        cargo_counts = {cargo_type: 0 for cargo_type in VALID_CARGO_TYPES}
        invalid_cargo_count = 0
        for row in cursor.fetchall():
            cargo_type = row["cargo_type"]
            if cargo_type is None or not str(cargo_type).strip():
                cargo_counts["General Cargo"] += row["count"]
            elif cargo_type in cargo_counts:
                cargo_counts[cargo_type] += row["count"]
            else:
                invalid_cargo_count += row["count"]
        cargo_type_counts = sorted(
            [
                {"cargo_type": cargo_type, "count": count}
                for cargo_type, count in cargo_counts.items()
            ],
            key=lambda item: (-item["count"], item["cargo_type"].casefold())
        )

        cursor.execute(
            """
            SELECT
                q.id,
                COALESCE(u.name, '-') AS customer_name,
                q.origin,
                q.destination,
                q.cargo_type,
                q.service_level,
                q.containers,
                q.total_amount AS quotation_amount,
                q.admin_status AS status,
                q.created_at
            FROM quotations q
            LEFT JOIN users u ON u.id = q.user_id
            WHERE q.created_at >= ? AND q.created_at < ?
            ORDER BY q.created_at DESC, q.id DESC
            """,
            (month_start, month_end)
        )
        quotations = [dict(row) for row in cursor.fetchall()]

        return {
            "month": month,
            "year": year,
            "status_counts": status_counts,
            "status_percentages": status_percentages,
            "daily_counts": daily_counts,
            "cargo_type_counts": cargo_type_counts,
            "cargo_type_data_quality": {
                "invalid": invalid_cargo_count
            },
            "quotations": quotations
        }
    finally:
        conn.close()


@router.get("/quotation-reports/{report_type}/download")
def download_quotation_report(
    report_type: Literal["monthly", "status", "complete"],
    output_format: Literal["pdf", "csv", "xlsx"] = Query(..., alias="format"),
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=1, le=9999),
    admin_user: dict = Depends(get_current_admin)
):
    if report_type != "complete" and (month is None or year is None):
        raise HTTPException(
            status_code=422,
            detail="Month and year are required for this report."
        )

    conn = get_connection()
    try:
        cursor = conn.cursor()
        if report_type == "complete":
            cursor.execute(
                """
                SELECT
                    q.id,
                    COALESCE(u.name, '-') AS customer_name,
                    COALESCE(u.email, '-') AS customer_email,
                    q.origin,
                    q.destination,
                    q.cargo_type,
                    q.service_level,
                    q.route_id,
                    q.containers,
                    q.total_amount,
                    q.admin_status,
                    q.created_at
                FROM quotations q
                LEFT JOIN users u ON u.id = q.user_id
                ORDER BY q.created_at DESC, q.id DESC
                """
            )
            period = "All available records"
            filename_period = "all-time"
            title = "Complete Quotation Report"
        else:
            month_start = f"{year:04d}-{month:02d}-01"
            next_month = month % 12 + 1
            next_month_year = year + (month // 12)
            month_end = f"{next_month_year:04d}-{next_month:02d}-01"
            cursor.execute(
                """
                SELECT
                    q.id,
                    COALESCE(u.name, '-') AS customer_name,
                    COALESCE(u.email, '-') AS customer_email,
                    q.origin,
                    q.destination,
                    q.cargo_type,
                    q.service_level,
                    q.route_id,
                    q.containers,
                    q.total_amount,
                    q.admin_status,
                    q.created_at
                FROM quotations q
                LEFT JOIN users u ON u.id = q.user_id
                WHERE q.created_at >= ? AND q.created_at < ?
                ORDER BY q.created_at DESC, q.id DESC
                """,
                (month_start, month_end)
            )
            period = f"{month_name[month]} {year}"
            filename_period = f"{year}-{month:02d}"
            title = (
                "Monthly Quotation Report"
                if report_type == "monthly"
                else "Quotation Status Report"
            ) + f" - {period}"

        quotations = [dict(row) for row in cursor.fetchall()]
    finally:
        conn.close()

    content, extension = build_report_export(
        quotations,
        title,
        period,
        output_format
    )
    media_type = {
        "pdf": "application/pdf",
        "csv": "text/csv; charset=utf-8",
        "xlsx": XLSX_MIME_TYPE
    }[output_format]
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{report_type}-quotation-report-'
                f'{filename_period}.{extension}"'
            )
        }
    )



# APPROVE OR REJECT QUOTATION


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

    instructions = data.instructions
    custom_explanation = data.custom_explanation
    valid_options = (
        APPROVAL_INSTRUCTIONS
        if data.status == "Approved"
        else REJECTION_REASONS
    )
    if instructions and instructions not in valid_options:
        raise HTTPException(
            status_code=422,
            detail="Select a valid instruction or reason for this decision."
        )
    other_option = (
        OTHER_APPROVAL_INSTRUCTION
        if data.status == "Approved"
        else OTHER_REJECTION_REASON
    )
    if custom_explanation and instructions != other_option:
        raise HTTPException(
            status_code=422,
            detail="Custom explanation is only allowed when Other is selected."
        )
    if data.status == "Rejected":
        if not instructions:
            raise HTTPException(
                status_code=422,
                detail="Select a rejection reason before submitting."
            )
        if (
            instructions == OTHER_REJECTION_REASON
            and not custom_explanation
        ):
            raise HTTPException(
                status_code=422,
                detail="Enter a custom rejection reason before submitting."
            )

    quotation_service.snapshot_existing_quotations()
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            """
            SELECT
                admin_status,
                customer_status,
                route_id,
                origin,
                destination,
                cargo_type,
                containers,
                total_amount,
                pricing_snapshot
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

        if quotation["admin_status"] != "Pending":
            raise HTTPException(
                status_code=400,
                detail="Quotation has already been reviewed by an admin."
            )

        if quotation["customer_status"] != "Pending":
            raise HTTPException(
                status_code=400,
                detail="The customer has already decided on this quotation."
            )

        pricing_snapshot = quotation["pricing_snapshot"]
        if not pricing_snapshot:
            pricing_details = quotation_service.generate_quotation(
                origin=quotation["origin"],
                destination=quotation["destination"],
                cargo_type=quotation["cargo_type"] or "General Cargo",
                containers=quotation["containers"],
                route_id=quotation["route_id"]
            )
            if pricing_details.get("status") != "success":
                raise HTTPException(
                    status_code=422,
                    detail=pricing_details.get(
                        "message",
                        "Unable to snapshot the existing quotation."
                    )
                )
            pricing_snapshot = json.dumps(
                pricing_details,
                separators=(",", ":")
            )

        customer_feedback = (
            custom_explanation
            if instructions == other_option
            else instructions
        )
        cursor.execute(
            """
            UPDATE quotations
            SET admin_status = ?,
                status = ?,
                admin_instructions = ?,
                admin_feedback_option = ?,
                admin_custom_explanation = ?,
                admin_reviewed_at = CURRENT_TIMESTAMP,
                pricing_snapshot = ?
            WHERE id = ? AND admin_status = 'Pending'
            """,
            (
                data.status,
                data.status,
                customer_feedback or None,
                instructions,
                custom_explanation,
                pricing_snapshot,
                quotation_id
            )
        )
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="Quotation status changed before this update."
            )

        cursor.execute(
            "SELECT admin_reviewed_at FROM quotations WHERE id = ?",
            (quotation_id,)
        )
        reviewed_at = cursor.fetchone()["admin_reviewed_at"]

        conn.commit()
        return {
            "message": f"Quotation {data.status.lower()} successfully.",
            "quotation_id": quotation_id,
            "admin_status": data.status,
            "customer_status": quotation["customer_status"],
            "admin_instructions": customer_feedback,
            "admin_feedback_option": instructions,
            "admin_custom_explanation": custom_explanation,
            "admin_reviewed_at": reviewed_at,
            "total_amount": quotation["total_amount"]
        }
    finally:
        conn.close()


@router.get("/shipments")
def get_all_shipments(
    admin_user: dict = Depends(get_current_admin)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT s.*, u.name AS customer_name, u.email AS customer_email
            FROM shipments s
            JOIN users u ON u.id = s.user_id
            ORDER BY s.id DESC
            """
        )
        rows = cursor.fetchall()
        shipments = []

        for row in rows:
            cursor.execute(
                """
                SELECT status, created_at
                FROM shipment_events
                WHERE shipment_id = ?
                ORDER BY id
                """,
                (row["id"],)
            )
            shipments.append({
                "id": row["id"],
                "shipment_id": f"SHP{row['id']:06d}",
                "quotation_id": row["quotation_id"],
                "user_id": row["user_id"],
                "customer_name": row["customer_name"],
                "customer_email": row["customer_email"],
                "origin": row["origin"],
                "destination": row["destination"],
                "current_status": row["current_status"],
                "estimated_delivery_date": row["estimated_delivery_date"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
                "events": [
                    {
                        "status": event["status"],
                        "created_at": event["created_at"]
                    }
                    for event in cursor.fetchall()
                ]
            })

        return {
            "message": "Shipments retrieved successfully",
            "total_shipments": len(shipments),
            "shipments": shipments
        }
    finally:
        conn.close()


@router.patch("/shipments/{shipment_id}/status")
def update_shipment_status(
    shipment_id: int,
    data: ShipmentStatusUpdate,
    admin_user: dict = Depends(get_current_admin)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        cursor.execute(
            "SELECT current_status FROM shipments WHERE id = ?",
            (shipment_id,)
        )
        shipment = cursor.fetchone()

        if not shipment:
            raise HTTPException(
                status_code=404,
                detail="Shipment not found."
            )

        current_index = SHIPMENT_STAGES.index(shipment["current_status"])
        next_index = SHIPMENT_STAGES.index(data.status)
        if next_index <= current_index:
            raise HTTPException(
                status_code=400,
                detail="Shipment status must move forward."
            )

        cursor.execute(
            """
            UPDATE shipments
            SET current_status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND current_status = ?
            """,
            (data.status, shipment_id, shipment["current_status"])
        )
        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="Shipment status changed before this update."
            )
        cursor.execute(
            """
            INSERT INTO shipment_events (shipment_id, status)
            VALUES (?, ?)
            """,
            (shipment_id, data.status)
        )
        conn.commit()

        return {
            "message": "Shipment status updated successfully",
            "shipment_id": f"SHP{shipment_id:06d}",
            "current_status": data.status
        }
    finally:
        conn.close()

