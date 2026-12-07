import re


FALLBACK_ANSWER = (
    "Sorry, I couldn't understand your question. Please contact customer "
    "support for further assistance."
)

FAQ_ANSWERS = {
    "route_comparison": (
        "After searching a route, compare the options in the Route Comparison "
        "table by transit time, distance, transshipments, service level, and "
        "estimated freight. The recommended route is selected for your request; "
        "the table does not provide a separate control to choose another route."
    ),
    "shipment_tracking": (
        "Accept an admin-approved quotation to create a shipment. Open My "
        "Shipments to review its ID, current status, estimated delivery date, "
        "and timeline, then select Refresh Tracking for the latest update. "
        "The map is not live GPS or AIS tracking."
    ),
    "quotation_status": (
        "Open My Quotations to review each quotation's Admin Status and "
        "Customer Status, along with any admin feedback. New quotations are "
        "pending review; after approval, you can accept or decline them there."
    ),
    "pricing": (
        "The quotation shows base freight, fuel surcharge, port charge, and "
        "risk surcharge per container, plus the selling price per container. "
        "The total quotation is calculated for the requested container count."
    ),
    "account_access": (
        "On the Customer sign-in screen, choose Register now and enter your "
        "name, email, and password. To log in, use your email or registered "
        "full name and password."
    ),
    "customer_support": (
        "Open Customer support & help on the customer Dashboard to see the "
        "support contact details listed by the platform."
    ),
    "route_search": (
        "Open Search Routes, select an origin and destination port, choose the "
        "cargo type and service level, enter the number of containers, and "
        "select Find Best Route."
    ),
    "quotation_generation": (
        "Open Search Routes and complete the origin, destination, cargo type, "
        "service level, and container count. Select Find Best Route. A "
        "successful search generates and saves a quotation in My Quotations."
    )
}

KEYWORDS = {
    "route_comparison": {"compare", "comparison", "alternative", "alternatives"},
    "shipment_tracking": {"track", "tracking", "shipment", "shipments", "delivery"},
    "quotation_status": {"status", "pending", "approved", "rejected", "declined"},
    "pricing": {
        "price", "prices", "pricing", "cost", "costs", "freight",
        "surcharge", "charges", "calculate", "calculated", "calculation",
        "amount"
    },
    "account_access": {
        "register", "registration", "login", "log", "sign", "account",
        "password"
    },
    "customer_support": {"support", "contact", "email", "phone", "help"},
    "route_search": {"route", "routes", "port", "ports", "search", "find"},
    "quotation_generation": {"quotation", "quotations", "quote", "quotes", "generate", "create"}
}


def answer_faq(message: str) -> str:
    words = set(re.findall(r"[a-z0-9]+", message.casefold()))

    if words & {"generate", "create"} and words & {
        "quotation", "quotations", "quote", "quotes"
    }:
        return FAQ_ANSWERS["quotation_generation"]

    for topic, keywords in KEYWORDS.items():
        if words & keywords:
            return FAQ_ANSWERS[topic]

    return FALLBACK_ANSWER
