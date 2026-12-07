import csv
import tempfile
import unittest
from pathlib import Path

from app.agents.route_agent import RouteAgent


class RouteAgentCargoTypeTests(unittest.TestCase):
    def test_cargo_type_survives_load_create_update_and_delete(self):
        with tempfile.TemporaryDirectory() as directory:
            dataset_path = Path(directory) / "routes.csv"
            columns = [
                "route_id",
                "origin",
                "destination",
                "cargo_type",
                "service_level",
                "distance_nm",
                "transit_days",
                "transshipments",
                "base_freight_usd"
            ]
            initial_routes = [
                {
                    "route_id": "R001",
                    "origin": "Mundra",
                    "destination": "Hong Kong",
                    "cargo_type": "Bulk Cargo",
                    "service_level": "Standard",
                    "distance_nm": "2572",
                    "transit_days": "10",
                    "transshipments": "0",
                    "base_freight_usd": "1170.54"
                },
                {
                    "route_id": "R002",
                    "origin": "Tokyo",
                    "destination": "Antwerp-Bruges",
                    "cargo_type": "Automotive",
                    "service_level": "Alternative",
                    "distance_nm": "5847",
                    "transit_days": "28",
                    "transshipments": "1",
                    "base_freight_usd": "2190.29"
                }
            ]
            with dataset_path.open("w", newline="", encoding="utf-8") as file:
                writer = csv.DictWriter(file, fieldnames=columns)
                writer.writeheader()
                writer.writerows(initial_routes)

            agent = RouteAgent(str(dataset_path))
            self.assertEqual(
                [route["cargo_type"] for route in agent.list_routes()],
                ["Bulk Cargo", "Automotive"]
            )

            created = agent.create_route({
                "route_id": "R003",
                "origin": "Tuticorin",
                "destination": "Ningbo-Zhoushan",
                "cargo_type": "General Cargo",
                "service_level": "Express",
                "distance_nm": 3000,
                "transit_days": 12,
                "transshipments": 0,
                "base_freight_usd": 1400.0
            })
            self.assertEqual(created["cargo_type"], "General Cargo")

            updated = agent.update_route("R001", {
                "origin": "Mundra",
                "destination": "Hong Kong",
                "cargo_type": "Electronics",
                "service_level": "Standard",
                "distance_nm": 2572,
                "transit_days": 10,
                "transshipments": 0,
                "base_freight_usd": 1170.54
            })
            self.assertEqual(updated["cargo_type"], "Electronics")

            agent.delete_route("R002")
            reloaded_routes = RouteAgent(str(dataset_path)).list_routes()
            self.assertEqual(
                [route["cargo_type"] for route in reloaded_routes],
                ["Electronics", "General Cargo"]
            )
            with dataset_path.open(newline="", encoding="utf-8") as file:
                self.assertEqual(next(csv.reader(file)), columns)


if __name__ == "__main__":
    unittest.main()
