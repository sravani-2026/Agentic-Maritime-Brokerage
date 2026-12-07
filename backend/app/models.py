
from typing import Literal

from pydantic import BaseModel, Field, field_validator


CargoType = Literal[
    "Dangerous Goods",
    "Dry Bulk Cargo",
    "Electronics",
    "General Cargo",
    "Pharmaceuticals",
    "Project Cargo",
    "Refrigerated Cargo",
    "Vehicles / Automotive"
]

ServiceLevel = Literal["Alternative", "Express", "Standard"]


class RouteRequest(BaseModel):
    origin: str
    destination: str
    cargo_type: CargoType
    service_level: ServiceLevel
    containers: int
    user_id: int


class QuotationRequest(BaseModel):
    origin: str
    destination: str
    cargo_type: CargoType
    service_level: ServiceLevel
    containers: int


class ChatbotMessageRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)

    @field_validator("message", mode="before")
    @classmethod
    def strip_message(cls, value):
        return value.strip() if isinstance(value, str) else value


SHIPMENT_STAGES = (
    "Quotation Approved",
    "Shipment Confirmed",
    "Booking Completed",
    "In Transit",
    "Reached Destination Port",
    "Out for Delivery",
    "Delivered"
)


class ShipmentStatusUpdate(BaseModel):
    status: Literal[
        "Quotation Approved",
        "Shipment Confirmed",
        "Booking Completed",
        "In Transit",
        "Reached Destination Port",
        "Out for Delivery",
        "Delivered"
    ]
