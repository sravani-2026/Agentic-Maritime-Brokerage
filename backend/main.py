
import json
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from app.database import create_tables, get_connection
from app.auth import router as auth_router, get_current_user
from app.admin_api import router as admin_router
from app.models import (
    ChatbotMessageRequest,
    RouteRequest,
    QuotationRequest,
    SHIPMENT_STAGES
)
from app.agents.route_agent import route_agent
from app.services.faq_service import answer_faq
from app.services.report_export_service import build_quotation_pdf
from app.services.quotation_service import QuotationService


app = FastAPI(
    title="Agentic Maritime Brokerage Platform",
    description="AI-powered maritime freight quotation platform",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Initialize agents and services
quotation_service = QuotationService()


# Register routers
app.include_router(auth_router)
app.include_router(admin_router)


# Create database tables
@app.on_event("startup")
def startup():
    create_tables()
    snapshot_result = quotation_service.snapshot_existing_quotations()
    if snapshot_result["unavailable"]:
        print(
            "Pricing snapshots could not be created for existing quotations:",
            snapshot_result["unavailable"]
        )


@app.get("/")
def home():
    return {
        "message": "Agentic Maritime Brokerage API is running",
        "project": "Maritime Freight Quotation Platform",
        "milestone": "Route Intelligence and Authentication"
    }


@app.get("/api/ports")
def get_ports():
    ports = {
        port
        for route in route_agent.list_routes()
        for port in (route["origin"], route["destination"])
        if port
    }
    return {
        "message": "Available ports retrieved successfully.",
        "total_ports": len(ports),
        "ports": sorted(ports, key=str.casefold)
    }


@app.post("/api/chatbot/message")
def chatbot_message(
    request: ChatbotMessageRequest,
    _current_user: dict = Depends(get_current_user)
):
    return {"response": answer_faq(request.message)}


# Route analysis and quotation saving

@app.post("/api/routes/analyze")
def analyze_route(
    request: RouteRequest,
    current_user: dict = Depends(get_current_user)
):

    if request.user_id != current_user["id"]:
        raise HTTPException(
            status_code=403,
            detail="You can only create quotations for your own account."
        )

    result = route_agent.analyze_route(
        origin=request.origin,
        destination=request.destination,
        cargo_type=request.cargo_type,
        containers=request.containers,
        service_level=request.service_level
    )

    if result.get("status") != "success":
        return result

    route_id = result.get("recommended_route")
    transit_days = result.get("transit_time_days")

    if not route_id or transit_days is None:
        raise HTTPException(
            status_code=422,
            detail="Quotation details are missing."
        )

    pricing_details = quotation_service.generate_quotation(
        origin=request.origin,
        destination=request.destination,
        cargo_type=request.cargo_type,
        containers=request.containers,
        route_id=route_id,
        service_level=request.service_level
    )
    if pricing_details.get("status") != "success":
        raise HTTPException(
            status_code=422,
            detail=pricing_details.get(
                "message",
                "Unable to generate pricing for this route."
            )
        )

    amount = pricing_details["quotation"]["total_quotation_usd"]
    customer_quotation = quotation_service.customer_safe_quotation(
        pricing_details
    )

    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id FROM users WHERE id = ?",
            (current_user["id"],)
        )

        if not cursor.fetchone():
            raise HTTPException(
                status_code=404,
                detail="User not found."
            )

        cursor.execute("""
            INSERT INTO quotations (
                user_id, route_id, origin, destination,
                cargo_type, service_level, containers, total_amount, status,
                admin_status, customer_status, transit_days,
                pricing_snapshot
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending', 'Pending', ?, ?)
        """, (
            current_user["id"],
            route_id,
            request.origin,
            request.destination,
            request.cargo_type,
            request.service_level,
            request.containers,
            float(amount),
            int(transit_days),
            json.dumps(pricing_details, separators=(",", ":"))
        ))

        quotation_id = cursor.lastrowid
        conn.commit()

    finally:
        conn.close()

    result["saved_quotation"] = {
        "id": quotation_id,
        "route_id": route_id,
        "service_level": request.service_level,
        "amount": float(amount),
        "currency": "USD",
        "status": "Pending",
        "admin_status": "Pending",
        "customer_status": "Pending"
    }
    result["customer_quotation"] = customer_quotation

    return result


# Serialize shipment details

def _serialize_shipment(cursor, shipment):
    cursor.execute(
        """
        SELECT status, created_at
        FROM shipment_events
        WHERE shipment_id = ?
        ORDER BY id
        """,
        (shipment["id"],)
    )

    events = [
        {
            "status": row["status"],
            "created_at": row["created_at"]
        }
        for row in cursor.fetchall()
    ]

    return {
        "id": shipment["id"],
        "shipment_id": f"SHP{shipment['id']:06d}",
        "quotation_id": shipment["quotation_id"],
        "origin": shipment["origin"],
        "destination": shipment["destination"],
        "current_status": shipment["current_status"],
        "estimated_delivery_date": shipment["estimated_delivery_date"],
        "created_at": shipment["created_at"],
        "updated_at": shipment["updated_at"],
        "events": events
    }


# Accept customer quotation

@app.post("/api/quotations/{quotation_id}/accept")
def accept_customer_quotation(
    quotation_id: int,
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")

        cursor.execute(
            """
            SELECT id, user_id, route_id, origin, destination,
                   transit_days, admin_status, customer_status
            FROM quotations
            WHERE id = ? AND user_id = ?
            """,
            (quotation_id, current_user["id"])
        )

        quotation = cursor.fetchone()

        if not quotation:
            raise HTTPException(
                status_code=404,
                detail="Quotation not found."
            )

        cursor.execute(
            "SELECT * FROM shipments WHERE quotation_id = ?",
            (quotation_id,)
        )

        existing_shipment = cursor.fetchone()

        if existing_shipment:
            return {
                "message": "Quotation already accepted.",
                "admin_status": quotation["admin_status"],
                "customer_status": (
                    "Declined"
                    if quotation["customer_status"] == "Rejected"
                    else quotation["customer_status"]
                ),
                "shipment": _serialize_shipment(cursor, existing_shipment)
            }

        if quotation["admin_status"] != "Approved":
            raise HTTPException(
                status_code=409,
                detail="Admin approval is required before accepting this quotation."
            )

        if quotation["customer_status"] != "Pending":
            raise HTTPException(
                status_code=409,
                detail="This quotation already has a customer decision."
            )

        transit_days = quotation["transit_days"]

        if transit_days is None:
            matching_routes = route_agent.routes[
                route_agent.routes["route_id"]
                .astype(str)
                .str.casefold()
                .eq(str(quotation["route_id"]).casefold())
            ]

            if matching_routes.empty:
                raise HTTPException(
                    status_code=409,
                    detail="Transit estimate is unavailable for this quotation."
                )

            transit_days = int(matching_routes.iloc[0]["transit_days"])

        estimated_delivery_date = (
            datetime.now(timezone.utc).date()
            + timedelta(days=int(transit_days))
        ).isoformat()

        current_status = SHIPMENT_STAGES[1]

        cursor.execute(
            """
            INSERT INTO shipments (
                quotation_id, user_id, origin, destination,
                current_status, estimated_delivery_date
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                quotation_id,
                current_user["id"],
                quotation["origin"],
                quotation["destination"],
                current_status,
                estimated_delivery_date
            )
        )

        shipment_id = cursor.lastrowid

        cursor.execute(
            """
            UPDATE quotations
            SET customer_status = 'Accepted', status = 'Accepted'
            WHERE id = ? AND user_id = ?
              AND admin_status = 'Approved'
              AND customer_status = 'Pending'
            """,
            (quotation_id, current_user["id"])
        )

        if cursor.rowcount != 1:
            raise HTTPException(
                status_code=409,
                detail="Quotation is no longer available for acceptance."
            )

        cursor.executemany(
            """
            INSERT INTO shipment_events (shipment_id, status)
            VALUES (?, ?)
            """,
            [
                (shipment_id, SHIPMENT_STAGES[0]),
                (shipment_id, current_status)
            ]
        )

        conn.commit()

        cursor.execute(
            "SELECT * FROM shipments WHERE id = ?",
            (shipment_id,)
        )

        return {
            "message": "Quotation accepted and shipment tracking started.",
            "admin_status": "Approved",
            "customer_status": "Accepted",
            "shipment": _serialize_shipment(cursor, cursor.fetchone())
        }

    finally:
        conn.close()


# Reject customer quotation

@app.post("/api/quotations/{quotation_id}/reject")
def reject_customer_quotation(
    quotation_id: int,
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")

        cursor.execute(
            """
            SELECT admin_status, customer_status
            FROM quotations
            WHERE id = ? AND user_id = ?
            """,
            (quotation_id, current_user["id"])
        )

        quotation = cursor.fetchone()

        if not quotation:
            raise HTTPException(
                status_code=404,
                detail="Quotation not found."
            )

        if quotation["customer_status"] == "Rejected":
            return {
                "message": "Quotation was already declined.",
                "status": "Declined",
                "admin_status": quotation["admin_status"],
                "customer_status": "Declined"
            }

        if quotation["admin_status"] != "Approved":
            raise HTTPException(
                status_code=409,
                detail="Admin approval is required before deciding on this quotation."
            )

        if quotation["customer_status"] != "Pending":
            raise HTTPException(
                status_code=409,
                detail="This quotation already has a customer decision."
            )

        cursor.execute(
            """
            UPDATE quotations
            SET customer_status = 'Rejected', status = 'Declined'
            WHERE id = ? AND user_id = ?
              AND admin_status = 'Approved'
              AND customer_status = 'Pending'
            """,
            (quotation_id, current_user["id"])
        )

        conn.commit()

        return {
            "message": "Quotation declined.",
            "status": "Declined",
            "admin_status": "Approved",
            "customer_status": "Declined"
        }

    finally:
        conn.close()


# Get customer quotations

@app.get("/api/quotations")
def get_customer_quotations(
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT
                id,
                route_id,
                origin,
                destination,
                cargo_type,
                service_level,
                containers,
                total_amount,
                CASE
                    WHEN customer_status = 'Rejected' THEN 'Declined'
                    ELSE status
                END AS status,
                admin_status,
                CASE
                    WHEN customer_status = 'Rejected' THEN 'Declined'
                    ELSE customer_status
                END AS customer_status,
                admin_instructions,
                admin_feedback_option,
                admin_custom_explanation,
                admin_reviewed_at,
                created_at
            FROM quotations
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (current_user["id"],)
        )

        quotations = [dict(row) for row in cursor.fetchall()]

        return {
            "message": "Quotation history retrieved successfully",
            "total_quotations": len(quotations),
            "quotations": quotations
        }

    finally:
        conn.close()


@app.get("/api/quotations/{quotation_id}/pdf")
def download_customer_quotation_pdf(
    quotation_id: int,
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                q.id,
                q.route_id,
                q.origin,
                q.destination,
                q.cargo_type,
                q.service_level,
                q.containers,
                q.total_amount,
                q.admin_status,
                q.created_at,
                q.pricing_snapshot,
                u.name AS customer_name,
                u.email AS customer_email
            FROM quotations q
            LEFT JOIN users u ON u.id = q.user_id
            WHERE q.id = ? AND q.user_id = ?
            """,
            (quotation_id, current_user["id"])
        )
        quotation = cursor.fetchone()
        if not quotation:
            raise HTTPException(
                status_code=404,
                detail="Quotation not found."
            )
        quotation = dict(quotation)
    finally:
        conn.close()

    snapshot = {}
    if quotation["pricing_snapshot"]:
        try:
            snapshot = json.loads(quotation["pricing_snapshot"])
        except json.JSONDecodeError as err:
            raise HTTPException(
                status_code=500,
                detail="Saved quotation pricing details could not be read."
            ) from err
    pdf_content = build_quotation_pdf(quotation, snapshot)
    return Response(
        content=pdf_content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="quotation-{quotation_id}.pdf"'
            )
        }
    )


# Get customer shipments

@app.get("/api/shipments")
def get_customer_shipments(
    current_user: dict = Depends(get_current_user)
):
    conn = get_connection()

    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT *
            FROM shipments
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (current_user["id"],)
        )

        shipments = [
            _serialize_shipment(cursor, row)
            for row in cursor.fetchall()
        ]

        return {
            "message": "Shipments retrieved successfully",
            "total_shipments": len(shipments),
            "shipments": shipments
        }

    finally:
        conn.close()


# Generate quotation using QuotationService

@app.post("/api/quotations/generate")
def generate_quotation(request: QuotationRequest):
    result = quotation_service.generate_customer_quotation(
        origin=request.origin,
        destination=request.destination,
        cargo_type=request.cargo_type,
        containers=request.containers,
        service_level=request.service_level
    )

    return result


