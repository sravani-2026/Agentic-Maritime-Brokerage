
import json

from app.agents.route_agent import route_agent
from app.agents.pricing_agent import PricingAgent
from app.agents.margin_agent import MarginAgent
from app.database import get_connection


class QuotationService:

    def __init__(self):
        self.route_agent = route_agent
        self.pricing_agent = PricingAgent()
        self.margin_agent = MarginAgent()

    def generate_quotation(
        self,
        origin,
        destination,
        cargo_type,
        containers,
        route_id=None,
        service_level=None
    ):
        # Find the best route
        route_result = self.route_agent.analyze_route(
            origin=origin,
            destination=destination,
            cargo_type=cargo_type,
            containers=containers,
            service_level=service_level
        )

        if route_result["status"] != "success":
            return route_result

        if route_id is not None:
            selected_route = next(
                (
                    route for route in route_result["route_options"]
                    if route["route_id"] == str(route_id)
                ),
                None
            )

            if selected_route is None:
                return {
                    "status": "not_found",
                    "message": (
                        f"Saved route {route_id} is no longer available "
                        "for this quotation."
                    )
                }

            route_result = {
                **route_result,
                "recommended_route": selected_route["route_id"],
                "service_level": selected_route["service_level"],
                "base_freight_usd":
                    selected_route["estimated_freight_usd"],
                "transit_time_days":
                    selected_route["transit_time_days"],
                "distance_nm": selected_route["distance_nm"]
            }

        # Calculate shipment pricing
        pricing_result = self.pricing_agent.calculate_pricing(
            route_id=route_result["recommended_route"]
        )

        if pricing_result["status"] != "success":
            return pricing_result

        # Calculate target selling price
        margin_result = self.margin_agent.calculate_margin(
            cost_per_container=pricing_result[
                "demand_adjusted_cost_usd"
            ],
            target_margin_percent=pricing_result[
                "target_margin_percent"
            ]
        )

        if margin_result["status"] != "success":
            return margin_result

        # Calculate total quotation
        selling_price_per_container = (
            margin_result[
                "selling_price_per_container_usd"
            ]
        )

        total_quotation = (
            selling_price_per_container * containers
        )

        total_cost = (
            pricing_result[
                "demand_adjusted_cost_usd"
            ] * containers
        )

        total_profit = (
            margin_result["profit_per_container_usd"] * containers
        )

        return {
            "status": "success",
            "pricing_config_ids": pricing_result["pricing_config_ids"],

            "shipment": {
                "origin": origin,
                "destination": destination,
                "cargo_type": cargo_type,
                "service_level": route_result["service_level"],
                "containers": containers
            },

            "route": {
                "recommended_route":
                    route_result["recommended_route"],
                "service_level":
                    route_result["service_level"],
                "transit_time_days":
                    route_result["transit_time_days"],
                "distance_nm":
                    route_result["distance_nm"]
            },

            "pricing": {
                "base_freight_usd":
                    pricing_result["base_freight_usd"],
                "fuel_surcharge_usd":
                    pricing_result["fuel_surcharge_usd"],
                "port_charge_usd":
                    pricing_result["port_charge_usd"],
                "risk_surcharge_usd":
                    pricing_result["risk_surcharge_usd"],
                "operating_cost_usd":
                    pricing_result["operating_cost_usd"],
                "demand_factor":
                    pricing_result["demand_factor"],
                "demand_adjusted_cost_usd":
                    pricing_result["demand_adjusted_cost_usd"]
            },

            "margin": {
                "target_margin_percent":
                    margin_result["target_margin_percent"],
                "selling_price_per_container_usd":
                    selling_price_per_container,
                "profit_per_container_usd":
                    margin_result["profit_per_container_usd"],
                "actual_margin_percent":
                    margin_result["actual_margin_percent"]
            },

            "quotation": {
                "total_cost_usd":
                    round(total_cost, 2),
                "total_profit_usd":
                    round(total_profit, 2),
                "total_quotation_usd":
                    round(total_quotation, 2)
            },

            "alternatives": route_result["route_options"],

            "message":
                "Dynamic quotation generated successfully."
        }

    def generate_customer_quotation(
        self,
        origin,
        destination,
        cargo_type,
        containers,
        service_level
    ):
        result = self.generate_quotation(
            origin=origin,
            destination=destination,
            cargo_type=cargo_type,
            containers=containers,
            service_level=service_level
        )

        return self.customer_safe_quotation(result)

    @staticmethod
    def customer_safe_quotation(result):
        if result.get("status") != "success":
            return result

        selling_price = result["margin"][
            "selling_price_per_container_usd"
        ]

        return {
            "status": result["status"],
            "shipment": result["shipment"],
            "route": result["route"],
            "pricing": {
                "base_freight_usd":
                    result["pricing"]["base_freight_usd"],
                "fuel_surcharge_usd":
                    result["pricing"]["fuel_surcharge_usd"],
                "port_charge_usd":
                    result["pricing"]["port_charge_usd"],
                "risk_surcharge_usd":
                    result["pricing"]["risk_surcharge_usd"]
            },
            "quotation": {
                "selling_price_per_container_usd": selling_price,
                "total_quotation_usd":
                    result["quotation"]["total_quotation_usd"]
            },
            "alternatives": result["alternatives"],
            "message": result["message"]
        }

    def snapshot_existing_quotations(self):
        connection = get_connection()
        try:
            cursor = connection.cursor()
            cursor.execute(
                """
                SELECT id, route_id, origin, destination, cargo_type,
                       service_level, containers
                FROM quotations
                WHERE pricing_snapshot IS NULL
                ORDER BY id
                """
            )
            quotations = [dict(row) for row in cursor.fetchall()]
        finally:
            connection.close()

        snapshotted = 0
        unavailable = []

        for quotation in quotations:
            result = self.generate_quotation(
                origin=quotation["origin"],
                destination=quotation["destination"],
                cargo_type=quotation["cargo_type"] or "General Cargo",
                containers=quotation["containers"],
                route_id=quotation["route_id"]
            )
            if result.get("status") != "success":
                unavailable.append({
                    "quotation_id": quotation["id"],
                    "message": result.get(
                        "message",
                        "Unable to snapshot the existing quotation."
                    )
                })
                continue

            connection = get_connection()
            try:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    UPDATE quotations
                    SET pricing_snapshot = ?
                    WHERE id = ? AND pricing_snapshot IS NULL
                    """,
                    (
                        json.dumps(result, separators=(",", ":")),
                        quotation["id"]
                    )
                )
                connection.commit()
                snapshotted += cursor.rowcount
            finally:
                connection.close()

        return {
            "snapshotted": snapshotted,
            "unavailable": unavailable
        }

