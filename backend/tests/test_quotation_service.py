import unittest

from app.agents.margin_agent import MarginAgent
from app.services.quotation_service import QuotationService


class CustomerQuotationTests(unittest.TestCase):
    def test_customer_response_has_itemized_rates_and_no_internal_pricing(self):
        service = QuotationService()
        service.route_agent = _RouteAgent()
        service.pricing_agent = _PricingAgent()
        service.margin_agent = MarginAgent()

        quotation = service.generate_customer_quotation(
            origin="Port A",
            destination="Port B",
            cargo_type="General Cargo",
            containers=4,
            service_level="Standard"
        )

        self.assertEqual(quotation["shipment"]["containers"], 4)
        self.assertEqual(
            quotation["pricing"],
            {
                "base_freight_usd": 120,
                "fuel_surcharge_usd": 15,
                "port_charge_usd": 8,
                "risk_surcharge_usd": 5
            }
        )
        self.assertEqual(
            quotation["quotation"]["selling_price_per_container_usd"],
            203.5
        )
        self.assertEqual(quotation["quotation"]["total_quotation_usd"], 814)

        response_text = str(quotation)
        for internal_field in (
            "operating_cost_usd",
            "demand_factor",
            "demand_adjusted_cost_usd",
            "target_margin_percent",
            "profit_per_container_usd",
            "actual_margin_percent",
            "total_profit_usd"
        ):
            self.assertNotIn(internal_field, response_text)


class _RouteAgent:
    def analyze_route(
        self,
        origin,
        destination,
        cargo_type,
        containers,
        service_level
    ):
        route = {
            "route_id": "R001",
            "service_level": service_level,
            "estimated_freight_usd": 120,
            "transit_time_days": 10,
            "distance_nm": 500,
            "transshipments": 0
        }
        return {
            "status": "success",
            "recommended_route": route["route_id"],
            "service_level": service_level,
            "transit_time_days": route["transit_time_days"],
            "distance_nm": route["distance_nm"],
            "route_options": [route]
        }


class _PricingAgent:
    def calculate_pricing(self, route_id):
        return {
            "status": "success",
            "route_id": route_id,
            "base_freight_usd": 120,
            "fuel_surcharge_usd": 15,
            "port_charge_usd": 8,
            "risk_surcharge_usd": 5,
            "operating_cost_usd": 148,
            "demand_factor": 1.1,
            "demand_adjusted_cost_usd": 162.8,
            "target_margin_percent": 20,
            "pricing_config_ids": [1, 2, 3, 4]
        }


if __name__ == "__main__":
    unittest.main()
