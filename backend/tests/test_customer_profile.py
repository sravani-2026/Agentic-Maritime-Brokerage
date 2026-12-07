import os
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

os.environ.setdefault("JWT_SECRET_KEY", "unit-test-secret")

from fastapi.testclient import TestClient

from app.auth import get_current_user, hash_password, verify_password
from main import app


class CustomerProfileEndpointTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = os.path.join(self.temp_dir.name, "test.db")
        connection = sqlite3.connect(self.database_path)
        connection.execute(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT ''
            )
            """
        )
        self.original_password = "OriginalPassword123"
        connection.execute(
            """
            INSERT INTO users (id, name, email, password, role)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                1,
                "Test Customer",
                "customer@example.com",
                hash_password(self.original_password),
                "user"
            )
        )
        connection.execute(
            """
            INSERT INTO users (id, name, email, password, role)
            VALUES (?, ?, ?, ?, ?)
            """,
            (2, "Platform Admin", "admin@example.com", "admin-hash", "admin")
        )
        connection.commit()
        connection.close()

        app.dependency_overrides[get_current_user] = lambda: {
            "id": 1,
            "name": "Test Customer",
            "email": "customer@example.com",
            "role": "user",
            "is_active": 1
        }
        self.connection_patch = patch(
            "app.auth.get_connection",
            side_effect=self.open_connection
        )
        self.connection_patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)
        self.connection_patch.stop()
        self.client.close()
        self.temp_dir.cleanup()

    def open_connection(self):
        connection = sqlite3.connect(self.database_path)
        connection.row_factory = sqlite3.Row
        return connection

    def test_profile_returns_registered_email_without_privileged_fields(self):
        response = self.client.get("/auth/profile")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "id": 1,
                "name": "Test Customer",
                "email": "customer@example.com",
                "phone": ""
            }
        )

    def test_profile_update_persists_only_customers_own_editable_fields(self):
        response = self.client.patch(
            "/auth/profile",
            json={"name": "Updated Customer", "phone": "+1 555 123 4567"}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["name"], "Updated Customer")
        self.assertEqual(response.json()["phone"], "+1 555 123 4567")

        connection = self.open_connection()
        customer = connection.execute(
            "SELECT name, email, phone, role FROM users WHERE id = 1"
        ).fetchone()
        administrator = connection.execute(
            "SELECT name, email, role FROM users WHERE id = 2"
        ).fetchone()
        connection.close()

        self.assertEqual(
            dict(customer),
            {
                "name": "Updated Customer",
                "email": "customer@example.com",
                "phone": "+1 555 123 4567",
                "role": "user"
            }
        )
        self.assertEqual(administrator["role"], "admin")
        self.assertEqual(administrator["name"], "Platform Admin")

    def test_profile_rejects_invalid_values_and_privileged_fields(self):
        invalid_phone = self.client.patch(
            "/auth/profile",
            json={"name": "Test Customer", "phone": "not-a-phone"}
        )
        privileged_fields = self.client.patch(
            "/auth/profile",
            json={
                "name": "Test Customer",
                "phone": "+1 555 123 4567",
                "email": "attacker@example.com",
                "role": "admin"
            }
        )

        self.assertEqual(invalid_phone.status_code, 422)
        self.assertEqual(privileged_fields.status_code, 422)

        connection = self.open_connection()
        customer = connection.execute(
            "SELECT name, email, role FROM users WHERE id = 1"
        ).fetchone()
        connection.close()
        self.assertEqual(
            dict(customer),
            {
                "name": "Test Customer",
                "email": "customer@example.com",
                "role": "user"
            }
        )

    def test_password_change_requires_current_password_and_matching_confirmation(self):
        wrong_current = self.client.patch(
            "/auth/password",
            json={
                "current_password": "incorrect",
                "new_password": "UpdatedPassword123",
                "confirm_password": "UpdatedPassword123"
            }
        )
        mismatched_confirmation = self.client.patch(
            "/auth/password",
            json={
                "current_password": self.original_password,
                "new_password": "UpdatedPassword123",
                "confirm_password": "DifferentPassword123"
            }
        )
        successful_change = self.client.patch(
            "/auth/password",
            json={
                "current_password": self.original_password,
                "new_password": "UpdatedPassword123",
                "confirm_password": "UpdatedPassword123"
            }
        )

        self.assertEqual(wrong_current.status_code, 400)
        self.assertEqual(mismatched_confirmation.status_code, 422)
        self.assertEqual(successful_change.status_code, 200)

        connection = self.open_connection()
        stored_password = connection.execute(
            "SELECT password FROM users WHERE id = 1"
        ).fetchone()["password"]
        connection.close()
        self.assertTrue(verify_password("UpdatedPassword123", stored_password))
        self.assertFalse(verify_password(self.original_password, stored_password))


if __name__ == "__main__":
    unittest.main()
