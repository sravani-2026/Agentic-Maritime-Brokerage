import os
import unittest

os.environ.setdefault("JWT_SECRET_KEY", "unit-test-secret")

from fastapi.testclient import TestClient

from app.auth import get_current_user
from app.services.faq_service import FALLBACK_ANSWER, answer_faq
from main import app


class FaqServiceTests(unittest.TestCase):
    def test_answers_supported_customer_topics(self):
        examples = (
            ("How do I search for a route?", "Search Routes"),
            ("How can I compare routes?", "Route Comparison"),
            ("How do I generate a quotation?", "My Quotations"),
            ("How are shipping prices calculated?", "selling price per container"),
            ("How can I check quotation status?", "Admin Status"),
            ("How do I track a shipment?", "My Shipments"),
            ("How do I register or log in?", "Register now"),
            ("How do I contact customer support?", "support contact details")
        )

        for question, expected_text in examples:
            with self.subTest(question=question):
                self.assertIn(expected_text, answer_faq(question))

    def test_unknown_question_returns_requested_fallback(self):
        self.assertEqual(answer_faq("What is the weather tomorrow?"), FALLBACK_ANSWER)
        self.assertEqual(
            FALLBACK_ANSWER,
            "Sorry, I couldn't understand your question. Please contact "
            "customer support for further assistance."
        )


class ChatbotEndpointTests(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides[get_current_user] = lambda: {
            "id": 1,
            "name": "Test Customer",
            "email": "customer@example.com",
            "role": "user",
            "is_active": 1
        }
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.pop(get_current_user, None)
        self.client.close()

    def test_post_returns_faq_answer_without_sensitive_fields(self):
        response = self.client.post(
            "/api/chatbot/message",
            json={"message": "How can I compare available routes?"}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.json()), {"response"})
        self.assertIn("Route Comparison", response.json()["response"])

    def test_message_is_trimmed_and_empty_content_is_rejected(self):
        response = self.client.post(
            "/api/chatbot/message",
            json={"message": "  How do I track shipments?  "}
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("My Shipments", response.json()["response"])

        empty_response = self.client.post(
            "/api/chatbot/message",
            json={"message": "   "}
        )
        self.assertEqual(empty_response.status_code, 422)

    def test_endpoint_requires_customer_authentication(self):
        app.dependency_overrides.pop(get_current_user, None)
        response = self.client.post(
            "/api/chatbot/message",
            json={"message": "How do I search for routes?"}
        )

        self.assertIn(response.status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
