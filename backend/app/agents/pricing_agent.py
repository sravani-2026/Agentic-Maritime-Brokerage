from app.database import get_connection


class PricingAgent:
    component_keys = (
        "base_freight",
        "fuel_surcharge",
        "port_charge",
        "risk_surcharge",
        "demand_factor",
        "profit_margin"
    )

    def calculate_pricing(self, route_id):
        connection = get_connection()

        try:
            cursor = connection.cursor()
            configuration = {}

            for component_key in self.component_keys:
                cursor.execute(
                    """
                    SELECT id, value
                    FROM pricing_configurations
                    WHERE component_key = ?
                      AND is_active = 1
                      AND (route_id = ? OR route_id IS NULL)
                    ORDER BY CASE WHEN route_id = ? THEN 0 ELSE 1 END
                    LIMIT 1
                    """,
                    (component_key, str(route_id), str(route_id))
                )
                row = cursor.fetchone()
                if row is None:
                    return {
                        "status": "not_found",
                        "message": (
                            "No active pricing configuration found for "
                            f"{component_key.replace('_', ' ')} on route "
                            f"{route_id}."
                        )
                    }
                configuration[component_key] = {
                    "id": row["id"],
                    "value": float(row["value"])
                }
        finally:
            connection.close()

        configured_values = {
            key: value["value"]
            for key, value in configuration.items()
        }
        configured_ids = [
            configuration[key]["id"]
            for key in self.component_keys
        ]

        operating_cost = (
            configured_values["base_freight"]
            + configured_values["fuel_surcharge"]
            + configured_values["port_charge"]
            + configured_values["risk_surcharge"]
        )
        demand_adjusted_cost = (
            operating_cost * configured_values["demand_factor"]
        )

        return {
            "status": "success",
            "route_id": str(route_id),
            "base_freight_usd": configured_values["base_freight"],
            "fuel_surcharge_usd": configured_values["fuel_surcharge"],
            "port_charge_usd": configured_values["port_charge"],
            "risk_surcharge_usd": configured_values["risk_surcharge"],
            "demand_factor": configured_values["demand_factor"],
            "operating_cost_usd": round(operating_cost, 2),
            "demand_adjusted_cost_usd": round(
                demand_adjusted_cost,
                2
            ),
            "target_margin_percent": configured_values["profit_margin"],
            "pricing_config_ids": configured_ids
        }
