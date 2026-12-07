
import os
import tempfile
import threading

import pandas as pd


class RouteAgent:
    service_levels = ("Alternative", "Express", "Standard")
    required_columns = [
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

    def __init__(self, dataset_path=None):
        self._lock = threading.RLock()

        if dataset_path is None:
            current_file = os.path.abspath(__file__)

            project_root = os.path.dirname(
                os.path.dirname(
                    os.path.dirname(current_file)
                )
            )

            dataset_path = os.path.join(
                project_root,
                "app",
                "data",
                "routes.csv"
            )

        self.dataset_path = dataset_path
        self.reload_routes()

    def reload_routes(self):
        routes = pd.read_csv(
            self.dataset_path,
            dtype={"route_id": str}
        )

        missing = [
            col for col in self.required_columns
            if col not in routes.columns and not (
                col == "service_level" and "route_type" in routes.columns
            )
        ]

        if missing:
            raise ValueError(
                f"Missing CSV columns: {missing}"
            )

        if "service_level" not in routes.columns:
            routes = routes.rename(columns={"route_type": "service_level"})

        routes = routes[self.required_columns].copy()
        routes["cargo_type"] = (
            routes["cargo_type"].fillna("").astype(str).str.strip()
        )
        routes["service_level"] = routes["service_level"].astype(str).str.strip()
        invalid_service_levels = sorted(
            set(routes["service_level"]) - set(self.service_levels)
        )
        if invalid_service_levels:
            raise ValueError(
                "Invalid service levels in route CSV: "
                f"{invalid_service_levels}"
            )
        for column in ("origin", "destination"):
            routes[column] = routes[column].map(self.normalize_port_name)

        with self._lock:
            self.routes = routes

    @staticmethod
    def normalize_port_name(value):
        if pd.isna(value):
            return ""

        name = str(value).strip()
        aliases = {
            "vizag": "Visakhapatnam"
        }
        return aliases.get(name.casefold(), name.title())

    @staticmethod
    def _route_dict(route):
        return {
            "route_id": str(route["route_id"]),
            "origin": str(route["origin"]),
            "destination": str(route["destination"]),
            "cargo_type": str(route["cargo_type"]),
            "distance_nm": int(route["distance_nm"]),
            "transit_days": int(route["transit_days"]),
            "transshipments": int(route["transshipments"]),
            "service_level": str(route["service_level"]),
            "base_freight_usd": float(route["base_freight_usd"])
        }

    def list_routes(self):
        with self._lock:
            return [
                self._route_dict(route)
                for _, route in self.routes.iterrows()
            ]

    def create_route(self, route):
        with self._lock:
            route_id = route["route_id"].strip()
            existing_ids = (
                self.routes["route_id"]
                .astype(str)
                .str.strip()
                .str.casefold()
            )

            if existing_ids.eq(route_id.casefold()).any():
                raise ValueError("A route with this ID already exists.")

            new_row = {
                **route,
                "route_id": route_id,
                "origin": self.normalize_port_name(route["origin"]),
                "destination": self.normalize_port_name(
                    route["destination"]
                )
            }
            updated_routes = pd.concat(
                [
                    self.routes,
                    pd.DataFrame([new_row], columns=self.required_columns)
                ],
                ignore_index=True
            )
            self._save_routes(updated_routes)
            return self._route_dict(updated_routes.iloc[-1])

    def update_route(self, route_id, route):
        with self._lock:
            matches = (
                self.routes["route_id"]
                .astype(str)
                .str.strip()
                .str.casefold()
                .eq(route_id.strip().casefold())
            )

            if not matches.any():
                raise KeyError(route_id)

            updated_routes = self.routes.copy()
            index = updated_routes.index[matches][0]
            for column, value in route.items():
                if column in ("origin", "destination"):
                    value = self.normalize_port_name(value)
                updated_routes.at[index, column] = value

            self._save_routes(updated_routes)
            return self._route_dict(updated_routes.loc[index])

    def delete_route(self, route_id):
        with self._lock:
            matches = (
                self.routes["route_id"]
                .astype(str)
                .str.strip()
                .str.casefold()
                .eq(route_id.strip().casefold())
            )

            if not matches.any():
                raise KeyError(route_id)

            updated_routes = self.routes.loc[~matches].reset_index(drop=True)
            self._save_routes(updated_routes)

    def _save_routes(self, routes):
        temporary_path = None

        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                newline="",
                dir=os.path.dirname(self.dataset_path),
                delete=False
            ) as temporary_file:
                temporary_path = temporary_file.name
                routes[self.required_columns].to_csv(
                    temporary_file,
                    index=False
                )

            os.replace(temporary_path, self.dataset_path)
            self.routes = routes[self.required_columns].reset_index(drop=True)
        finally:
            if temporary_path and os.path.exists(temporary_path):
                os.remove(temporary_path)

    def analyze_route(
        self,
        origin,
        destination,
        cargo_type,
        containers,
        service_level=None
    ):
        origin = self.normalize_port_name(origin)
        destination = self.normalize_port_name(destination)

        matching_mask = (
            (
                self.routes["origin"].str.strip().str.lower()
                == origin.strip().lower()
            )
            &
            (
                self.routes["destination"].str.strip().str.lower()
                == destination.strip().lower()
            )
        )
        if service_level is not None:
            if service_level not in self.service_levels:
                return {
                    "status": "invalid_input",
                    "message": "Service level is not supported."
                }
            matching_mask &= self.routes["service_level"].eq(service_level)

        matching_routes = self.routes[matching_mask].copy()

        if matching_routes.empty:
            service_message = (
                f" with {service_level} service level"
                if service_level is not None
                else ""
            )
            return {
                "status": "not_found",
                "message": (
                    f"No route found from {origin} to {destination}"
                    f"{service_message}."
                )
            }

        matching_routes = matching_routes.sort_values(
            by="transit_days",
            kind="mergesort"
        )

        route_options = []

        for _, route in matching_routes.iterrows():

            route_options.append({
                "route_id": str(route["route_id"]),
                "origin": str(route["origin"]),
                "destination": str(route["destination"]),
                "transit_time_days": int(route["transit_days"]),
                "distance_nm": int(route["distance_nm"]),
                "transshipments": int(route["transshipments"]),
                "service_level": str(route["service_level"]),
                "estimated_freight_usd": round(
                    float(route["base_freight_usd"]), 2
                )
            })

        # Fastest route
        best_route = matching_routes.iloc[0]

        # Lowest estimated freight route
        lowest_cost_route = matching_routes.sort_values(
            by="base_freight_usd"
        ).iloc[0]

        # Provisional quotation:
        # base_freight_usd is treated as a shipment-level
        # estimate. It is NOT multiplied by containers.
        estimated_total = round(
            float(best_route["base_freight_usd"]), 2
        )

        return {
            "status": "success",
            "origin": origin,
            "destination": destination,
            "cargo_type": cargo_type,
            "service_level": str(best_route["service_level"]),
            "containers": containers,

            "recommended_route": str(
                best_route["route_id"]
            ),

            "transit_time_days": int(
                best_route["transit_days"]
            ),

            "distance_nm": int(
                best_route["distance_nm"]
            ),

            "transshipments": int(
                best_route["transshipments"]
            ),

            "base_freight_usd": estimated_total,

            "quotation": {
                "currency": "USD",
                "estimated_amount": estimated_total,
                "pricing_basis": "provisional_shipment_estimate",
                "container_count": containers,
                "disclaimer": (
                    "Estimated freight only. Pricing basis "
                    "is not yet verified. Final price requires "
                    "confirmation from the shipping provider."
                )
            },

            "lowest_cost_option": {
                "route_id": str(lowest_cost_route["route_id"]),
                "estimated_freight_usd": round(
                    float(lowest_cost_route["base_freight_usd"]), 2
                )
            },

            "route_options": route_options,

            "reason": (
                "Recommended based on the shortest "
                "transit time among matching routes."
            )
        }


route_agent = RouteAgent()
