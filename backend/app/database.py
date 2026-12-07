
import csv
import sqlite3
import os


# DATABASE CONFIGURATION


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "maritime.db")



# DATABASE CONNECTION


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn



# CREATE DATABASE TABLES


def create_tables():

    conn = get_connection()
    cursor = conn.cursor()

    # Users table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("PRAGMA table_info(users)")
    user_columns = {row["name"] for row in cursor.fetchall()}
    if "is_active" not in user_columns:
        cursor.execute("""
            ALTER TABLE users
            ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1
        """)
    if "created_at" not in user_columns:
        cursor.execute("""
            ALTER TABLE users
            ADD COLUMN created_at TIMESTAMP
        """)
    if "phone" not in user_columns:
        cursor.execute("""
            ALTER TABLE users
            ADD COLUMN phone TEXT NOT NULL DEFAULT ''
        """)

    # Route selections table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS route_selections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            route_id TEXT NOT NULL,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            cargo_type TEXT,
            containers INTEGER,
            selected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # Quotations table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS quotations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            route_id TEXT NOT NULL,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            containers INTEGER NOT NULL,
            total_amount REAL NOT NULL,
            status TEXT DEFAULT 'Pending',
            admin_status TEXT NOT NULL DEFAULT 'Pending'
                CHECK (admin_status IN ('Pending', 'Approved', 'Rejected')),
            customer_status TEXT NOT NULL DEFAULT 'Pending'
                CHECK (customer_status IN ('Pending', 'Accepted', 'Rejected')),
            admin_instructions TEXT,
            admin_feedback_option TEXT,
            admin_custom_explanation TEXT,
            admin_reviewed_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            transit_days INTEGER,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # Check existing quotation table columns
    cursor.execute("PRAGMA table_info(quotations)")
    columns = [row["name"] for row in cursor.fetchall()]

    # Add cargo_type to existing databases
    if "cargo_type" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN cargo_type TEXT
        """)

    if "service_level" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN service_level TEXT
        """)

    route_service_levels = {}
    routes_path = os.path.join(BASE_DIR, "data", "routes.csv")
    with open(routes_path, encoding="utf-8-sig", newline="") as routes_file:
        for route in csv.DictReader(routes_file):
            route_service_levels[route["route_id"]] = (
                route.get("service_level") or route.get("route_type")
            )

    cursor.execute("""
        SELECT id, route_id, cargo_type
        FROM quotations
        WHERE service_level IS NULL
    """)
    for quotation in cursor.fetchall():
        legacy_value = quotation["cargo_type"]
        service_level = (
            legacy_value
            if legacy_value in ("Alternative", "Express", "Standard")
            else route_service_levels.get(quotation["route_id"])
        )
        if service_level not in ("Alternative", "Express", "Standard"):
            service_level = None
        if service_level is not None:
            cursor.execute(
                """
                UPDATE quotations
                SET service_level = ?, cargo_type = ?
                WHERE id = ?
                """,
                (
                    service_level,
                    None if legacy_value in (
                        "Alternative",
                        "Express",
                        "Standard"
                    ) else legacy_value,
                    quotation["id"]
                )
            )

    if "transit_days" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN transit_days INTEGER
        """)

    cursor.execute("PRAGMA table_info(quotations)")
    columns = {row["name"] for row in cursor.fetchall()}

    if "admin_status" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN admin_status TEXT NOT NULL DEFAULT 'Pending'
                CHECK (admin_status IN ('Pending', 'Approved', 'Rejected'))
        """)
        cursor.execute("""
            UPDATE quotations
            SET admin_status = CASE
                WHEN status IN ('Approved', 'Accepted') THEN 'Approved'
                ELSE 'Pending'
            END
        """)

    cursor.execute("PRAGMA table_info(quotations)")
    columns = {row["name"] for row in cursor.fetchall()}

    if "customer_status" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN customer_status TEXT NOT NULL DEFAULT 'Pending'
                CHECK (customer_status IN ('Pending', 'Accepted', 'Rejected'))
        """)
        cursor.execute("""
            UPDATE quotations
            SET customer_status = CASE
                WHEN status = 'Accepted' THEN 'Accepted'
                WHEN status = 'Rejected' THEN 'Rejected'
                ELSE 'Pending'
            END
        """)

    cursor.execute("PRAGMA table_info(quotations)")
    columns = {row["name"] for row in cursor.fetchall()}

    if "admin_instructions" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN admin_instructions TEXT
        """)

    for column_name, column_type in (
        ("admin_feedback_option", "TEXT"),
        ("admin_custom_explanation", "TEXT"),
        ("admin_reviewed_at", "TIMESTAMP")
    ):
        if column_name not in columns:
            cursor.execute(
                f"ALTER TABLE quotations ADD COLUMN {column_name} {column_type}"
            )

    if "pricing_snapshot" not in columns:
        cursor.execute("""
            ALTER TABLE quotations
            ADD COLUMN pricing_snapshot TEXT
        """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pricing_configurations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            component_key TEXT NOT NULL,
            component_name TEXT NOT NULL,
            value REAL NOT NULL,
            unit TEXT NOT NULL,
            currency TEXT,
            route_id TEXT,
            description TEXT NOT NULL DEFAULT '',
            applicable_conditions TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 1,
            updated_by INTEGER,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_component_route
        ON pricing_configurations(component_key, COALESCE(route_id, ''))
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS route_pricing_ids (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pricing_id TEXT NOT NULL UNIQUE,
            route_id TEXT NOT NULL UNIQUE
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pricing_data_migrations (
            migration_key TEXT PRIMARY KEY,
            applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pricing_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pricing_id INTEGER,
            component_key TEXT NOT NULL,
            component_name TEXT NOT NULL,
            route_id TEXT,
            action TEXT NOT NULL,
            previous_value REAL,
            updated_value REAL,
            unit TEXT NOT NULL,
            changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            admin_id INTEGER NOT NULL,
            admin_name TEXT NOT NULL
        )
    """)

    pricing_migration_key = "pricing_csv_seed_v1"
    cursor.execute(
        "SELECT 1 FROM pricing_data_migrations WHERE migration_key = ?",
        (pricing_migration_key,)
    )
    if not cursor.fetchone():
        _seed_pricing_configurations(cursor)
        _seed_route_pricing_ids(cursor)
        cursor.execute(
            "INSERT INTO pricing_data_migrations (migration_key) VALUES (?)",
            (pricing_migration_key,)
        )

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS shipments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quotation_id INTEGER NOT NULL UNIQUE,
            user_id INTEGER NOT NULL,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            current_status TEXT NOT NULL,
            estimated_delivery_date TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (quotation_id) REFERENCES quotations(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS shipment_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            shipment_id INTEGER NOT NULL,
            status TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (shipment_id) REFERENCES shipments(id)
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_shipments_user_id
        ON shipments(user_id)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_shipment_events_shipment_id
        ON shipment_events(shipment_id)
    """)

    conn.commit()
    conn.close()


def _seed_pricing_configurations(cursor):
    data_dir = os.path.join(BASE_DIR, "data")
    with open(
        os.path.join(data_dir, "pricing.csv"),
        newline="",
        encoding="utf-8"
    ) as pricing_file:
        pricing_rows = list(csv.DictReader(pricing_file))

    with open(
        os.path.join(data_dir, "routes.csv"),
        newline="",
        encoding="utf-8"
    ) as routes_file:
        route_rows = {
            row["route_id"]: row
            for row in csv.DictReader(routes_file)
        }

    cursor.execute(
        "SELECT component_key, route_id FROM pricing_configurations"
    )
    existing_configurations = {
        (row["component_key"], row["route_id"])
        for row in cursor.fetchall()
    }

    components = (
        ("base_freight", "Base Freight", "USD"),
        ("fuel_surcharge", "Fuel Surcharge", "USD"),
        ("port_charge", "Port Charge", "USD"),
        ("risk_surcharge", "Risk Surcharge", "USD"),
        ("demand_factor", "Demand Factor", "factor"),
        ("profit_margin", "Profit Margin", "%")
    )
    seeded = {key: [] for key, _, _ in components}

    for pricing in pricing_rows:
        route_id = pricing.get("route_id")
        if not route_id or route_id not in route_rows:
            continue
        route = route_rows[route_id]

        values = {
            "fuel_surcharge": float(pricing["fuel_surcharge_usd"]),
            "port_charge": float(pricing["port_charge_usd"]),
            "risk_surcharge": float(pricing["risk_surcharge_usd"]),
            "demand_factor": float(pricing["demand_factor"]),
            "profit_margin": float(pricing["target_margin_percent"])
        }
        values["base_freight"] = float(route["base_freight_usd"])

        for component_key, component_name, unit in components:
            if component_key not in values:
                continue
            value = values[component_key]
            seeded[component_key].append(value)
            if (component_key, route_id) in existing_configurations:
                continue
            cursor.execute(
                """
                INSERT INTO pricing_configurations (
                    component_key, component_name, value, unit, currency,
                    route_id, description, applicable_conditions
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    component_key,
                    component_name,
                    value,
                    unit,
                    "USD" if unit == "USD" else None,
                    route_id,
                    f"Initial route-specific {component_name.lower()} configuration.",
                    f"Applies to route {route_id}."
                )
            )
            existing_configurations.add((component_key, route_id))

    for component_key, component_name, unit in components:
        values = seeded[component_key]
        if not values or (component_key, None) in existing_configurations:
            continue
        cursor.execute(
            """
            INSERT INTO pricing_configurations (
                component_key, component_name, value, unit, currency,
                description, applicable_conditions
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                component_key,
                component_name,
                sum(values) / len(values),
                unit,
                "USD" if unit == "USD" else None,
                f"Fallback {component_name.lower()} for routes without a route-specific value.",
                "Applies when no route-specific configuration exists."
            )
        )
        existing_configurations.add((component_key, None))


def _seed_route_pricing_ids(cursor):
    data_dir = os.path.join(BASE_DIR, "data")
    with open(
        os.path.join(data_dir, "pricing.csv"),
        newline="",
        encoding="utf-8-sig"
    ) as pricing_file:
        pricing_rows = list(csv.DictReader(pricing_file))

    cursor.execute(
        """
        SELECT DISTINCT route_id
        FROM pricing_configurations
        WHERE route_id IS NOT NULL
          AND component_key IN (
              'fuel_surcharge', 'port_charge', 'demand_factor',
              'risk_surcharge', 'profit_margin'
          )
        """
    )
    configured_routes = {row["route_id"] for row in cursor.fetchall()}

    cursor.execute("SELECT id, pricing_id, route_id FROM route_pricing_ids")
    existing_rows = cursor.fetchall()
    existing_routes = {row["route_id"] for row in existing_rows}
    existing_ids = {row["id"] for row in existing_rows}
    existing_pricing_ids = {row["pricing_id"] for row in existing_rows}

    for pricing in pricing_rows:
        route_id = pricing.get("route_id")
        pricing_id = pricing.get("pricing_id")
        if not route_id or route_id not in configured_routes:
            continue
        if route_id in existing_routes:
            continue
        if (
            not pricing_id
            or not pricing_id.startswith("P")
            or not pricing_id[1:].isdigit()
        ):
            raise ValueError(
                f"Invalid pricing ID for route {route_id} in pricing.csv."
            )

        pricing_number = int(pricing_id[1:])
        if (
            pricing_number <= 0
            or pricing_number in existing_ids
            or pricing_id in existing_pricing_ids
        ):
            continue

        cursor.execute(
            """
            INSERT INTO route_pricing_ids (id, pricing_id, route_id)
            VALUES (?, ?, ?)
            """,
            (pricing_number, pricing_id, route_id)
        )
        existing_routes.add(route_id)
        existing_ids.add(pricing_number)
        existing_pricing_ids.add(pricing_id)

    for route_id in sorted(configured_routes - existing_routes):
        allocate_route_pricing_id(cursor, route_id)


def allocate_route_pricing_id(cursor, route_id):
    cursor.execute(
        "SELECT pricing_id FROM route_pricing_ids WHERE route_id = ?",
        (route_id,)
    )
    existing = cursor.fetchone()
    if existing:
        return existing["pricing_id"]

    cursor.execute(
        "SELECT seq FROM sqlite_sequence WHERE name = 'route_pricing_ids'"
    )
    sequence = cursor.fetchone()
    next_id = sequence["seq"] + 1 if sequence else 1

    while True:
        pricing_id = f"P{next_id:03d}"
        cursor.execute(
            """
            SELECT 1
            FROM route_pricing_ids
            WHERE id = ? OR pricing_id = ?
            """,
            (next_id, pricing_id)
        )
        if not cursor.fetchone():
            break
        next_id += 1

    cursor.execute(
        """
        INSERT INTO route_pricing_ids (id, pricing_id, route_id)
        VALUES (?, ?, ?)
        """,
        (next_id, pricing_id, route_id)
    )
    return pricing_id



# TEST DATABASE CONNECTION


if __name__ == "__main__":
    create_tables()
    print("Database tables created successfully!")
    print("Database location:", DB_PATH)

