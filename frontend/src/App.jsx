
import { Fragment, useCallback, useEffect, useState } from "react";
import {
  FileText,
  MapPin,
  Route,
  Ship,
  UserRound
} from "lucide-react";
import "./App.css";
import ShipRouteMap from "./components/ShipRouteMap.jsx";
import QuotationAnalytics from "./components/QuotationAnalytics.jsx";
import ManualPage from "./components/ManualPage.jsx";
import CustomerSupportChat from "./components/CustomerSupportChat.jsx";
import { adminManual, userManual } from "./components/ManualContent.js";
import { formatPortName } from "./ports.js";

const API_URL = "http://127.0.0.1:8000";

const CARGO_TYPES = [
  "Dangerous Goods",
  "Dry Bulk Cargo",
  "Electronics",
  "General Cargo",
  "Pharmaceuticals",
  "Project Cargo",
  "Refrigerated Cargo",
  "Vehicles / Automotive"
];
const SERVICE_LEVELS = ["Alternative", "Express", "Standard"];

const ROUTE_PRICING_FIELDS = [
  { key: "fuel_surcharge_usd", label: "Fuel Surcharge", unit: "USD" },
  { key: "port_charge_usd", label: "Port Charge", unit: "USD" },
  { key: "demand_factor", label: "Demand Factor", unit: "factor" },
  { key: "risk_surcharge_usd", label: "Risk Surcharge", unit: "USD" },
  { key: "target_margin_percent", label: "Target Margin", unit: "%" }
];

const EMPTY_ROUTE_PRICING_FORM = {
  pricing_id: "",
  route_id: "",
  fuel_surcharge_usd: "",
  port_charge_usd: "",
  demand_factor: "",
  risk_surcharge_usd: "",
  target_margin_percent: ""
};

const APPROVAL_INSTRUCTIONS = [
  "Route and pricing verified.",
  "Shipment details verified.",
  "Pricing approved.",
  "Delivery requirements confirmed.",
  "Other – Add custom instruction."
];

const REJECTION_REASONS = [
  "Requested route is unavailable.",
  "Port congestion.",
  "Pricing requires revision.",
  "Incomplete shipment details.",
  "Delivery requirements cannot be met.",
  "Other – Add custom reason."
];

const OTHER_APPROVAL_INSTRUCTION = "Other – Add custom instruction.";
const OTHER_REJECTION_REASON = "Other – Add custom reason.";

const EMPTY_ADMIN_DECISION_DRAFT = {
  status: "",
  instructions: "",
  customExplanation: ""
};

const EMPTY_ROUTE_FORM = {
  route_id: "",
  origin: "",
  destination: "",
  cargo_type: "",
  distance_nm: "",
  transit_days: "",
  transshipments: "",
  service_level: "Standard",
  base_freight_usd: ""
};

const EMPTY_ADMIN_USER_FORM = {
  name: "",
  email: "",
  role: "user"
};

const SHIPMENT_STAGES = [
  "Quotation Approved",
  "Shipment Confirmed",
  "Booking Completed",
  "In Transit",
  "Reached Destination Port",
  "Out for Delivery",
  "Delivered"
];

const EMPTY_ADMIN_QUOTATION_STATS = {
  total: 0,
  pending: 0,
  approved: 0,
  accepted: 0,
  rejected: 0,
  declined: 0
};

function formatTrackingDate(value, includeTime = false) {
  if (!value) return "";
  const date = new Date(value.replace(" ", "T"));
  return includeTime
    ? date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
      })
    : date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
}

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatUsd(value) {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  return Number.isFinite(amount) ? usdFormatter.format(amount) : "—";
}

function formatPercentage(value) {
  if (value === null || value === undefined || value === "") return "—";
  const percentage = Number(value);
  return Number.isFinite(percentage) ? `${percentage.toFixed(2)}%` : "—";
}

function formatDecimal(value) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "—";
}

function formatPricingValue(value, unit) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const formatted = number.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (unit === "USD") return `USD ${formatted}`;
  if (unit === "%") return `${formatted}%`;
  if (unit === "factor") return formatted;
  return `${formatted}×`;
}

function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("maritime_user")
        || sessionStorage.getItem("maritime_user")
      );
    } catch {
      return null;
    }
  });

  const [adminToken, setAdminToken] = useState(
    () => localStorage.getItem("admin_token")
      || sessionStorage.getItem("admin_token")
      || ""
  );

  const [authTab, setAuthTab] = useState("user");
  const [authMode, setAuthMode] = useState("login");
  const [rememberMe, setRememberMe] = useState(() => Boolean(
    localStorage.getItem("maritime_user")
    || localStorage.getItem("admin_token")
  ));
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminNewEmail, setAdminNewEmail] = useState("");
  const [adminCurrentPassword, setAdminCurrentPassword] = useState("");
  const [adminNewPassword, setAdminNewPassword] = useState("");
  const [adminConfirmPassword, setAdminConfirmPassword] = useState("");
  const [visibleCredentialFields, setVisibleCredentialFields] = useState({
    current: false,
    new: false,
    confirm: false
  });
  const [credentialSaving, setCredentialSaving] = useState(false);
  const [savedProfile, setSavedProfile] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: ""
  });
  const [profileForm, setProfileForm] = useState({
    name: user?.name || "",
    phone: ""
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");
  const [profileNoticeError, setProfileNoticeError] = useState(false);
  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);
  const [customerPasswordForm, setCustomerPasswordForm] = useState({
    current: "",
    next: "",
    confirm: ""
  });
  const [customerPasswordSaving, setCustomerPasswordSaving] = useState(false);

  const [page, setPage] = useState("dashboard");

  const [ports, setPorts] = useState([]);
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [cargoType, setCargoType] = useState("General Cargo");
  const [serviceLevel, setServiceLevel] = useState("Standard");
  const [containers, setContainers] = useState(1);

  const [result, setResult] = useState(null);
  const [quotationResult, setQuotationResult] = useState(null);
  const [quotationError, setQuotationError] = useState("");
  const [quotationLoading, setQuotationLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  const [quotes, setQuotes] = useState([]);
  const [adminDecisionDrafts, setAdminDecisionDrafts] = useState({});
  const [adminQuotationStats, setAdminQuotationStats] = useState(
    EMPTY_ADMIN_QUOTATION_STATS
  );

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [userDetailsLoadingId, setUserDetailsLoadingId] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [adminUserForm, setAdminUserForm] = useState(EMPTY_ADMIN_USER_FORM);
  const [userSaving, setUserSaving] = useState(false);
  const [userActionId, setUserActionId] = useState(null);
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [processingId, setProcessingId] = useState(null);
  const [quotationDownloadId, setQuotationDownloadId] = useState(null);
  const [customerShipments, setCustomerShipments] = useState([]);
  const [selectedShipmentQuotationId, setSelectedShipmentQuotationId] = useState(null);
  const [adminShipments, setAdminShipments] = useState([]);
  const [shipmentsLoading, setShipmentsLoading] = useState(false);
  const [shipmentProcessingId, setShipmentProcessingId] = useState(null);
  const [shipmentStatusDrafts, setShipmentStatusDrafts] = useState({});
  const [routesData, setRoutesData] = useState([]);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routeSaving, setRouteSaving] = useState(false);
  const [routeDeletingId, setRouteDeletingId] = useState(null);
  const [routeFormOpen, setRouteFormOpen] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState(null);
  const [routeForm, setRouteForm] = useState(EMPTY_ROUTE_FORM);
  const [routeSearch, setRouteSearch] = useState("");
  const [routeServiceLevelFilter, setRouteServiceLevelFilter] = useState("All");
  const [pricingConfigurations, setPricingConfigurations] = useState([]);
  const [pricingHistory, setPricingHistory] = useState([]);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingDeletingRouteId, setPricingDeletingRouteId] = useState(null);
  const [pricingFormOpen, setPricingFormOpen] = useState(false);
  const [editingPricingRouteId, setEditingPricingRouteId] = useState(null);
  const [pricingForm, setPricingForm] = useState(EMPTY_ROUTE_PRICING_FORM);
  const [pricingSearch, setPricingSearch] = useState("");
  const [pricingRouteFilter, setPricingRouteFilter] = useState("All");
  const [pricingRoutes, setPricingRoutes] = useState([]);

  const isAdmin = user?.role === "admin";
  const customerAccessToken = user?.access_token;
  const displayName = isAdmin ? "Admin" : user?.name || "User";

  const notify = useCallback((text, isError = false) => {
    setMessage(text);
    setError(isError);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadPorts() {
      try {
        const response = await fetch(`${API_URL}/api/ports`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Unable to load available ports.");
        }
        if (!Array.isArray(data.ports) || data.ports.length === 0) {
          throw new Error("No ports are available in the route dataset.");
        }

        if (!active) return;

        const availablePorts = data.ports;
        const initialOrigin = availablePorts.includes("Mumbai")
          ? "Mumbai"
          : availablePorts[0];
        const initialDestination = availablePorts.includes("Colombo")
          && initialOrigin !== "Colombo"
          ? "Colombo"
          : availablePorts.find(port => port !== initialOrigin) || "";
        setPorts(availablePorts);
        setOrigin(initialOrigin);
        setDestination(initialDestination);
      } catch (err) {
        if (active) {
          notify(err.message || "Unable to load available ports.", true);
        }
      }
    }

    loadPorts();
    return () => {
      active = false;
    };
  }, [notify]);

  // LOGIN AND REGISTRATION
  async function handleAuth(e) {
    e.preventDefault();
    notify("");

    try {
      const isAdminLogin = authTab === "admin";

      if (isAdminLogin && authMode === "register") {
        throw new Error("Admin registration is not available here.");
      }

      const endpoint = isAdminLogin
        ? "/admin/login"
        : authMode === "register"
          ? "/auth/register"
          : "/auth/login";

      const body = authMode === "register"
        ? { name, email, password }
        : { email, password };

      const response = await fetch(API_URL + endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Login failed");
      }

      if (authMode === "register") {
        notify("Registration successful. Please login.");
        setAuthMode("login");
        setAuthTab("user");
        setPassword("");
        return;
      }

      let loggedUser;
      let adminAccessToken = "";

      if (isAdminLogin) {
        if (!data.access_token || !data.admin) {
          throw new Error("Invalid admin login response.");
        }

        loggedUser = {
          user_id: data.admin.id,
          name: data.admin.name,
          email: data.admin.email,
          role: "admin"
        };

        adminAccessToken = data.access_token;
        setAdminToken(data.access_token);

      } else {
        if (data.role === "admin") {
          throw new Error("Please use Admin Login.");
        }

        if (!data.access_token) {
          throw new Error("Invalid login response. Please try again.");
        }

        loggedUser = {
          user_id: data.user_id,
          name: data.name,
          email: data.email,
          role: data.role,
          access_token: data.access_token
        };

        setAdminToken("");
      }

      const activeStorage = rememberMe ? localStorage : sessionStorage;
      const inactiveStorage = rememberMe ? sessionStorage : localStorage;
      for (const storage of [activeStorage, inactiveStorage]) {
        storage.removeItem("maritime_user");
        storage.removeItem("admin_token");
      }
      activeStorage.setItem("maritime_user", JSON.stringify(loggedUser));
      if (adminAccessToken) {
        activeStorage.setItem("admin_token", adminAccessToken);
      }

      setUser(loggedUser);
      setPage("dashboard");
      setPassword("");
      notify("");

    } catch (err) {
      notify(err.message, true);
    }
  }

  // LOGOUT
  function handleLogout() {
    sessionStorage.removeItem("maritime_user");
    sessionStorage.removeItem("admin_token");
    localStorage.removeItem("maritime_user");
    localStorage.removeItem("admin_token");

    setUser(null);
    setAdminToken("");
    setPage("dashboard");
    setResult(null);
    setQuotationResult(null);
    setQuotationError("");
    setQuotationLoading(false);
    setPassword("");
    setUsers([]);
    setUsersLoading(true);
    setUserSearch("");
    setSelectedUser(null);
    setEditingUser(null);
    setAdminUserForm(EMPTY_ADMIN_USER_FORM);
    setQuotes([]);
    setAdminDecisionDrafts({});
    setAdminQuotationStats(EMPTY_ADMIN_QUOTATION_STATS);
    setCustomerShipments([]);
    setSelectedShipmentQuotationId(null);
    setAdminShipments([]);
    setShipmentStatusDrafts({});
    notify("");
  }

  // LOAD QUOTATIONS FROM DATABASE FOR ADMIN
  async function loadAdminQuotations() {
    if (!adminToken) return false;

    setQuotesLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/admin/quotations`,
        {
          headers: {
            Authorization: `Bearer ${adminToken}`
          }
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load quotations");
      }
      if (!data.status_counts) {
        throw new Error("Quotation status counts were not returned.");
      }

      const databaseQuotes = (data.quotations || []).map(q => ({
        id: q.id,
        date: q.created_at
          ? new Date(q.created_at.replace(" ", "T")).toLocaleDateString("en-IN")
          : "-",
        origin: q.origin,
        destination: q.destination,
        cargoType: q.cargo_type || "-",
        serviceLevel: q.service_level || "-",
        containers: q.containers,
        amount: q.total_amount ?? "Unknown",
        currency: "USD",
        adminStatus: q.admin_status || "Pending",
        customerStatus: q.customer_status || "Pending",
        adminInstructions: q.admin_instructions || "",
        adminFeedbackOption: q.admin_feedback_option || "",
        adminCustomExplanation: q.admin_custom_explanation || "",
        adminReviewedAt: q.admin_reviewed_at || "",
        userName: q.user_name || "-",
        pricingDetails: q.pricing_details
      }));

      setQuotes(databaseQuotes);
      setAdminDecisionDrafts(Object.fromEntries(
        databaseQuotes.map(quote => [
          quote.id,
          { ...EMPTY_ADMIN_DECISION_DRAFT }
        ])
      ));
      setAdminQuotationStats(data.status_counts);
      return true;

    } catch (err) {
      notify(err.message, true);
      return false;
    } finally {
      setQuotesLoading(false);
    }
  }

  const loadCustomerQuotations = useCallback(async (silent = false) => {
    if (!customerAccessToken) {
      notify("Please sign in again to sync your quotation history.", true);
      return false;
    }

    if (!silent) {
      setQuotesLoading(true);
    }

    try {
      const response = await fetch(`${API_URL}/api/quotations`, {
        headers: {
          Authorization: `Bearer ${customerAccessToken}`
        }
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load quotation history");
      }

      const customerQuotes = (data.quotations || []).map(q => ({
        id: q.id,
        date: q.created_at
          ? new Date(q.created_at.replace(" ", "T")).toLocaleDateString("en-IN")
          : "-",
        origin: q.origin,
        destination: q.destination,
        cargoType: q.cargo_type || "-",
        serviceLevel: q.service_level || "-",
        containers: q.containers,
        amount: q.total_amount ?? "Unknown",
        currency: "USD",
        adminStatus: q.admin_status || "Pending",
        customerStatus: q.customer_status || "Pending",
        adminInstructions: q.admin_instructions || "",
        adminFeedbackOption: q.admin_feedback_option || "",
        adminCustomExplanation: q.admin_custom_explanation || "",
        adminReviewedAt: q.admin_reviewed_at || ""
      }));

      setQuotes(customerQuotes);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    } finally {
      if (!silent) {
        setQuotesLoading(false);
      }
    }
  }, [customerAccessToken, notify]);

  async function downloadCustomerQuotationPdf(quotationId) {
    if (!customerAccessToken) {
      notify("Please sign in again to download this quotation.", true);
      return;
    }

    setQuotationDownloadId(quotationId);
    try {
      const response = await fetch(
        `${API_URL}/api/quotations/${quotationId}/pdf`,
        {
          headers: {
            Authorization: `Bearer ${customerAccessToken}`
          }
        }
      );
      if (!response.ok) {
        let detail = "Unable to download quotation PDF.";
        try {
          const data = await response.json();
          detail = data.detail || detail;
        } catch {
          // Keep the user-facing fallback when the error response is not JSON.
        }
        throw new Error(detail);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `quotation-${quotationId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      notify(
        downloadError.message || "Unable to download quotation PDF.",
        true
      );
    } finally {
      setQuotationDownloadId(null);
    }
  }

  const loadCustomerShipments = useCallback(async (silent = false) => {
    if (!customerAccessToken) {
      notify("Please sign in again to view shipment tracking.", true);
      return false;
    }

    if (!silent) {
      notify("");
      setShipmentsLoading(true);
    }

    try {
      const response = await fetch(`${API_URL}/api/shipments`, {
        headers: {
          Authorization: `Bearer ${customerAccessToken}`
        }
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load shipment tracking");
      }

      setCustomerShipments(data.shipments || []);
      return true;
    } catch (err) {
      notify(err.message, true);
      return false;
    } finally {
      if (!silent) {
        setShipmentsLoading(false);
      }
    }
  }, [customerAccessToken, notify]);

  function selectAdminDecision(quotationId, status) {
    setAdminDecisionDrafts(previous => {
      const current = previous[quotationId] || EMPTY_ADMIN_DECISION_DRAFT;
      if (current.status === status) {
        return previous;
      }

      return {
        ...previous,
        [quotationId]: {
          ...EMPTY_ADMIN_DECISION_DRAFT,
          status
        }
      };
    });
  }

  function updateAdminDecisionDraft(quotationId, changes) {
    setAdminDecisionDrafts(previous => ({
      ...previous,
      [quotationId]: {
        ...EMPTY_ADMIN_DECISION_DRAFT,
        ...previous[quotationId],
        ...changes
      }
    }));
  }

  async function updateQuotationStatus(
    quotationId,
    status,
    instructions,
    customExplanation
  ) {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    const trimmedInstructions = (instructions || "").trim();
    const trimmedCustomExplanation = (customExplanation || "").trim();
    if (status === "Rejected" && !trimmedInstructions) {
      notify("Select a rejection reason before submitting.", true);
      return;
    }
    if (
      status === "Rejected"
      && trimmedInstructions === OTHER_REJECTION_REASON
      && !trimmedCustomExplanation
    ) {
      notify("Enter a custom rejection reason before submitting.", true);
      return;
    }

    const action = status.toLowerCase();
    if (!window.confirm(`Are you sure you want to ${action} quotation #${quotationId}?`)) {
      return;
    }

    setProcessingId(quotationId);
    notify("");

    try {
      const response = await fetch(
        `${API_URL}/admin/quotations/${quotationId}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({
            status,
            instructions: trimmedInstructions || null,
            custom_explanation: trimmedCustomExplanation || null
          })
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Quotation decision failed");
      }

      if (!await loadAdminQuotations()) {
        return;
      }
      notify(data.message || `Quotation ${action} successfully.`);
    } catch (err) {
      notify(err.message, true);
    } finally {
      setProcessingId(null);
    }
  }

  useEffect(() => {
    if (isAdmin || page !== "shipments" || !customerAccessToken) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      loadCustomerShipments(true);
    }, 20000);

    return () => window.clearInterval(intervalId);
  }, [customerAccessToken, isAdmin, loadCustomerShipments, page]);

  useEffect(() => {
    if (isAdmin || page !== "quotations" || !customerAccessToken) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      loadCustomerQuotations(true);
    }, 20000);

    return () => window.clearInterval(intervalId);
  }, [customerAccessToken, isAdmin, loadCustomerQuotations, page]);

  useEffect(() => {
    if (isAdmin || page !== "profile" || !customerAccessToken) {
      return undefined;
    }

    let active = true;
    async function loadCustomerProfile() {
      setProfileLoading(true);
      setProfileNotice("");
      try {
        const response = await fetch(`${API_URL}/auth/profile`, {
          headers: {
            Authorization: `Bearer ${customerAccessToken}`
          }
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Unable to load your profile.");
        }

        if (active) {
          const details = {
            name: data.name,
            email: data.email,
            phone: data.phone || ""
          };
          setSavedProfile(details);
          setProfileForm({ name: details.name, phone: details.phone });
          setProfileEditing(false);
        }
      } catch (loadError) {
        if (active) {
          setProfileNotice(
            loadError.message || "Unable to load your profile."
          );
          setProfileNoticeError(true);
        }
      } finally {
        if (active) {
          setProfileLoading(false);
        }
      }
    }

    loadCustomerProfile();
    return () => {
      active = false;
    };
  }, [customerAccessToken, isAdmin, page]);

  async function loadAdminShipments() {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    notify("");
    setShipmentsLoading(true);

    try {
      const response = await fetch(`${API_URL}/admin/shipments`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load shipments");
      }

      setAdminShipments(data.shipments || []);
      setShipmentStatusDrafts({});
    } catch (err) {
      notify(err.message, true);
    } finally {
      setShipmentsLoading(false);
    }
  }

  async function handleQuotationDecision(quotation, decision) {
    if (!user?.access_token) {
      notify("Please sign in again to update this quotation.", true);
      return;
    }

    const action = decision === "accept" ? "accept" : "decline";
    const endpointAction = decision === "accept" ? "accept" : "reject";
    const completedAction = decision === "accept" ? "accepted" : "declined";
    if (!window.confirm(`Are you sure you want to ${action} quotation #${quotation.id}?`)) {
      return;
    }

    setProcessingId(quotation.id);
    notify("");

    try {
      const response = await fetch(
        `${API_URL}/api/quotations/${quotation.id}/${endpointAction}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${user.access_token}`
          }
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || `Unable to ${action} quotation`);
      }

      if (!await loadCustomerQuotations()) {
        return;
      }
      if (decision === "accept" && !await loadCustomerShipments()) {
        return;
      }
      notify(data.message || `Quotation ${completedAction} successfully`);
    } catch (err) {
      notify(err.message, true);
    } finally {
      setProcessingId(null);
    }
  }

  async function handleUpdateShipmentStatus(shipment) {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    const status = shipmentStatusDrafts[shipment.id] || shipment.current_status;
    if (status === shipment.current_status) {
      notify("Select a later shipment stage before updating.", true);
      return;
    }

    setShipmentProcessingId(shipment.id);
    notify("");

    try {
      const response = await fetch(
        `${API_URL}/admin/shipments/${shipment.id}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({ status })
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to update shipment status");
      }

      await loadAdminShipments();
      notify(data.message || "Shipment status updated successfully");
    } catch (err) {
      notify(err.message, true);
    } finally {
      setShipmentProcessingId(null);
    }
  }

  // LOAD ADMIN QUOTATIONS
  useEffect(() => {
    if (
      isAdmin &&
      adminToken &&
      (page === "dashboard" || page === "quotations")
    ) {
      loadAdminQuotations();
    }
  }, [isAdmin, adminToken, page]);

  // LOAD USERS
  async function loadUsers(token = adminToken) {
    if (!token) {
      notify("Admin session expired. Please login again.", true);
      setUsersLoading(false);
      return false;
    }

    try {
      const response = await fetch(
        `${API_URL}/admin/users`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load users");
      }
      if (!Array.isArray(data.users)) {
        throw new Error("User records were not returned.");
      }

      setUsers(data.users);
      return true;

    } catch (err) {
      notify(err.message || "Unable to load users.", true);
      return false;
    } finally {
      setUsersLoading(false);
    }
  }

  function openAdminUsers() {
    setPage("users");
    notify("");
    setUsersLoading(true);
    loadUsers();
  }

  async function viewUserDetails(userId) {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setUserDetailsLoadingId(userId);
    notify("");
    try {
      const response = await fetch(`${API_URL}/admin/users/${userId}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to load user details.");
      }
      if (!data.user) {
        throw new Error("User details were not returned.");
      }
      setSelectedUser(data.user);
    } catch (err) {
      notify(err.message || "Unable to load user details.", true);
    } finally {
      setUserDetailsLoadingId(null);
    }
  }

  function startEditingUser(userToEdit) {
    setSelectedUser(null);
    setEditingUser(userToEdit);
    setAdminUserForm({
      name: userToEdit.name || "",
      email: userToEdit.email || "",
      role: userToEdit.role || "user"
    });
    notify("");
  }

  async function handleSaveUser(event) {
    event.preventDefault();
    const nameValue = adminUserForm.name.trim();
    const emailValue = adminUserForm.email.trim();
    if (!nameValue || !emailValue) {
      notify("Enter a full name and email address.", true);
      return;
    }
    if (!adminToken || !editingUser) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setUserSaving(true);
    notify("");
    try {
      const response = await fetch(
        `${API_URL}/admin/users/${editingUser.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({
            name: nameValue,
            email: emailValue,
            role: adminUserForm.role
          })
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to update user.");
      }

      let refreshToken = adminToken;
      if (data.access_token && data.admin) {
        const updatedAdmin = {
          ...user,
          name: data.admin.name,
          email: data.admin.email
        };
        setUser(updatedAdmin);
        setAdminToken(data.access_token);
        const adminStorage = localStorage.getItem("admin_token")
          ? localStorage
          : sessionStorage;
        adminStorage.setItem("admin_token", data.access_token);
        adminStorage.setItem("maritime_user", JSON.stringify(updatedAdmin));
        refreshToken = data.access_token;
      }

      setEditingUser(null);
      setAdminUserForm(EMPTY_ADMIN_USER_FORM);
      setUsersLoading(true);
      const refreshed = await loadUsers(refreshToken);
      notify(
        refreshed
          ? data.message || "User details updated successfully."
          : "User details updated, but the list could not be refreshed.",
        !refreshed
      );
    } catch (err) {
      notify(err.message || "Unable to update user.", true);
    } finally {
      setUserSaving(false);
    }
  }

  async function changeUserStatus(targetUser) {
    const isActive = !targetUser.is_active;
    const action = isActive ? "activate" : "deactivate";
    if (!window.confirm(`Are you sure you want to ${action} ${targetUser.name}'s account?`)) {
      return;
    }
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setUserActionId(targetUser.id);
    notify("");
    try {
      const response = await fetch(
        `${API_URL}/admin/users/${targetUser.id}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({ is_active: isActive })
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || `Unable to ${action} user.`);
      }

      setUsersLoading(true);
      const refreshed = await loadUsers();
      notify(
        refreshed
          ? data.message || `User account ${action}d successfully.`
          : `User account ${action}d, but the list could not be refreshed.`,
        !refreshed
      );
    } catch (err) {
      notify(err.message || `Unable to ${action} user.`, true);
    } finally {
      setUserActionId(null);
    }
  }

  async function deleteUser(targetUser) {
    if (!window.confirm(`Delete ${targetUser.name}'s account? This cannot be undone.`)) {
      return;
    }
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setUserActionId(targetUser.id);
    notify("");
    try {
      const response = await fetch(
        `${API_URL}/admin/users/${targetUser.id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${adminToken}`
          }
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete user.");
      }

      setUsersLoading(true);
      const refreshed = await loadUsers();
      notify(
        refreshed
          ? data.message || "User deleted successfully."
          : "User deleted, but the list could not be refreshed.",
        !refreshed
      );
    } catch (err) {
      notify(err.message || "Unable to delete user.", true);
    } finally {
      setUserActionId(null);
    }
  }

  async function handleUpdateCredentials(e) {
    e.preventDefault();
    notify("");

    if (
      Boolean(adminNewPassword) !== Boolean(adminConfirmPassword)
      || adminNewPassword !== adminConfirmPassword
    ) {
      notify("Enter and confirm the same new password.", true);
      return;
    }

    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setCredentialSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/admin/account/credentials`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`
          },
          body: JSON.stringify({
            current_password: adminCurrentPassword,
            email: adminNewEmail.trim() || undefined,
            new_password: adminNewPassword || undefined
          })
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to update admin credentials");
      }
      if (!data.access_token || !data.admin) {
        throw new Error("Invalid credentials update response.");
      }

      const updatedUser = {
        ...user,
        name: data.admin.name,
        email: data.admin.email
      };
      setUser(updatedUser);
      setAdminNewEmail("");
      setAdminToken(data.access_token);

      const adminStorage = localStorage.getItem("admin_token")
        ? localStorage
        : sessionStorage;
      adminStorage.setItem("admin_token", data.access_token);
      adminStorage.setItem("maritime_user", JSON.stringify(updatedUser));

      setAdminCurrentPassword("");
      setAdminNewPassword("");
      setAdminConfirmPassword("");
      notify(data.message || "Admin credentials updated successfully.");
    } catch (err) {
      notify(err.message || "Unable to update admin credentials.", true);
    } finally {
      setCredentialSaving(false);
    }
  }

  async function loadAdminRoutes() {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setRoutesLoading(true);

    try {
      const response = await fetch(`${API_URL}/admin/routes`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load routes");
      }

      setRoutesData(data.routes || []);
    } catch (err) {
      notify(err.message, true);
    } finally {
      setRoutesLoading(false);
    }
  }

  async function loadAdminPricing() {
    if (!isAdmin || !adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    setPricingLoading(true);
    try {
      const headers = { Authorization: `Bearer ${adminToken}` };
      const [configurationResponse, historyResponse] = await Promise.all([
        fetch(`${API_URL}/admin/pricing/routes`, { headers }),
        fetch(`${API_URL}/admin/pricing/history`, { headers })
      ]);
      const [configurationData, historyData] = await Promise.all([
        configurationResponse.json(),
        historyResponse.json()
      ]);

      if (!configurationResponse.ok) {
        throw new Error(
          configurationData.detail || "Unable to load pricing configurations."
        );
      }
      if (!historyResponse.ok) {
        throw new Error(historyData.detail || "Unable to load pricing history.");
      }

      setPricingConfigurations(
        configurationData.route_pricing || []
      );
      setPricingRoutes(configurationData.routes || []);
      setPricingHistory(historyData.history || []);
    } catch (err) {
      notify(err.message || "Unable to load pricing management.", true);
    } finally {
      setPricingLoading(false);
    }
  }

  function startNewPricing() {
    setEditingPricingRouteId(null);
    setPricingForm(EMPTY_ROUTE_PRICING_FORM);
    setPricingFormOpen(true);
    notify("");
  }

  function getPricingFormForConfiguration(routeId, configuration) {
    return Object.fromEntries([
      ["pricing_id", configuration.pricing_id || ""],
      ["route_id", routeId],
      ...ROUTE_PRICING_FIELDS.map(({ key }) => [
        key,
        configuration[key] === null || configuration[key] === undefined
          ? ""
          : String(configuration[key])
      ])
    ]);
  }

  function startEditingPricing(configuration) {
    setEditingPricingRouteId(configuration.route_id);
    setPricingForm(getPricingFormForConfiguration(
      configuration.route_id,
      configuration
    ));
    setPricingFormOpen(true);
    notify("");
  }

  async function handleSavePricing(event) {
    event.preventDefault();
    notify("");

    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    const routeId = pricingForm.route_id.trim();
    if (!routeId) {
      notify("Enter a Route ID for this pricing configuration.", true);
      return;
    }

    const editing = editingPricingRouteId !== null;
    const pricingId = pricingForm.pricing_id.trim();
    if (!/^P\d{3,}$/.test(pricingId) || Number(pricingId.slice(1)) <= 0) {
      notify("Enter a Pricing ID in the format P701.", true);
      return;
    }

    if (!editing && pricingConfigurations.some(
      configuration => configuration.pricing_id === pricingId
    )) {
      notify(
        `Pricing ID ${pricingId} already exists. Enter a unique Pricing ID.`,
        true
      );
      return;
    }

    if (!editing && pricingConfigurations.some(
      configuration => configuration.route_id === routeId
    )) {
      notify(
        `Pricing already exists for ${routeId}. Use its Edit action instead.`,
        true
      );
      return;
    }

    const fieldValues = Object.fromEntries(
      ROUTE_PRICING_FIELDS.map(({ key }) => [key, Number(pricingForm[key])])
    );
    if (ROUTE_PRICING_FIELDS.some(({ key }) =>
      !Number.isFinite(fieldValues[key]) || fieldValues[key] <= 0
    )) {
      notify("Enter a value greater than zero for every pricing field.", true);
      return;
    }
    if (fieldValues.target_margin_percent >= 100) {
      notify("Target margin must be below 100%.", true);
      return;
    }

    const endpoint = editing
      ? `${API_URL}/admin/pricing/routes/${encodeURIComponent(editingPricingRouteId)}`
      : `${API_URL}/admin/pricing/routes`;
    const body = {
      ...(!editing ? { pricing_id: pricingId } : {}),
      route_id: routeId,
      ...fieldValues
    };

    setPricingSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: editing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Unable to save pricing configuration."
        );
      }

      setPricingFormOpen(false);
      setEditingPricingRouteId(null);
      setPricingForm(EMPTY_ROUTE_PRICING_FORM);
      const savedMessage = data.message || "Pricing configuration saved successfully.";
      notify(!editing && data.pricing_id
        ? `${savedMessage} Pricing ID: ${data.pricing_id}.`
        : savedMessage
      );
      await loadAdminPricing();
    } catch (err) {
      notify(err.message || "Unable to save pricing configuration.", true);
    } finally {
      setPricingSaving(false);
    }
  }

  async function handleDeletePricing(configuration) {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    if (!window.confirm(
      `Delete all route pricing values for ${configuration.route_id}?`
    )) {
      return;
    }

    setPricingDeletingRouteId(configuration.route_id);
    notify("");
    try {
      const response = await fetch(
        `${API_URL}/admin/pricing/routes/${encodeURIComponent(configuration.route_id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete pricing configuration.");
      }

      notify(data.message || "Pricing configuration deleted successfully.");
      setPricingRouteFilter("All");
      await loadAdminPricing();
    } catch (err) {
      notify(err.message || "Unable to delete pricing configuration.", true);
    } finally {
      setPricingDeletingRouteId(null);
    }
  }

  function startNewRoute() {
    setEditingRouteId(null);
    setRouteForm(EMPTY_ROUTE_FORM);
    setRouteFormOpen(true);
    notify("");
  }

  function startEditingRoute(route) {
    setEditingRouteId(route.route_id);
    setRouteForm({
      route_id: route.route_id,
      origin: route.origin,
      destination: route.destination,
      cargo_type: route.cargo_type || "",
      distance_nm: String(route.distance_nm),
      transit_days: String(route.transit_days),
      transshipments: String(route.transshipments),
      service_level: route.service_level,
      base_freight_usd: String(route.base_freight_usd)
    });
    setRouteFormOpen(true);
    notify("");
  }

  async function handleSaveRoute(e) {
    e.preventDefault();
    notify("");

    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    const isEditing = editingRouteId !== null;
    const requiredFields = [
      ...(!isEditing ? [["route_id", "Route ID"]] : []),
      ["origin", "Origin"],
      ["destination", "Destination"],
      ["cargo_type", "Cargo type"],
      ["distance_nm", "Distance (NM)"],
      ["transit_days", "Transit days"],
      ["transshipments", "Transshipments"],
      ["base_freight_usd", "Estimated freight (USD)"]
    ];
    const missingField = requiredFields.find(([field]) => (
      !String(routeForm[field] ?? "").trim()
    ));

    if (missingField) {
      const requiredMessage = missingField[0] === "transshipments"
        ? "Transshipments is required. Enter 0 if there are no transfers."
        : `${missingField[1]} is required.`;
      notify(requiredMessage, true);
      return;
    }

    const numericRules = [
      {
        field: "distance_nm",
        minimum: 1,
        integer: true,
        error: "Distance must be a whole number greater than 0."
      },
      {
        field: "transit_days",
        minimum: 1,
        integer: true,
        error: "Transit days must be a whole number greater than 0."
      },
      {
        field: "transshipments",
        minimum: 0,
        integer: true,
        error: "Transshipments must be a whole number greater than or equal to 0."
      },
      {
        field: "base_freight_usd",
        minimum: 0.01,
        integer: false,
        error: "Estimated freight must be greater than 0."
      }
    ];
    const numericValues = {};

    for (const rule of numericRules) {
      const value = Number(routeForm[rule.field]);
      if (
        !Number.isFinite(value)
        || (rule.integer && !Number.isInteger(value))
        || value < rule.minimum
      ) {
        notify(rule.error, true);
        return;
      }
      numericValues[rule.field] = value;
    }

    const routeFields = {
      origin: routeForm.origin.trim(),
      destination: routeForm.destination.trim(),
      cargo_type: routeForm.cargo_type.trim(),
      distance_nm: numericValues.distance_nm,
      transit_days: numericValues.transit_days,
      transshipments: numericValues.transshipments,
      service_level: routeForm.service_level,
      base_freight_usd: numericValues.base_freight_usd
    };
    const endpoint = isEditing
      ? `/admin/routes/${encodeURIComponent(editingRouteId)}`
      : "/admin/routes";
    const body = isEditing
      ? routeFields
      : { ...routeFields, route_id: routeForm.route_id.trim() };

    setRouteSaving(true);
    notify("");

    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify(body)
      });
      const data = await response.json();

      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map(issue => {
              const location = Array.isArray(issue.loc)
                ? issue.loc[issue.loc.length - 1]
                : "";
              const field = {
                route_id: "Route ID",
                transit_days: "Transit days",
                transshipments: "Transshipments"
              }[location] || location;
              return [field, issue.msg].filter(Boolean).join(": ");
            }).join(" ")
          : data.detail;
        throw new Error(detail || "Unable to save route.");
      }

      setRouteFormOpen(false);
      setEditingRouteId(null);
      notify(data.message || "Route saved successfully");
      await loadAdminRoutes();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setRouteSaving(false);
    }
  }

  async function handleDeleteRoute(route) {
    if (!adminToken) {
      notify("Admin session expired. Please login again.", true);
      return;
    }

    if (!window.confirm(
      `Delete route ${route.route_id} (${formatPortName(route.origin)} to ${formatPortName(route.destination)})?`
    )) {
      return;
    }

    setRouteDeletingId(route.route_id);
    notify("");

    try {
      const response = await fetch(
        `${API_URL}/admin/routes/${encodeURIComponent(route.route_id)}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${adminToken}`
          }
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to delete route");
      }

      setRoutesData(previous =>
        previous.filter(item => item.route_id !== route.route_id)
      );
      notify(data.message || "Route deleted successfully");
    } catch (err) {
      notify(err.message, true);
    } finally {
      setRouteDeletingId(null);
    }
  }

  // SHIPPING ROUTE ANALYSIS AND DATABASE SAVING
  async function handleAnalyze(e) {
    e.preventDefault();

    if (!user?.user_id || !user?.access_token) {
      notify("Please sign in again to continue.", true);
      return;
    }

    if (!ports.includes(origin) || !ports.includes(destination)) {
      notify("Available ports could not be loaded. Please try again.", true);
      return;
    }

    if (origin === destination) {
      notify("Origin and destination cannot be the same.", true);
      return;
    }

    setLoading(true);
    setResult(null);
    setQuotationResult(null);
    setQuotationError("");
    setQuotationLoading(true);
    notify("");

    try {
      const response = await fetch(
        `${API_URL}/api/routes/analyze`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${user.access_token}`
          },
          body: JSON.stringify({
            origin,
            destination,
            cargo_type: cargoType,
            service_level: serviceLevel,
            containers: Number(containers),
            user_id: user.user_id
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : JSON.stringify(data.detail || "Route analysis failed")
        );
      }

      if (data.status !== "success") {
        notify(
          data.message
            || `No route found from ${formatPortName(origin)} to ${formatPortName(destination)}.`,
          true
        );
        return;
      }

      setResult(data);

      if (data.saved_quotation) {
        notify("Route analysed and quotation saved successfully!");

        if (!isAdmin) {
          await loadCustomerQuotations();
        }

      } else {
        notify(
          "Route analysis completed, but quotation was not confirmed as saved.",
          true
        );
      }

      try {
        const quotationResponse = await fetch(
          `${API_URL}/api/quotations/generate`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              origin,
              destination,
              cargo_type: cargoType,
              service_level: serviceLevel,
              containers: Number(containers)
            })
          }
        );
        const quotationData = await quotationResponse.json();

        if (!quotationResponse.ok || quotationData.status !== "success") {
          throw new Error(
            typeof quotationData.detail === "string"
              ? quotationData.detail
              : quotationData.message || "Unable to generate pricing details."
          );
        }

        setQuotationResult(quotationData);
      } catch (err) {
        const errorMessage = err.message === "Failed to fetch"
          ? "Cannot connect to FastAPI. Check backend."
          : err.message;
        setQuotationError(errorMessage);
        notify(
          `Route analysis completed, but pricing details could not be loaded: ${errorMessage}`,
          true
        );
      }

    } catch (err) {
      notify(
        err.message === "Failed to fetch"
          ? "Cannot connect to FastAPI. Check backend."
          : err.message,
        true
      );
    } finally {
      setLoading(false);
      setQuotationLoading(false);
    }
  }

  function cancelProfileEdit() {
    setProfileForm({
      name: savedProfile.name,
      phone: savedProfile.phone
    });
    setProfileEditing(false);
    setProfileNotice("");
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileNotice("");

    const updatedProfile = {
      name: profileForm.name.trim(),
      phone: profileForm.phone.trim()
    };
    if (!updatedProfile.name || !updatedProfile.phone) {
      setProfileNotice("Enter your full name and phone number.");
      setProfileNoticeError(true);
      return;
    }
    if (!customerAccessToken) {
      setProfileNotice("Please sign in again to update your profile.");
      setProfileNoticeError(true);
      return;
    }

    setProfileSaving(true);
    try {
      const response = await fetch(`${API_URL}/auth/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${customerAccessToken}`
        },
        body: JSON.stringify(updatedProfile)
      });
      const data = await response.json();
      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map(issue => issue.msg).join(" ")
          : data.detail;
        throw new Error(detail || "Unable to update your profile.");
      }

      const nextProfile = {
        ...savedProfile,
        name: data.name,
        phone: data.phone
      };
      setSavedProfile(nextProfile);
      setProfileForm({ name: data.name, phone: data.phone });
      setProfileEditing(false);

      const updatedUser = { ...user, name: data.name };
      setUser(updatedUser);
      const userStorage = localStorage.getItem("maritime_user")
        ? localStorage
        : sessionStorage;
      userStorage.setItem("maritime_user", JSON.stringify(updatedUser));

      setProfileNotice(data.message || "Profile updated successfully.");
      setProfileNoticeError(false);
    } catch (saveError) {
      setProfileNotice(saveError.message || "Unable to update your profile.");
      setProfileNoticeError(true);
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangeCustomerPassword(e) {
    e.preventDefault();
    setProfileNotice("");

    if (customerPasswordForm.next !== customerPasswordForm.confirm) {
      setProfileNotice("New password and confirmation do not match.");
      setProfileNoticeError(true);
      return;
    }
    if (customerPasswordForm.next.length < 8) {
      setProfileNotice("Your new password must be at least 8 characters.");
      setProfileNoticeError(true);
      return;
    }
    if (!customerAccessToken) {
      setProfileNotice("Please sign in again to change your password.");
      setProfileNoticeError(true);
      return;
    }

    setCustomerPasswordSaving(true);
    try {
      const response = await fetch(`${API_URL}/auth/password`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${customerAccessToken}`
        },
        body: JSON.stringify({
          current_password: customerPasswordForm.current,
          new_password: customerPasswordForm.next,
          confirm_password: customerPasswordForm.confirm
        })
      });
      const data = await response.json();
      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map(issue => issue.msg).join(" ")
          : data.detail;
        throw new Error(detail || "Unable to change your password.");
      }

      setCustomerPasswordForm({ current: "", next: "", confirm: "" });
      setPasswordSectionOpen(false);
      setProfileNotice(data.message || "Password changed successfully.");
      setProfileNoticeError(false);
    } catch (passwordError) {
      setProfileNotice(
        passwordError.message || "Unable to change your password."
      );
      setProfileNoticeError(true);
    } finally {
      setCustomerPasswordSaving(false);
    }
  }

  // LOGIN SCREEN
  if (!user) {
    return (
      <main className="login-container">
        <section className="login-left" aria-labelledby="maritime-welcome-title">
          <div className="login-brand-lockup">
            <span className="login-brand-icon" aria-hidden="true">⚓</span>
            <span className="login-brand-copy">
              <strong>MARITIME AI</strong>
              <small>FREIGHT INTELLIGENCE</small>
            </span>
          </div>

          <div className="login-hero-copy">
            <span className="login-badge">GLOBAL SHIPPING, SIMPLIFIED</span>
            <h1 id="maritime-welcome-title">
              Welcome to<br />
              Maritime <span>AI</span>
            </h1>
            <p>Smart Shipping. Better Routes. Faster Quotations.</p>
          </div>

          <div className="login-hero-footer" aria-label="Platform benefits">
            <p>
              <span className="login-feature-icon" aria-hidden="true">✓</span>
              <span>Plan with confidence.<br /><strong>Ship with clarity.</strong></span>
            </p>
            <p>
              <span className="login-feature-icon" aria-hidden="true">◎</span>
              <span>Global Trade.<br /><strong>Smarter Decisions.</strong></span>
            </p>
          </div>
        </section>

        <section className="login-right">
          <form className="login-card" onSubmit={handleAuth} aria-label="Maritime AI sign in">
            <div className="login-tabs" role="tablist" aria-label="Account type">
              <button
                type="button"
                role="tab"
                aria-selected={authTab === "user"}
                className={authTab === "user" ? "active" : ""}
                onClick={() => {
                  setAuthTab("user");
                  setAuthMode("login");
                  notify("");
                }}
              >
                Customer
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === "admin"}
                className={authTab === "admin" ? "active" : ""}
                onClick={() => {
                  setAuthTab("admin");
                  setAuthMode("login");
                  notify("");
                }}
              >
                Admin
              </button>
            </div>

            <div className="login-heading">
              <span className="login-heading-kicker">
                {authMode === "register" ? "JOIN THE NETWORK" : "SECURE ACCOUNT ACCESS"}
              </span>
              <h2>
                {authMode === "register"
                  ? "Create your account"
                  : authTab === "admin"
                    ? "Admin sign in"
                    : "Welcome back"}
              </h2>
              <p className="login-subtitle">
                {authMode === "register"
                  ? "Create an account to plan and track your shipments."
                  : "Sign in to manage routes, quotations, and shipments."}
              </p>
            </div>

            {authMode === "register" && (
              <div className="auth-field">
                <label htmlFor="auth-name">Full name</label>
                <div className="auth-input-wrap">
                  <UserRound
                    className="auth-input-icon"
                    size={18}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    placeholder="Your full name"
                    autoComplete="name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">
                {authMode === "register"
                  ? "Email address"
                  : authTab === "admin"
                    ? "Admin email address"
                    : "Email or full name"}
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">@</span>
                <input
                  id="auth-email"
                  type={authMode === "register" || authTab === "admin" ? "email" : "text"}
                  placeholder={
                    authMode === "register" || authTab === "admin"
                      ? "name@example.com"
                      : "Email address or registered full name"
                  }
                  autoComplete={authMode === "register" ? "email" : "username"}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-input-wrap auth-password-wrap">
                <span className="auth-input-icon" aria-hidden="true">●</span>
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete={authMode === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(value => !value)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {authMode === "login" && (
              <div className="login-options">
                <label className="remember-option">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <a href="mailto:support@example.com?subject=Password%20reset%20request">
                  Forgot password?
                </a>
              </div>
            )}

            {message && (
              <p
                className={error ? "error-message" : "success-message"}
                role={error ? "alert" : "status"}
              >
                {message}
              </p>
            )}

            <button className="main-btn login-submit" type="submit">
              {authMode === "register" ? "Create account" : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>

            {authTab === "user" && (
              <p className="register-text">
                {authMode === "login"
                  ? "New to Maritime AI?"
                  : "Already have an account?"}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "login" ? "register" : "login");
                    setShowPassword(false);
                    notify("");
                  }}
                >
                  {authMode === "login" ? "Register now" : "Sign in"}
                </button>
              </p>
            )}
          </form>
        </section>
      </main>
    );
  }

  // SIDEBAR MENU
  const menu = isAdmin
    ? [
        ["dashboard", "⌂", "Dashboard"],
        ["analytics", "📊", "Quotation Analytics"],
        ["users", "♟", "Users"],
        ["routes", "🚢", "Routes"],
        ["pricing", "＄", "Pricing Management"],
        ["quotations", "▤", "Quotations"],
        ["shipments", "◉", "Shipments"],
        ["admin-manual", "▤", "Admin Manual"],
        ["account", "⚙", "Profile & Security"]
      ]
    : [
        ["dashboard", "⌂", "Dashboard"],
        ["search", "⌕", "Search Routes"],
        ["quotations", "▤", "My Quotations"],
        ["shipments", "◉", "My Shipments"],
        ["user-manual", "?", "Help / User Manual"],
        ["profile", "♟", "Profile"]
      ];

  const pendingCount = adminQuotationStats.pending;
  const approvedCount = adminQuotationStats.approved;
  const acceptedCount = adminQuotationStats.accepted;
  const rejectedCount = adminQuotationStats.rejected;
  const declinedCount = adminQuotationStats.declined;
  const normalizedUserSearch = userSearch.trim().toLowerCase();
  const filteredUsers = users.filter(account => (
    [account.name, account.email].some(value => (
      String(value || "").toLowerCase().includes(normalizedUserSearch)
    ))
  ));

  const routeServiceLevels = [
    ...new Set(routesData.map(route => route.service_level))
  ].sort((a, b) => a.localeCompare(b));
  const routeCargoTypes = [
    ...new Set([
      ...CARGO_TYPES,
      ...routesData.map(route => route.cargo_type).filter(Boolean)
    ])
  ].sort((a, b) => a.localeCompare(b));
  const normalizedRouteSearch = routeSearch.trim().toLowerCase();
  const filteredRoutes = routesData.filter(route => {
    const matchesSearch = [
      route.route_id,
      route.origin,
      route.destination
    ].some(value => value.toLowerCase().includes(normalizedRouteSearch));
    const matchesServiceLevel = routeServiceLevelFilter === "All"
      || route.service_level === routeServiceLevelFilter;

    return matchesSearch && matchesServiceLevel;
  });
  const normalizedPricingSearch = pricingSearch.trim().toLowerCase();
  const pricingRouteDetails = new Map(
    pricingRoutes.map(route => [route.route_id, route])
  );
  const filteredPricingConfigurations = pricingConfigurations.filter(
    configuration => {
      const matchesRoute = pricingRouteFilter === "All"
        || configuration.route_id === pricingRouteFilter;
      const matchesSearch = String(configuration.pricing_id || "")
        .toLowerCase()
        .includes(normalizedPricingSearch);
      return matchesRoute && matchesSearch;
    }
  );
  const shipmentsToDisplay = selectedShipmentQuotationId === null
    ? customerShipments
    : customerShipments.filter(
        shipment => shipment.quotation_id === selectedShipmentQuotationId
      );

  // MAIN DASHBOARD
  return (
    <main className="dashboard">

      <header className="topbar">
        <h2>⚓ Maritime Brokerage</h2>

        <div>
          ♟ Welcome, {displayName}
          <button onClick={handleLogout}>Logout</button>
        </div>
      </header>

      <div className="dashboard-layout">

        <aside className="sidebar">
          {menu.map(item => (
            <button
              key={item[0]}
              className={page === item[0] ? "selected" : ""}
              onClick={() => {
                if (isAdmin && item[0] === "users") {
                  openAdminUsers();
                  return;
                }
                setPage(item[0]);
                notify("");
                if (isAdmin && item[0] === "routes") {
                  loadAdminRoutes();
                } else if (isAdmin && item[0] === "pricing") {
                  loadAdminPricing();
                } else if (isAdmin && item[0] === "shipments") {
                  loadAdminShipments();
                } else if (!isAdmin && item[0] === "quotations") {
                  loadCustomerQuotations();
                } else if (!isAdmin && item[0] === "shipments") {
                  setSelectedShipmentQuotationId(null);
                  loadCustomerShipments();
                }
              }}
            >
              <span>{item[1]}</span>
              {item[2]}
            </button>
          ))}

          <button onClick={handleLogout}>
            ⇥ Logout
          </button>
        </aside>

        <section className="content">

          {/* USER DASHBOARD */}
          {page === "dashboard" && !isAdmin && (
            <>
              <div className="hero">
                <div className="hero-copy">
                  <span className="hero-eyebrow">MARITIME ROUTE INTELLIGENCE</span>
                  <h1>Welcome aboard, {displayName}</h1>
                  <p>
                    Plan your next shipment with AI-powered route recommendations,
                    clear cost estimates, and your quotations all in one place.
                  </p>
                  <button
                    type="button"
                    className="hero-cta"
                    onClick={() => setPage("search")}
                  >
                    Search routes <span aria-hidden="true">→</span>
                  </button>
                </div>
                <div className="hero-visual" aria-hidden="true">
                  <div className="hero-route-line">
                    <span className="route-point route-point-start" />
                    <span className="route-point route-point-end" />
                  </div>
                  <div className="hero-ship">🚢</div>
                  <div className="hero-route-label">
                    <span>YOUR SHIPPING, SIMPLIFIED</span>
                    <strong>From port to port</strong>
                  </div>
                </div>
              </div>

              <div className="quick-cards">
                <button type="button" onClick={() => setPage("search")}>
                  <span className="quick-icon" aria-hidden="true">⌕</span>
                  <strong>Search Routes</strong>
                  <span>Explore port-to-port options</span>
                  <span className="quick-arrow" aria-hidden="true">→</span>
                </button>

                <button type="button" onClick={() => setPage("search")}>
                  <span className="quick-icon" aria-hidden="true">✦</span>
                  <strong>Get Best Route</strong>
                  <span>AI-powered recommendations</span>
                  <span className="quick-arrow" aria-hidden="true">→</span>
                </button>

                <button type="button" onClick={() => setPage("search")}>
                  <span className="quick-icon" aria-hidden="true">＄</span>
                  <strong>Compare Costs</strong>
                  <span>Review estimated freight</span>
                  <span className="quick-arrow" aria-hidden="true">→</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPage("quotations");
                    loadCustomerQuotations();
                  }}
                >
                  <span className="quick-icon" aria-hidden="true">◷</span>
                  <strong>View History</strong>
                  <span>Return to your quotations</span>
                  <span className="quick-arrow" aria-hidden="true">→</span>
                </button>
              </div>

              <section className="dashboard-section assistant-section" aria-labelledby="assistant-title">
                <div className="assistant-symbol" aria-hidden="true">✦</div>
                <div className="assistant-content">
                  <div className="assistant-heading">
                    <div>
                      <span className="section-kicker">YOUR NAVIGATION GUIDE</span>
                      <h2 id="assistant-title">AI Assistant</h2>
                    </div>
                    <span className="assistant-status"><i /> Ready to help</span>
                  </div>
                  <p>What would you like to do? Choose a task and I’ll take you to the right place.</p>
                  <div className="assistant-actions">
                    <button type="button" onClick={() => setPage("search")}>
                      Find a route <span aria-hidden="true">→</span>
                    </button>
                    <button type="button" onClick={() => setPage("search")}>
                      Compare costs <span aria-hidden="true">→</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPage("quotations");
                        loadCustomerQuotations();
                      }}
                    >
                      View quotations <span aria-hidden="true">→</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPage("shipments");
                        setSelectedShipmentQuotationId(null);
                        loadCustomerShipments();
                      }}
                    >
                      Track a shipment <span aria-hidden="true">→</span>
                    </button>
                    <button type="button" onClick={() => setPage("profile")}>
                      Open my profile <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </div>
              </section>

              <section className="dashboard-section" aria-labelledby="benefits-title">
                <div className="section-heading">
                  <span className="section-kicker">BENEFITS FOR EVERY SHIPMENT</span>
                  <h2 id="benefits-title">Platform Benefits</h2>
                  <p>Simple tools to make each step from route search to shipment tracking clearer.</p>
                </div>
                <div className="benefit-grid">
                  <article className="info-card">
                    <span className="info-icon" aria-hidden="true">⚡</span>
                    <h3>Faster quotation generation</h3>
                    <p>Get freight estimates from your selected route and cargo details in one streamlined request.</p>
                  </article>
                  <article className="info-card">
                    <span className="info-icon" aria-hidden="true">⌕</span>
                    <h3>Easy route selection</h3>
                    <p>Review route options by transit time, distance, and transshipments before choosing.</p>
                  </article>
                  <article className="info-card">
                    <span className="info-icon" aria-hidden="true">◉</span>
                    <h3>Simple shipment monitoring</h3>
                    <p>Follow shipment stages and estimated delivery details from My Shipments.</p>
                  </article>
                  <article className="info-card">
                    <span className="info-icon" aria-hidden="true">✓</span>
                    <h3>Better customer experience</h3>
                    <p>Keep route choices, quotation decisions, and shipment updates together in one dashboard.</p>
                  </article>
                </div>
              </section>

              <section className="dashboard-section trust-section" aria-labelledby="trust-title">
                <div className="trust-intro">
                  <span className="section-kicker">A CLEARER WAY TO SHIP</span>
                  <h2 id="trust-title">Why customers choose our platform</h2>
                  <p>Make informed decisions with route details and pricing estimates presented together.</p>
                </div>
                <div className="trust-points">
                  <div>
                    <span className="trust-check" aria-hidden="true">✓</span>
                    <p><strong>See the details.</strong> Review route distance, transit time, and transfers.</p>
                  </div>
                  <div>
                    <span className="trust-check" aria-hidden="true">✓</span>
                    <p><strong>Compare before you decide.</strong> See the recommended route alongside alternatives.</p>
                  </div>
                  <div>
                    <span className="trust-check" aria-hidden="true">✓</span>
                    <p><strong>Know what is estimated.</strong> Freight figures are clearly identified as estimates.</p>
                  </div>
                  <div>
                    <span className="trust-check" aria-hidden="true">✓</span>
                    <p><strong>Keep your history close.</strong> Find saved quotations and their statuses in one place.</p>
                  </div>
                </div>
              </section>

              <section className="dashboard-section support-section" aria-labelledby="support-title">
                <div className="section-heading">
                  <span className="section-kicker">HERE WHEN YOU NEED US</span>
                  <h2 id="support-title">Customer support &amp; help</h2>
                  <p>Quick answers for route searches, estimates, and quotation history.</p>
                </div>
                <section className="website-navigation" aria-labelledby="navigation-title">
                  <div className="website-navigation-heading">
                    <span className="section-kicker">STEP-BY-STEP GUIDE</span>
                    <h3 id="navigation-title">Website Navigation</h3>
                    <p>Follow these quick steps to use the main customer features.</p>
                  </div>
                  <div className="navigation-card-grid">
                    <article className="navigation-card">
                      <div className="navigation-card-header">
                        <span className="navigation-card-icon" aria-hidden="true">
                          <Ship size={20} strokeWidth={1.9} />
                        </span>
                        <div>
                          <span className="navigation-card-number">01 / ROUTES</span>
                          <h4>Search shipping routes</h4>
                        </div>
                      </div>
                      <ol>
                        <li>Log in using your Customer account.</li>
                        <li>Choose <strong>Search Routes</strong> in the sidebar.</li>
                        <li>Enter the origin and destination ports.</li>
                        <li>Select the cargo type and enter the container count.</li>
                        <li>Submit with <strong>Find Best Route</strong>.</li>
                        <li>Review the recommended route, comparison, transit time, distance, transfers, and estimated freight.</li>
                      </ol>
                    </article>

                    <article className="navigation-card">
                      <div className="navigation-card-header">
                        <span className="navigation-card-icon" aria-hidden="true">
                          <FileText size={20} strokeWidth={1.9} />
                        </span>
                        <div>
                          <span className="navigation-card-number">02 / QUOTATIONS</span>
                          <h4>Generate a quotation</h4>
                        </div>
                      </div>
                      <ol>
                        <li>Open <strong>Search Routes</strong> to start a quotation request.</li>
                        <li>Choose the shipping route by entering its origin and destination ports.</li>
                        <li>Provide the cargo type and number of containers.</li>
                        <li>Submit with <strong>Find Best Route</strong>; a quotation is saved when the result confirms it.</li>
                        <li>Open <strong>My Quotations</strong> to review the freight amount and current admin/customer status.</li>
                        <li>Freight amounts are estimates, not final shipping prices.</li>
                      </ol>
                    </article>

                    <article className="navigation-card">
                      <div className="navigation-card-header">
                        <span className="navigation-card-icon" aria-hidden="true">
                          <MapPin size={20} strokeWidth={1.9} />
                        </span>
                        <div>
                          <span className="navigation-card-number">03 / TRACKING</span>
                          <h4>Track a shipment</h4>
                        </div>
                      </div>
                      <ol>
                        <li>Open <strong>My Shipments</strong> from the sidebar after an eligible quotation is accepted.</li>
                        <li>Choose the shipment card you want to review, if more than one is listed.</li>
                        <li>Check its shipment ID, current status, origin, destination, and estimated delivery date.</li>
                        <li>Follow the status timeline and the date/time of available updates.</li>
                        <li>Where port coordinates are supported, view the route map and status-based estimated ship position. It is not live GPS/AIS tracking.</li>
                      </ol>
                    </article>
                  </div>
                </section>
                <div className="support-flow">
                  <div className="faq-list">
                    <details>
                      <summary>How do I find the best route?</summary>
                      <p>Open Search Routes, select your origin and destination ports, enter your shipment details, and choose Find Best Route.</p>
                    </details>
                    <details>
                      <summary>Are the freight amounts final prices?</summary>
                      <p>No. Freight amounts are estimates. Check the pricing disclaimer shown with your route results before making a booking decision.</p>
                    </details>
                    <details>
                      <summary>Where can I check my quotation status?</summary>
                      <p>Choose My Quotations in the sidebar or View History above to review your saved quotations and their current status.</p>
                    </details>
                  </div>
                  <aside className="contact-card">
                    <span className="contact-icon" aria-hidden="true">✉</span>
                    <div className="contact-copy">
                      <h3>Talk to our support team</h3>
                      <p>For help with your account, route search, or quotations, contact us:</p>
                    </div>
                    <div className="contact-methods">
                      <p className="contact-detail"><strong>Phone</strong><span>+91 XXXXXXXXXX</span></p>
                      <p className="contact-detail"><strong>Email</strong><a href="mailto:support@example.com">support@example.com</a></p>
                    </div>
                  </aside>
                </div>
              </section>
            </>
          )}

          {/* ROUTE SEARCH */}
          {page === "search" && !isAdmin && (
            <div className="panel">

              <h2>🔍 Find Best Shipping Route</h2>

              <form onSubmit={handleAnalyze}>

                <div className="form-grid">

                  <label>
                    Origin Port
                    <select
                      value={origin}
                      onChange={e => setOrigin(e.target.value)}
                    >
                      {ports.length === 0 && (
                        <option value="">Loading ports...</option>
                      )}
                      {ports.map(port => (
                        <option key={port} value={port}>{formatPortName(port)}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Destination Port
                    <select
                      value={destination}
                      onChange={e => setDestination(e.target.value)}
                    >
                      {ports.length === 0 && (
                        <option value="">Loading ports...</option>
                      )}
                      {ports.map(port => (
                        <option key={port} value={port}>{formatPortName(port)}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Cargo Type
                    <select
                      value={cargoType}
                      onChange={e => setCargoType(e.target.value)}
                    >
                      {CARGO_TYPES.map(type => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Service Level
                    <select
                      value={serviceLevel}
                      onChange={e => setServiceLevel(e.target.value)}
                    >
                      {SERVICE_LEVELS.map(level => (
                        <option key={level} value={level}>{level}</option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Containers
                    <input
                      type="number"
                      min="1"
                      value={containers}
                      onChange={e => setContainers(e.target.value)}
                      required
                    />
                  </label>

                </div>

                <button
                  className="main-btn analyze-btn"
                  disabled={loading}
                >
                  {loading ? "Analyzing Route..." : "Find Best Route"}
                </button>

              </form>

              {message && (
                <p className={error ? "error-message" : "success-message"}>
                  {message}
                </p>
              )}

              {result && (
                <div className="result">

                  <h2>🏆 Recommended Shipping Route</h2>

                  <div className="result-grid">

                    <div>
                      <small>Route ID</small>
                      <strong>{result.recommended_route}</strong>
                    </div>

                    <div>
                      <small>Transit Time</small>
                      <strong>{result.transit_time_days} Days</strong>
                    </div>

                    <div>
                      <small>Distance</small>
                      <strong>{result.distance_nm} NM</strong>
                    </div>

                    <div>
                      <small>Transshipments</small>
                      <strong>{result.transshipments}</strong>
                    </div>

                    <div>
                      <small>Service Level</small>
                      <strong>{result.service_level}</strong>
                    </div>

                    <div className="freight">
                      <small>Estimated Freight</small>
                      <strong>
                        {result.quotation?.currency || "USD"}{" "}
                        {result.quotation?.estimated_amount ??
                          result.base_freight_usd ??
                          "Unknown"}
                      </strong>
                    </div>

                  </div>

                  <h3>Route Comparison</h3>

                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Route ID</th>
                          <th>Transit Time</th>
                          <th>Distance</th>
                          <th>Transshipments</th>
                          <th>Service Level</th>
                          <th>Estimated Freight</th>
                        </tr>
                      </thead>

                      <tbody>
                        {(result.route_options || []).map(route => (
                          <tr key={route.route_id}>
                            <td>
                              {route.route_id}
                              {route.route_id === result.recommended_route && (
                                <span className="route-type">Recommended</span>
                              )}
                            </td>
                            <td>{route.transit_time_days} Days</td>
                            <td>{route.distance_nm} NM</td>
                            <td>{route.transshipments}</td>
                            <td>{route.service_level}</td>
                            <td>
                              USD {route.estimated_freight_usd ?? "Unknown"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <p className="disclaimer">
                    {result.quotation?.disclaimer ||
                      "Estimated freight only. Pricing basis is not yet verified."}
                  </p>

                  {result.reason && (
                    <p><strong>Reason:</strong> {result.reason}</p>
                  )}

                  {quotationLoading && (
                    <p className="pricing-status" role="status">
                      Loading quotation details...
                    </p>
                  )}

                  {quotationError && (
                    <p className="pricing-error" role="alert">
                      {quotationError}
                    </p>
                  )}

                  {quotationResult && (
                    <div className="quotation-details">
                      <section className="quotation-detail-section">
                        <h3>Quotation Pricing</h3>
                        <p className="quotation-pricing-note">
                          Charges shown per container.
                        </p>
                        <div className="quotation-metric-grid">
                          {[
                            ["Base Freight", quotationResult.pricing?.base_freight_usd],
                            ["Fuel Surcharge", quotationResult.pricing?.fuel_surcharge_usd],
                            ["Port Charge", quotationResult.pricing?.port_charge_usd],
                            ["Risk Surcharge", quotationResult.pricing?.risk_surcharge_usd]
                          ].map(([label, value]) => (
                            <div className="quotation-metric" key={label}>
                              <span>{label}</span>
                              <strong>{formatUsd(value)}</strong>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="quotation-detail-section quotation-final-section">
                        <h3>Final Quotation</h3>
                        <div className="quotation-metric-grid">
                          {[
                            [
                              "Selling Price / Container",
                              quotationResult.quotation?.selling_price_per_container_usd
                            ],
                            [
                              "Total Quotation",
                              quotationResult.quotation?.total_quotation_usd
                            ]
                          ].map(([label, value]) => {
                            const isTotal = label === "Total Quotation";
                            return (
                              <div
                                className={`quotation-metric${isTotal ? " quotation-metric--total" : ""}`}
                                key={label}
                              >
                                <span>{label}</span>
                                <strong>{formatUsd(value)}</strong>
                                {isTotal && (
                                  <small>
                                    Final amount payable for{" "}
                                    {quotationResult.shipment?.containers}{" "}
                                    {quotationResult.shipment?.containers === 1
                                      ? "container"
                                      : "containers"}
                                  </small>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    </div>
                  )}

                </div>
              )}
            </div>
          )}

          {/* QUOTATION HISTORY */}
          {page === "quotations" && (
            <div className="panel">
              <h2>
                ▤ {isAdmin ? "All Quotations" : "My Quotation History"}
              </h2>

              <button
                type="button"
                className="main-btn"
                onClick={() =>
                  isAdmin ? loadAdminQuotations() : loadCustomerQuotations()
                }
                disabled={quotesLoading}
              >
                {quotesLoading ? "Refreshing..." : "↻ Refresh Quotations"}
              </button>

              {message && (
                <p className={error ? "error-message" : "success-message"}>
                  {message}
                </p>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Quotation ID</th>
                      <th>Date</th>
                      <th>Origin</th>
                      <th>Destination</th>
                      <th>Cargo Type</th>
                      <th>Service Level</th>
                      <th>Containers</th>
                      <th>Quotation Amount</th>
                      <th>Admin Status</th>
                      <th>Customer Status</th>
                      <th>Admin Feedback / Review</th>
                      <th>{isAdmin ? "Admin Action" : "Decision"}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {quotes.map(q => {
                      const decisionDraft = adminDecisionDrafts[q.id]
                        || EMPTY_ADMIN_DECISION_DRAFT;
                      const decisionOptions = decisionDraft.status === "Approved"
                        ? APPROVAL_INSTRUCTIONS
                        : REJECTION_REASONS;
                      const selectedOtherOption = decisionDraft.status === "Approved"
                        ? OTHER_APPROVAL_INSTRUCTION
                        : OTHER_REJECTION_REASON;
                      const pricingDetails = q.pricingDetails;
                      const actualMargin = pricingDetails?.margin?.actual_margin_percent;
                      const targetMargin = pricingDetails?.margin?.target_margin_percent;
                      const hasMarginComparison = actualMargin !== null
                        && actualMargin !== undefined
                        && targetMargin !== null
                        && targetMargin !== undefined
                        && Number.isFinite(Number(actualMargin))
                        && Number.isFinite(Number(targetMargin));
                      const marginOnTarget = hasMarginComparison
                        && Number(actualMargin) >= Number(targetMargin);
                      const pricingContainers = pricingDetails?.shipment?.containers
                        ?? q.containers;
                      const perContainerProfit = pricingDetails?.margin
                        ?.profit_per_container_usd;
                      const totalShipmentProfit = perContainerProfit === null
                        || perContainerProfit === undefined
                        || !Number.isFinite(Number(perContainerProfit))
                        || !Number.isFinite(Number(pricingContainers))
                        ? null
                        : Math.round(
                            (
                              Number(perContainerProfit)
                              * Number(pricingContainers)
                              + Number.EPSILON
                            ) * 100
                          ) / 100;
                      const pricingSections = [
                        {
                          title: "Freight & Additional Charges",
                          className: "freight",
                          metrics: [
                            ["Base Freight", formatUsd(pricingDetails?.pricing?.base_freight_usd)],
                            ["Fuel Surcharge", formatUsd(pricingDetails?.pricing?.fuel_surcharge_usd)],
                            ["Port Charge", formatUsd(pricingDetails?.pricing?.port_charge_usd)],
                            ["Risk Surcharge", formatUsd(pricingDetails?.pricing?.risk_surcharge_usd)]
                          ]
                        },
                        {
                          title: "Cost & Demand Analysis",
                          className: "cost",
                          metrics: [
                            ["Operating Cost", formatUsd(pricingDetails?.pricing?.operating_cost_usd)],
                            ["Demand Factor", formatDecimal(pricingDetails?.pricing?.demand_factor)],
                            ["Demand Adjustment", formatUsd(pricingDetails?.pricing?.demand_adjusted_cost_usd)],
                            ["Total Cost", formatUsd(pricingDetails?.quotation?.total_cost_usd)]
                          ]
                        }
                      ];

                      return (
                      <Fragment key={q.id}>
                      <tr>
                        <td>#{q.id}</td>
                        <td>{q.date}</td>
                        <td>{formatPortName(q.origin)}</td>
                        <td>{formatPortName(q.destination)}</td>
                        <td>{q.cargoType || "-"}</td>
                        <td>{q.serviceLevel || "-"}</td>
                        <td>{q.containers}</td>
                        <td>{q.currency} {q.amount}</td>

                        <td>
                          <span
                            className={
                              q.adminStatus?.toLowerCase() === "approved"
                                ? "approved"
                                : q.adminStatus?.toLowerCase() === "rejected"
                                  ? "rejected"
                                  : "pending"
                            }
                          >
                            {q.adminStatus === "Approved"
                              ? "Admin Approved"
                              : q.adminStatus === "Rejected"
                                ? "Admin Rejected"
                                : "Pending Approval"}
                          </span>
                        </td>

                        <td>
                          <span
                            className={
                              q.customerStatus?.toLowerCase() === "accepted"
                                ? "accepted"
                                : q.customerStatus?.toLowerCase() === "declined"
                                  ? "rejected"
                                  : "pending"
                            }
                          >
                            {q.customerStatus}
                          </span>
                        </td>

                        <td className="admin-instructions-cell">
                          {isAdmin
                            && q.adminStatus === "Pending"
                            && q.customerStatus === "Pending" ? (
                            decisionDraft.status ? (
                              <div className="admin-review-controls">
                                <select
                                  className="admin-review-select"
                                  value={decisionDraft.instructions}
                                  aria-label={`${decisionDraft.status} instructions for quotation ${q.id}`}
                                  required={decisionDraft.status === "Rejected"}
                                  onChange={event => updateAdminDecisionDraft(
                                    q.id,
                                    {
                                      instructions: event.target.value,
                                      customExplanation: ""
                                    }
                                  )}
                                >
                                  <option value="">
                                    {decisionDraft.status === "Approved"
                                      ? "Optional approval instruction"
                                      : "Select a rejection reason"}
                                  </option>
                                  {decisionOptions.map(option => (
                                    <option key={option} value={option}>
                                      {option}
                                    </option>
                                  ))}
                                </select>
                                {decisionDraft.instructions === selectedOtherOption && (
                                  <textarea
                                    className="admin-instructions-input"
                                    rows={3}
                                    maxLength={2000}
                                    value={decisionDraft.customExplanation}
                                    placeholder={decisionDraft.status === "Rejected"
                                      ? "Enter the required custom rejection reason"
                                      : "Optional custom instruction"}
                                    required={decisionDraft.status === "Rejected"}
                                    onChange={event => updateAdminDecisionDraft(
                                      q.id,
                                      { customExplanation: event.target.value }
                                    )}
                                  />
                                )}
                              </div>
                            ) : (
                              <span className="admin-review-prompt">
                                Choose Approve or Reject to continue.
                              </span>
                            )
                          ) : (
                            <div className="admin-review-feedback">
                              <span>{q.adminInstructions || "—"}</span>
                              {q.adminReviewedAt && (
                                <small>
                                  Reviewed {formatTrackingDate(q.adminReviewedAt, true)}
                                </small>
                              )}
                            </div>
                          )}
                        </td>

                        {isAdmin ? (
                          <td>
                            {q.adminStatus === "Pending"
                              && q.customerStatus === "Pending" ? (
                              <div className="quotation-actions admin-decision-actions">
                                <button
                                  type="button"
                                  className="approve-btn"
                                  disabled={processingId === q.id}
                                  aria-pressed={decisionDraft.status === "Approved"}
                                  onClick={() => selectAdminDecision(q.id, "Approved")}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="reject-btn"
                                  disabled={processingId === q.id}
                                  aria-pressed={decisionDraft.status === "Rejected"}
                                  onClick={() => selectAdminDecision(q.id, "Rejected")}
                                >
                                  Reject
                                </button>
                                {decisionDraft.status && (
                                  <button
                                    type="button"
                                    className="submit-admin-decision-btn"
                                    disabled={processingId === q.id}
                                    onClick={() => updateQuotationStatus(
                                      q.id,
                                      decisionDraft.status,
                                      decisionDraft.instructions,
                                      decisionDraft.customExplanation
                                    )}
                                  >
                                    {processingId === q.id
                                      ? "Processing..."
                                      : `Confirm ${decisionDraft.status}`}
                                  </button>
                                )}
                              </div>
                            ) : q.customerStatus === "Declined" ? (
                              <span>Customer declined this quotation</span>
                            ) : (
                              <span>Reviewed</span>
                            )}
                          </td>
                        ) : (
                          <td>
                            <div className="customer-quotation-actions">
                              <button
                                type="button"
                                className="quotation-download-btn"
                                disabled={quotationDownloadId === q.id}
                                onClick={() => downloadCustomerQuotationPdf(q.id)}
                              >
                                {quotationDownloadId === q.id
                                  ? "Preparing PDF..."
                                  : "Download PDF"}
                              </button>
                              {q.adminStatus === "Pending" ? (
                                <span>Awaiting admin review</span>
                              ) : q.adminStatus === "Rejected" ? (
                                <span>Admin rejected this quotation</span>
                              ) : q.customerStatus === "Pending" ? (
                                <div className="quotation-actions">
                                  <button
                                    type="button"
                                    className="accept-quotation-btn"
                                    disabled={processingId === q.id}
                                    onClick={() =>
                                      handleQuotationDecision(q, "accept")
                                    }
                                  >
                                    {processingId === q.id ? "Processing..." : "Accept"}
                                  </button>
                                  <button
                                    type="button"
                                    className="reject-btn"
                                    disabled={processingId === q.id}
                                    onClick={() =>
                                      handleQuotationDecision(q, "reject")
                                    }
                                  >
                                    Decline
                                  </button>
                                </div>
                              ) : q.customerStatus === "Accepted" ? (
                                <button
                                  type="button"
                                  className="track-shipment-btn"
                                  onClick={() => {
                                    setSelectedShipmentQuotationId(q.id);
                                    setPage("shipments");
                                    loadCustomerShipments();
                                  }}
                                >
                                  Track Shipment
                                </button>
                              ) : (
                                <span>Customer declined this quotation</span>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                      {isAdmin && (
                        <tr className="admin-pricing-row" key={`pricing-${q.id}`}>
                          <td colSpan={11}>
                            <details className="admin-pricing-details">
                              <summary>View internal pricing details</summary>
                              {q.pricingDetails?.status === "success" ? (
                                <div className="admin-pricing-dashboard">
                                  {pricingSections.map(section => (
                                    <section
                                      className={`admin-pricing-section admin-pricing-section--${section.className}`}
                                      key={section.title}
                                    >
                                      <div className="admin-pricing-section-heading">
                                        <h3>{section.title}</h3>
                                      </div>
                                      <div className="admin-pricing-metric-grid">
                                        {section.metrics.map(([label, value]) => (
                                          <div className="admin-pricing-metric" key={label}>
                                            <span>{label}</span>
                                            <strong>{value}</strong>
                                          </div>
                                        ))}
                                      </div>
                                    </section>
                                  ))}
                                  <section className="admin-pricing-section admin-pricing-section--profit">
                                    <div className="admin-pricing-section-heading">
                                      <h3>Profit &amp; Margin Analysis</h3>
                                    </div>
                                    <div className="admin-pricing-profit-layout">
                                      <div className="admin-pricing-profit-rows">
                                        <div className="admin-pricing-value-pair">
                                          <div>
                                            <span>Actual Margin (%)</span>
                                            <strong>{formatPercentage(actualMargin)}</strong>
                                          </div>
                                          <div>
                                            <span>Target Margin (%)</span>
                                            <strong>{formatPercentage(targetMargin)}</strong>
                                          </div>
                                        </div>
                                        {hasMarginComparison && (
                                          <span
                                            className={`admin-margin-status${marginOnTarget ? " admin-margin-status--achieved" : ""}`}
                                            role="status"
                                          >
                                            {marginOnTarget ? "On Target" : "Below Target"}
                                          </span>
                                        )}
                                        <div className="admin-pricing-value-pair">
                                          <div>
                                            <span>Selling Price Per Container</span>
                                            <strong>
                                              {formatUsd(pricingDetails.margin?.selling_price_per_container_usd)}
                                            </strong>
                                          </div>
                                          <div>
                                            <span>Profit Per Container</span>
                                            <strong>
                                              {formatUsd(pricingDetails.margin?.profit_per_container_usd)}
                                            </strong>
                                          </div>
                                        </div>
                                      </div>
                                      <aside className="admin-pricing-total-profit">
                                        <span>Total Profit</span>
                                        <strong>
                                          {formatUsd(totalShipmentProfit)}
                                        </strong>
                                        <small>
                                          For {pricingContainers}{" "}
                                          {Number(pricingContainers) === 1
                                            ? "container"
                                            : "containers"}
                                        </small>
                                      </aside>
                                    </div>
                                  </section>
                                  <div className="admin-pricing-summary">
                                    <span>
                                      Final Quotation Amount
                                      <small>
                                        Total shipment price for {pricingContainers}{" "}
                                        {Number(pricingContainers) === 1
                                          ? "container"
                                          : "containers"}
                                      </small>
                                    </span>
                                    <strong>
                                      {formatUsd(pricingDetails.quotation?.total_quotation_usd)}
                                    </strong>
                                  </div>
                                </div>
                              ) : (
                                <p className="pricing-error" role="alert">
                                  {q.pricingDetails?.message
                                    || "Pricing details are unavailable for this quotation."}
                                </p>
                              )}
                            </details>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                      );
                    })}

                    {quotes.length === 0 && (
                      <tr>
                        <td colSpan={11}>
                          {quotesLoading
                            ? "Loading quotations..."
                            : isAdmin
                              ? "No quotations available."
                              : "No quotations yet. Search for a route to create your first quotation."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

            </div>
          )}

          {/* CUSTOMER SHIPMENT TRACKING */}
          {page === "shipments" && !isAdmin && (
            <section className="panel shipment-tracking-page">
              <div className="shipment-section-header">
                <div>
                  <h2>
                    {selectedShipmentQuotationId === null
                      ? "My Shipments"
                      : "Shipment Tracking"}
                  </h2>
                  <p>
                    {selectedShipmentQuotationId === null
                      ? "Follow the latest progress for quotations you accepted."
                      : `Tracking for quotation #${selectedShipmentQuotationId}.`}
                  </p>
                </div>
                {selectedShipmentQuotationId === null ? (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => loadCustomerShipments()}
                    disabled={shipmentsLoading}
                  >
                    {shipmentsLoading ? "Refreshing..." : "↻ Refresh Tracking"}
                  </button>
                ) : (
                  <div className="shipment-tracking-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        setSelectedShipmentQuotationId(null);
                        setPage("quotations");
                        notify("");
                      }}
                    >
                      Back to My Quotations
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => loadCustomerShipments()}
                      disabled={shipmentsLoading}
                    >
                      {shipmentsLoading ? "Refreshing..." : "↻ Refresh Tracking"}
                    </button>
                  </div>
                )}
              </div>

              {message && (
                <p className={error ? "error-message" : "success-message"}>
                  {message}
                </p>
              )}

              {shipmentsLoading && (
                selectedShipmentQuotationId !== null
                  ? <p className="shipment-empty">Loading shipment tracking...</p>
                  : customerShipments.length === 0 && (
                    <p className="shipment-empty">Loading your shipments...</p>
                  )
              )}

              {!shipmentsLoading && !error
                && selectedShipmentQuotationId === null
                && customerShipments.length === 0 && (
                <div className="shipment-empty">
                  <span aria-hidden="true">🚢</span>
                  <h3>No shipments to track yet</h3>
                  <p>Accept a pending or approved quotation to start shipment tracking.</p>
                  <button
                    type="button"
                    className="main-btn"
                    onClick={() => {
                      setPage("quotations");
                      loadCustomerQuotations();
                    }}
                  >
                    View My Quotations
                  </button>
                </div>
              )}

              {!shipmentsLoading && !error
                && selectedShipmentQuotationId !== null
                && shipmentsToDisplay.length === 0 && (
                <div className="shipment-empty">
                  <h3>Shipment not found</h3>
                  <p>No shipment is associated with quotation #{selectedShipmentQuotationId}.</p>
                </div>
              )}

              <div className="shipment-list">
                {shipmentsToDisplay.map(shipment => {
                  const currentStageIndex = SHIPMENT_STAGES.indexOf(
                    shipment.current_status
                  );

                  return (
                    <article className="shipment-card" key={shipment.id}>
                      <div className="shipment-card-header">
                        <div>
                          <span className="shipment-overline">SHIPMENT ID</span>
                          <h3>{shipment.shipment_id}</h3>
                          <p>Quotation #{shipment.quotation_id}</p>
                        </div>
                        <span className="shipment-status-badge">
                          {shipment.current_status}
                        </span>
                      </div>

                      <div className="shipment-details">
                        <div>
                          <span>Origin</span>
                          <strong>{formatPortName(shipment.origin)}</strong>
                        </div>
                        <div>
                          <span>Destination</span>
                          <strong>{formatPortName(shipment.destination)}</strong>
                        </div>
                        <div>
                          <span>Estimated delivery</span>
                          <strong>{formatTrackingDate(shipment.estimated_delivery_date)}</strong>
                        </div>
                      </div>

                      <h4 className="timeline-title">Tracking timeline</h4>
                      <ol className="tracking-timeline">
                        {SHIPMENT_STAGES.map((stage, index) => {
                          const event = (shipment.events || []).find(
                            item => item.status === stage
                          );
                          const completed = index <= currentStageIndex;
                          const current = index === currentStageIndex;

                          return (
                            <li
                              className={[
                                "timeline-step",
                                completed ? "completed" : "",
                                current ? "current" : ""
                              ].filter(Boolean).join(" ")}
                              key={stage}
                              aria-current={current ? "step" : undefined}
                            >
                              <span className="timeline-marker" aria-hidden="true">
                                {completed ? "✓" : index + 1}
                              </span>
                              <div className="timeline-step-content">
                                <strong>{stage}</strong>
                                <span>
                                  {event
                                    ? formatTrackingDate(event.created_at, true)
                                    : current
                                      ? "Current status"
                                      : completed
                                        ? "Completed"
                                        : "Awaiting update"}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                      <ShipRouteMap
                        shipment={shipment}
                        stages={SHIPMENT_STAGES}
                        formatDate={formatTrackingDate}
                      />
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* PROFILE */}
          {page === "profile" && !isAdmin && (
            <section className="panel profile profile-page">
              <header className="profile-page-heading">
                <div>
                  <span className="profile-eyebrow">CUSTOMER ACCOUNT</span>
                  <h2>My Profile</h2>
                  <p>Manage your personal information and account security.</p>
                </div>
                {!profileEditing && (
                  <button
                    type="button"
                    className="main-btn profile-edit-button"
                    onClick={() => {
                      setProfileForm({
                        name: savedProfile.name,
                        phone: savedProfile.phone
                      });
                      setProfileEditing(true);
                      setProfileNotice("");
                    }}
                    disabled={profileLoading || profileSaving}
                  >
                    Edit Profile
                  </button>
                )}
              </header>

              {profileNotice && (
                <p
                  className={`profile-notice ${profileNoticeError ? "is-error" : "is-success"}`}
                  role={profileNoticeError ? "alert" : "status"}
                  aria-live="polite"
                >
                  {profileNotice}
                </p>
              )}

              {profileLoading ? (
                <p className="profile-loading" role="status">Loading your profile...</p>
              ) : (
                <>
                  <form className="profile-form" onSubmit={handleSaveProfile}>
                    <div className="profile-fields">
                      <div className="profile-field">
                        <label htmlFor="customer-profile-name">Full name</label>
                        <input
                          id="customer-profile-name"
                          type="text"
                          autoComplete="name"
                          maxLength={150}
                          required
                          readOnly={!profileEditing}
                          value={profileForm.name}
                          onChange={event => setProfileForm(previous => ({
                            ...previous,
                            name: event.target.value
                          }))}
                        />
                      </div>
                      <div className="profile-field">
                        <label htmlFor="customer-profile-email">Registered email</label>
                        <input
                          id="customer-profile-email"
                          type="email"
                          autoComplete="email"
                          readOnly
                          value={savedProfile.email}
                        />
                        <small>Your registered email address cannot be changed here.</small>
                      </div>
                      <div className="profile-field">
                        <label htmlFor="customer-profile-phone">Phone number</label>
                        <input
                          id="customer-profile-phone"
                          type="tel"
                          autoComplete="tel"
                          maxLength={30}
                          pattern="\\+?[0-9\\s().-]{7,30}"
                          placeholder="e.g. +1 555 123 4567"
                          required
                          readOnly={!profileEditing}
                          value={profileForm.phone}
                          onChange={event => setProfileForm(previous => ({
                            ...previous,
                            phone: event.target.value
                          }))}
                        />
                      </div>
                    </div>

                    {profileEditing && (
                      <div className="profile-actions">
                        <button
                          type="button"
                          className="profile-cancel-button"
                          onClick={cancelProfileEdit}
                          disabled={profileSaving}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="main-btn"
                          disabled={profileSaving}
                        >
                          {profileSaving ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    )}
                  </form>

                  <div className="profile-security">
                    <div className="profile-security-heading">
                      <div>
                        <h3>Password &amp; security</h3>
                        <p>Keep your account secure with a strong password.</p>
                      </div>
                      <button
                        type="button"
                        className="profile-change-password-button"
                        onClick={() => {
                          setPasswordSectionOpen(open => !open);
                          setProfileNotice("");
                          setCustomerPasswordForm({
                            current: "",
                            next: "",
                            confirm: ""
                          });
                        }}
                        aria-expanded={passwordSectionOpen}
                        aria-controls="customer-password-form"
                      >
                        {passwordSectionOpen ? "Cancel" : "Change Password"}
                      </button>
                    </div>

                    {passwordSectionOpen && (
                      <form
                        id="customer-password-form"
                        className="profile-password-form"
                        onSubmit={handleChangeCustomerPassword}
                      >
                        <div className="profile-fields">
                          <div className="profile-field">
                            <label htmlFor="customer-current-password">Current password</label>
                            <input
                              id="customer-current-password"
                              type="password"
                              autoComplete="current-password"
                              minLength={1}
                              maxLength={128}
                              required
                              value={customerPasswordForm.current}
                              onChange={event => setCustomerPasswordForm(previous => ({
                                ...previous,
                                current: event.target.value
                              }))}
                            />
                          </div>
                          <div className="profile-field">
                            <label htmlFor="customer-new-password">New password</label>
                            <input
                              id="customer-new-password"
                              type="password"
                              autoComplete="new-password"
                              minLength={8}
                              maxLength={128}
                              required
                              value={customerPasswordForm.next}
                              onChange={event => setCustomerPasswordForm(previous => ({
                                ...previous,
                                next: event.target.value
                              }))}
                            />
                          </div>
                          <div className="profile-field">
                            <label htmlFor="customer-confirm-password">Confirm new password</label>
                            <input
                              id="customer-confirm-password"
                              type="password"
                              autoComplete="new-password"
                              minLength={8}
                              maxLength={128}
                              required
                              value={customerPasswordForm.confirm}
                              onChange={event => setCustomerPasswordForm(previous => ({
                                ...previous,
                                confirm: event.target.value
                              }))}
                            />
                          </div>
                        </div>
                        <div className="profile-actions">
                          <button
                            type="button"
                            className="profile-cancel-button"
                            onClick={() => {
                              setPasswordSectionOpen(false);
                              setCustomerPasswordForm({
                                current: "",
                                next: "",
                                confirm: ""
                              });
                              setProfileNotice("");
                            }}
                            disabled={customerPasswordSaving}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="main-btn"
                            disabled={customerPasswordSaving}
                          >
                            {customerPasswordSaving ? "Updating..." : "Update Password"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {/* ADMIN DASHBOARD */}
          {page === "dashboard" && isAdmin && (
            <>
              <div className="admin-banner">
                <h1>Admin Dashboard</h1>
                <p>Maritime Brokerage Administration</p>
              </div>

              <div className="stats">
                <div>
                  <span>👥</span>
                  <p>Total Users</p>
                  <h2>{users.length || "—"}</h2>
                </div>

                <div>
                  <span>📄</span>
                  <p>Total Quotations</p>
                  <h2>{adminQuotationStats.total}</h2>
                </div>

                <div>
                  <span>🕒</span>
                  <p>Pending</p>
                  <h2>{pendingCount}</h2>
                </div>

                <div>
                  <span>✅</span>
                  <p>Approved</p>
                  <h2>{approvedCount}</h2>
                </div>

                <div>
                  <span>🚢</span>
                  <p>Accepted</p>
                  <h2>{acceptedCount}</h2>
                </div>

                <div>
                  <span>❌</span>
                  <p>Rejected</p>
                  <h2>{rejectedCount}</h2>
                </div>

                <div>
                  <span>↩️</span>
                  <p>Declined</p>
                  <h2>{declinedCount}</h2>
                </div>
              </div>

              <div className="panel">
                <h2>Quick Actions</h2>
                <div className="quick-admin">
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={openAdminUsers}
                  >
                    <span className="quick-admin__title">
                      <span className="quick-admin__icon" aria-hidden="true">👥</span>
                      Manage Users
                    </span>
                    <small className="quick-admin__description">
                      View, manage and update registered users.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={() => {
                      setPage("routes");
                      loadAdminRoutes();
                    }}
                  >
                    <span className="quick-admin__title">
                      <Route
                        className="quick-admin__icon"
                        size={19}
                        color="#2563EB"
                        aria-hidden="true"
                      />
                      Manage Routes
                    </span>
                    <small className="quick-admin__description">
                      Add, edit and manage shipping routes.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={() => setPage("quotations")}
                  >
                    <span className="quick-admin__title">
                      <span className="quick-admin__icon" aria-hidden="true">📄</span>
                      View Quotations
                    </span>
                    <small className="quick-admin__description">
                      Review quotation requests and update their status.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={() => setPage("analytics")}
                  >
                    <span className="quick-admin__title">
                      <span className="quick-admin__icon" aria-hidden="true">📊</span>
                      Quotation Analytics
                    </span>
                    <small className="quick-admin__description">
                      View monthly quotation trends and approval statistics.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={() => {
                      setPage("shipments");
                      loadAdminShipments();
                    }}
                  >
                    <span className="quick-admin__title">
                      <Ship
                        className="quick-admin__icon"
                        size={19}
                        color="#0EA5E9"
                        aria-hidden="true"
                      />
                      Manage Shipments
                    </span>
                    <small className="quick-admin__description">
                      Monitor and update shipment information.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="quick-admin__card"
                    onClick={() => {
                      setPage("pricing");
                      loadAdminPricing();
                    }}
                  >
                    <span className="quick-admin__title">
                      <span className="quick-admin__icon" aria-hidden="true">💰</span>
                      Manage Pricing
                    </span>
                    <small className="quick-admin__description">
                      Manage freight pricing and margin settings.
                    </small>
                  </button>
                </div>
              </div>
            </>
          )}

          {page === "analytics" && isAdmin && (
            <QuotationAnalytics apiUrl={API_URL} adminToken={adminToken} />
          )}

          {page === "user-manual" && !isAdmin && (
            <ManualPage
              manual={userManual}
              onBack={() => setPage("dashboard")}
            />
          )}

          {page === "admin-manual" && isAdmin && (
            <ManualPage
              manual={adminManual}
              onBack={() => setPage("dashboard")}
            />
          )}

          {/* ADMIN PROFILE AND SECURITY */}
          {page === "account" && isAdmin && (
            <section className="admin-account-page">
              <header className="admin-account-heading">
                <span>ADMIN ACCOUNT</span>
                <h1>Profile &amp; Security</h1>
                <p>Manage your administrator email address and password.</p>
              </header>

              {message && (
                <p
                  className={error ? "error-message" : "success-message"}
                  role={error ? "alert" : "status"}
                  aria-live="polite"
                >
                  {message}
                </p>
              )}

              <form
                className="panel admin-account-form"
                onSubmit={handleUpdateCredentials}
              >
                <div className="admin-account-section">
                  <div className="admin-account-section-heading">
                    <span aria-hidden="true">✉</span>
                    <div>
                      <h2>Change Email</h2>
                      <p>Use your administrator email to sign in.</p>
                    </div>
                  </div>

                  <div className="admin-account-field">
                    <span
                      id="current-admin-email-label"
                      className="admin-account-label"
                    >
                      Current email address
                    </span>
                    <div
                      id="current-admin-email"
                      className="admin-current-email"
                      aria-labelledby="current-admin-email-label"
                    >
                      {user.email}
                    </div>
                  </div>

                  <div className="admin-account-field">
                    <label htmlFor="new-admin-email">New email address</label>
                    <input
                      id="new-admin-email"
                      type="email"
                      autoComplete="email"
                      value={adminNewEmail}
                      onChange={e => setAdminNewEmail(e.target.value)}
                      placeholder="Enter your new email address"
                    />
                  </div>
                </div>

                <div className="admin-account-divider" />

                <div className="admin-account-section">
                  <div className="admin-account-section-heading">
                    <span aria-hidden="true">🔒</span>
                    <div>
                      <h2>Change Password</h2>
                      <p>Enter your current password to confirm this update.</p>
                    </div>
                  </div>

                  <div className="admin-account-password-grid">
                    <div className="admin-account-field">
                      <label htmlFor="admin-current-password">Current password</label>
                      <div className="admin-password-input">
                        <input
                          id="admin-current-password"
                          type={visibleCredentialFields.current ? "text" : "password"}
                          autoComplete="current-password"
                          value={adminCurrentPassword}
                          onChange={e => setAdminCurrentPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          aria-label={visibleCredentialFields.current
                            ? "Hide current password"
                            : "Show current password"}
                          onClick={() => setVisibleCredentialFields(previous => ({
                            ...previous,
                            current: !previous.current
                          }))}
                        >
                          {visibleCredentialFields.current ? "Hide" : "Show"}
                        </button>
                      </div>
                    </div>

                    <div className="admin-account-field">
                      <label htmlFor="admin-new-password">New password</label>
                      <div className="admin-password-input">
                        <input
                          id="admin-new-password"
                          type={visibleCredentialFields.new ? "text" : "password"}
                          autoComplete="new-password"
                          value={adminNewPassword}
                          onChange={e => setAdminNewPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={visibleCredentialFields.new
                            ? "Hide new password"
                            : "Show new password"}
                          onClick={() => setVisibleCredentialFields(previous => ({
                            ...previous,
                            new: !previous.new
                          }))}
                        >
                          {visibleCredentialFields.new ? "Hide" : "Show"}
                        </button>
                      </div>
                    </div>

                    <div className="admin-account-field">
                      <label htmlFor="admin-confirm-password">
                        Confirm new password
                      </label>
                      <div className="admin-password-input">
                        <input
                          id="admin-confirm-password"
                          type={visibleCredentialFields.confirm ? "text" : "password"}
                          autoComplete="new-password"
                          value={adminConfirmPassword}
                          onChange={e => setAdminConfirmPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={visibleCredentialFields.confirm
                            ? "Hide password confirmation"
                            : "Show password confirmation"}
                          onClick={() => setVisibleCredentialFields(previous => ({
                            ...previous,
                            confirm: !previous.confirm
                          }))}
                        >
                          {visibleCredentialFields.confirm ? "Hide" : "Show"}
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="admin-account-hint">
                    Leave the new password fields blank if you only want to change
                    your email.
                  </p>
                </div>

                <button
                  type="submit"
                  className="main-btn admin-account-submit"
                  disabled={credentialSaving}
                >
                  {credentialSaving ? "Updating..." : "Update Credentials"}
                </button>
              </form>
            </section>
          )}

          {/* ADMIN USERS */}
          {page === "users" && isAdmin && (
            <section className="panel admin-users-page">
              <div className="admin-users-heading">
                <div>
                  <h2>Manage Users</h2>
                  <p>View and maintain registered user accounts.</p>
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setUsersLoading(true);
                    loadUsers();
                  }}
                  disabled={usersLoading}
                >
                  {usersLoading ? "Loading users..." : "↻ Refresh Users"}
                </button>
              </div>

              {message && (
                <p className={error ? "error-message" : "success-message"} role={error ? "alert" : "status"}>
                  {message}
                </p>
              )}

              <label className="admin-users-search">
                Search users
                <input
                  type="search"
                  value={userSearch}
                  onChange={event => setUserSearch(event.target.value)}
                  placeholder="Search by name or email"
                />
              </label>

              <div className="table-wrap admin-users-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>User ID</th>
                      <th>Full Name</th>
                      <th>Email Address</th>
                      <th>Role</th>
                      <th>Account Status</th>
                      <th>Registration Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {usersLoading && (
                      <tr>
                        <td colSpan="7" className="admin-users-empty">
                          Loading registered users...
                        </td>
                      </tr>
                    )}
                    {!usersLoading && filteredUsers.map(account => {
                      const isSelf = Number(account.id) === Number(user.user_id);
                      const actionInProgress = userActionId === account.id;
                      return (
                        <tr key={account.id}>
                          <td>{account.id}</td>
                          <td>{account.name}</td>
                          <td>{account.email}</td>
                          <td>
                            <span className="admin-user-role">
                              {account.role === "admin" ? "Administrator" : "User"}
                            </span>
                          </td>
                          <td>
                            <span className={`admin-user-status${account.is_active ? " admin-user-status--active" : " admin-user-status--inactive"}`}>
                              {account.is_active ? "Active" : "Deactivated"}
                            </span>
                          </td>
                          <td>
                            {account.created_at
                              ? formatTrackingDate(account.created_at)
                              : "Not recorded"}
                          </td>
                          <td>
                            <div className="admin-user-actions">
                              <button
                                type="button"
                                className="admin-user-action"
                                onClick={() => viewUserDetails(account.id)}
                                disabled={userDetailsLoadingId === account.id}
                              >
                                {userDetailsLoadingId === account.id ? "Loading..." : "View"}
                              </button>
                              <button
                                type="button"
                                className="admin-user-action"
                                onClick={() => startEditingUser(account)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="admin-user-action"
                                onClick={() => changeUserStatus(account)}
                                disabled={actionInProgress || isSelf}
                                title={isSelf ? "You cannot deactivate your own account." : undefined}
                              >
                                {actionInProgress
                                  ? "Saving..."
                                  : account.is_active
                                    ? "Deactivate"
                                    : "Activate"}
                              </button>
                              <button
                                type="button"
                                className="admin-user-action admin-user-action--danger"
                                onClick={() => deleteUser(account)}
                                disabled={actionInProgress || isSelf}
                                title={isSelf ? "You cannot delete your own account." : undefined}
                              >
                                {actionInProgress ? "Saving..." : "Delete"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!usersLoading && filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan="7" className="admin-users-empty">
                          {users.length === 0
                            ? "No users available."
                            : "No users match your search."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {selectedUser && (
                <div
                  className="admin-user-dialog-backdrop"
                  onMouseDown={event => {
                    if (event.target === event.currentTarget) {
                      setSelectedUser(null);
                    }
                  }}
                >
                  <section
                    className="admin-user-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="admin-user-details-title"
                  >
                    <div className="admin-user-dialog-heading">
                      <h3 id="admin-user-details-title">User Details</h3>
                      <button
                        type="button"
                        className="admin-user-dialog-close"
                        onClick={() => setSelectedUser(null)}
                        aria-label="Close user details"
                      >
                        ×
                      </button>
                    </div>
                    <dl className="admin-user-details">
                      <div><dt>User ID</dt><dd>{selectedUser.id}</dd></div>
                      <div><dt>Full Name</dt><dd>{selectedUser.name}</dd></div>
                      <div><dt>Email Address</dt><dd>{selectedUser.email}</dd></div>
                      <div><dt>Role</dt><dd>{selectedUser.role === "admin" ? "Administrator" : "User"}</dd></div>
                      <div><dt>Account Status</dt><dd>{selectedUser.is_active ? "Active" : "Deactivated"}</dd></div>
                      <div>
                        <dt>Registration Date</dt>
                        <dd>{selectedUser.created_at
                          ? formatTrackingDate(selectedUser.created_at)
                          : "Not recorded"}</dd>
                      </div>
                      <div><dt>Route Selections</dt><dd>{selectedUser.route_selection_count}</dd></div>
                      <div><dt>Quotations</dt><dd>{selectedUser.quotation_count}</dd></div>
                      <div><dt>Shipments</dt><dd>{selectedUser.shipment_count}</dd></div>
                    </dl>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => startEditingUser(selectedUser)}
                    >
                      Edit User
                    </button>
                  </section>
                </div>
              )}

              {editingUser && (
                <div className="admin-user-dialog-backdrop">
                  <form
                    className="admin-user-dialog"
                    onSubmit={handleSaveUser}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="admin-user-edit-title"
                  >
                    <div className="admin-user-dialog-heading">
                      <h3 id="admin-user-edit-title">Edit User</h3>
                      <button
                        type="button"
                        className="admin-user-dialog-close"
                        onClick={() => {
                          setEditingUser(null);
                          setAdminUserForm(EMPTY_ADMIN_USER_FORM);
                        }}
                        aria-label="Close edit user form"
                        disabled={userSaving}
                      >
                        ×
                      </button>
                    </div>
                    <label className="admin-user-field">
                      Full Name
                      <input
                        type="text"
                        autoComplete="name"
                        value={adminUserForm.name}
                        onChange={event => setAdminUserForm(previous => ({
                          ...previous,
                          name: event.target.value
                        }))}
                        maxLength={150}
                        required
                      />
                    </label>
                    <label className="admin-user-field">
                      Email Address
                      <input
                        type="email"
                        autoComplete="email"
                        value={adminUserForm.email}
                        onChange={event => setAdminUserForm(previous => ({
                          ...previous,
                          email: event.target.value
                        }))}
                        required
                      />
                    </label>
                    <label className="admin-user-field">
                      User Role
                      <select
                        value={adminUserForm.role}
                        disabled={Number(editingUser.id) === Number(user.user_id)}
                        onChange={event => setAdminUserForm(previous => ({
                          ...previous,
                          role: event.target.value
                        }))}
                      >
                        <option value="user">User</option>
                        <option value="admin">Administrator</option>
                      </select>
                      {Number(editingUser.id) === Number(user.user_id) && (
                        <small>You cannot change your own administrator role.</small>
                      )}
                    </label>
                    <div className="admin-user-dialog-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => {
                          setEditingUser(null);
                          setAdminUserForm(EMPTY_ADMIN_USER_FORM);
                        }}
                        disabled={userSaving}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="main-btn"
                        disabled={userSaving}
                      >
                        {userSaving ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </section>
          )}

          {/* ADMIN SHIPMENT MANAGEMENT */}
          {page === "shipments" && isAdmin && (
            <div className="panel shipment-admin">
              <div className="shipment-section-header">
                <div>
                  <h2>Manage Shipments</h2>
                  <p>Update progress for shipments confirmed by customers.</p>
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={loadAdminShipments}
                  disabled={shipmentsLoading}
                >
                  {shipmentsLoading ? "Refreshing..." : "↻ Refresh"}
                </button>
              </div>

              {message && (
                <p className={error ? "error-message" : "success-message"}>
                  {message}
                </p>
              )}

              <div className="table-wrap">
                <table className="shipment-admin-table">
                  <thead>
                    <tr>
                      <th>Shipment ID</th>
                      <th>Customer</th>
                      <th>Origin</th>
                      <th>Destination</th>
                      <th>Est. Delivery</th>
                      <th>Current Status</th>
                      <th>Update Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminShipments.map(shipment => {
                      const currentIndex = SHIPMENT_STAGES.indexOf(
                        shipment.current_status
                      );
                      const selectedStatus = shipmentStatusDrafts[shipment.id]
                        || shipment.current_status;

                      return (
                        <tr key={shipment.id}>
                          <td><strong>{shipment.shipment_id}</strong></td>
                          <td>
                            {shipment.customer_name}
                            <small className="shipment-customer-email">
                              {shipment.customer_email}
                            </small>
                          </td>
                          <td>{formatPortName(shipment.origin)}</td>
                          <td>{formatPortName(shipment.destination)}</td>
                          <td>{formatTrackingDate(shipment.estimated_delivery_date)}</td>
                          <td>
                            <span className="shipment-status-badge">
                              {shipment.current_status}
                            </span>
                          </td>
                          <td>
                            <div className="shipment-admin-actions">
                              <select
                                aria-label={`Next status for ${shipment.shipment_id}`}
                                value={selectedStatus}
                                onChange={e => setShipmentStatusDrafts(previous => ({
                                  ...previous,
                                  [shipment.id]: e.target.value
                                }))}
                              >
                                {SHIPMENT_STAGES
                                  .slice(Math.max(0, currentIndex))
                                  .map(stage => (
                                    <option key={stage}>{stage}</option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                className="main-btn"
                                disabled={
                                  selectedStatus === shipment.current_status
                                  || shipmentProcessingId === shipment.id
                                }
                                onClick={() => handleUpdateShipmentStatus(shipment)}
                              >
                                {shipmentProcessingId === shipment.id
                                  ? "Updating..."
                                  : "Update"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {adminShipments.length === 0 && (
                      <tr>
                        <td colSpan={7} className="route-empty">
                          {shipmentsLoading
                            ? "Loading shipments..."
                            : error
                              ? "Unable to load shipments. Use Refresh to try again."
                            : "No customer-accepted shipments are available."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ADMIN PRICING MANAGEMENT */}
          {page === "pricing" && isAdmin && (
            <section className="panel pricing-manager">
              <div className="route-manager-heading pricing-manager-heading">
                <div>
                  <h2>Pricing Management</h2>
                  <p>
                    Manage route-wise pricing configurations used for shipment
                    quotations.
                  </p>
                </div>
                <div className="pricing-heading-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={loadAdminPricing}
                    disabled={pricingLoading}
                  >
                    {pricingLoading ? "Refreshing..." : "↻ Refresh"}
                  </button>
                  <button
                    type="button"
                    className="main-btn"
                    onClick={startNewPricing}
                    disabled={pricingLoading || pricingRoutes.length === 0}
                  >
                    + Add Pricing
                  </button>
                </div>
              </div>

              {message && (
                <p
                  className={error ? "error-message" : "success-message"}
                  role={error ? "alert" : "status"}
                  aria-live="polite"
                >
                  {message}
                </p>
              )}

              {pricingFormOpen && (
                <form
                  className="pricing-form"
                  onSubmit={handleSavePricing}
                  noValidate
                >
                  <div className="pricing-form-heading">
                    <div>
                      <span className="pricing-kicker">
                        {editingPricingRouteId
                          ? "UPDATE ROUTE PRICING"
                          : "NEW ROUTE PRICING"}
                      </span>
                      <h3>
                        {editingPricingRouteId
                          ? "Edit Route Pricing"
                          : "Add Route Pricing"}
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        setPricingFormOpen(false);
                        setEditingPricingRouteId(null);
                        setPricingForm(EMPTY_ROUTE_PRICING_FORM);
                      }}
                    >
                      Cancel
                    </button>
                  </div>

                  {editingPricingRouteId && (
                    <div className="pricing-current-values">
                      <span className="pricing-current-values-title">
                        Existing values
                      </span>
                      <div>
                        {ROUTE_PRICING_FIELDS.map(field => (
                          <p key={field.key}>
                            <span>{field.label}</span>
                            <strong>
                              {formatPricingValue(
                                pricingConfigurations.find(
                                  item => item.route_id === editingPricingRouteId
                                )?.[field.key],
                                field.unit
                              )}
                            </strong>
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pricing-form-grid">
                    <label>
                      Pricing ID
                      <input
                        type="text"
                        value={pricingForm.pricing_id}
                        onChange={event => setPricingForm({
                          ...pricingForm,
                          pricing_id: event.target.value
                        })}
                        maxLength={32}
                        placeholder="Enter Pricing ID (e.g. P701)"
                        readOnly={editingPricingRouteId !== null}
                        required
                      />
                    </label>
                    <label>
                      Route ID
                      <input
                        type="text"
                        value={pricingForm.route_id}
                        onChange={event => setPricingForm({
                          ...pricingForm,
                          route_id: event.target.value
                        })}
                        maxLength={40}
                        placeholder="Enter Route ID (e.g. R701)"
                        readOnly={editingPricingRouteId !== null}
                        required
                      />
                      {editingPricingRouteId && pricingRouteDetails.get(
                        editingPricingRouteId
                      ) && (
                        <small>
                          {formatPortName(pricingRouteDetails.get(editingPricingRouteId).origin)}
                          {" → "}
                          {formatPortName(pricingRouteDetails.get(editingPricingRouteId).destination)}
                        </small>
                      )}
                    </label>
                    {ROUTE_PRICING_FIELDS.map(field => (
                      <label key={field.key}>
                        {field.label} ({field.unit === "USD"
                          ? "USD"
                          : field.unit === "%"
                            ? "%"
                            : "multiplier"})
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={pricingForm[field.key]}
                          onChange={event => setPricingForm({
                            ...pricingForm,
                            [field.key]: event.target.value
                          })}
                          required
                        />
                      </label>
                    ))}
                  </div>

                  <button
                    type="submit"
                    className="main-btn"
                    disabled={pricingSaving}
                  >
                    {pricingSaving
                      ? "Saving..."
                      : editingPricingRouteId
                        ? "Save Changes"
                        : "Create Route Pricing"}
                  </button>
                </form>
              )}

              <div className="route-toolbar">
                <label className="route-search">
                  Search pricing
                  <input
                    type="search"
                    value={pricingSearch}
                    onChange={event => setPricingSearch(event.target.value)}
                    placeholder="Search by Pricing ID"
                  />
                </label>
                <label>
                  Route filter
                  <select
                    value={pricingRouteFilter}
                    onChange={event => setPricingRouteFilter(event.target.value)}
                  >
                    <option value="All">All routes</option>
                    {pricingConfigurations.map(configuration => (
                      <option
                        key={configuration.route_id}
                        value={configuration.route_id}
                      >
                        {configuration.route_id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="route-results-heading">
                <h3>Route pricing configurations</h3>
                <span>
                  {filteredPricingConfigurations.length} of{" "}
                  {pricingConfigurations.length} pricing configurations
                </span>
              </div>

              <div className="table-wrap pricing-table-wrap">
                <table className="route-table pricing-table route-pricing-table">
                  <thead>
                    <tr>
                      <th>Pricing ID</th>
                      <th>Route</th>
                      <th>Fuel Surcharge (USD)</th>
                      <th>Port Charge (USD)</th>
                      <th>Demand Factor</th>
                      <th>Risk Surcharge (USD)</th>
                      <th>Target Margin (%)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPricingConfigurations.map(configuration => {
                      const route = pricingRouteDetails.get(configuration.route_id);
                      return (
                        <tr key={configuration.route_id}>
                          <td>
                            <span className="pricing-route-badge">
                              {configuration.pricing_id || "—"}
                            </span>
                          </td>
                          <td className="pricing-route-cell">
                            <strong className="pricing-route-id">
                              {configuration.route_id}
                            </strong>
                            <small className="pricing-route-ports">
                              {route
                                ? `${formatPortName(route.origin)} → ${formatPortName(route.destination)}`
                                : "—"}
                            </small>
                          </td>
                          {ROUTE_PRICING_FIELDS.map(field => (
                            <td key={field.key}>
                              <strong className="pricing-value">
                                {formatPricingValue(
                                  configuration[field.key],
                                  field.unit
                                )}
                              </strong>
                            </td>
                          ))}
                          <td>
                            <div className="pricing-actions">
                              <button
                                type="button"
                                className="pricing-edit-btn"
                                onClick={() => startEditingPricing(configuration)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="pricing-delete-btn"
                                onClick={() => handleDeletePricing(configuration)}
                                disabled={
                                  pricingDeletingRouteId === configuration.route_id
                                }
                              >
                                {pricingDeletingRouteId === configuration.route_id
                                  ? "Deleting..."
                                  : "Delete"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPricingConfigurations.length === 0 && (
                      <tr>
                        <td colSpan={8} className="pricing-empty">
                          {pricingLoading
                            ? "Loading route pricing..."
                            : "No route pricing configurations match this filter."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <section className="pricing-history">
                <div className="pricing-table-heading">
                  <div>
                    <span className="pricing-kicker">AUDIT TRAIL</span>
                    <h3>Pricing History</h3>
                    <p>Changes are recorded with their values, timestamp, and administrator.</p>
                  </div>
                </div>
                <div className="table-wrap pricing-table-wrap">
                  <table className="pricing-table pricing-history-table">
                    <thead>
                      <tr>
                        <th>Component</th>
                        <th>Route</th>
                        <th>Action</th>
                        <th>Previous value</th>
                        <th>Updated value</th>
                        <th>Date & time</th>
                        <th>Admin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pricingHistory.map(item => (
                        <tr key={item.id}>
                          <td>{item.component_name}</td>
                          <td>{item.route_id || "Global fallback"}</td>
                          <td>
                            <span className={`pricing-history-action pricing-history-action--${item.action}`}>
                              {item.action}
                            </span>
                          </td>
                          <td>
                            {item.previous_value === null
                              ? "—"
                              : formatPricingValue(item.previous_value, item.unit)}
                          </td>
                          <td>
                            {item.updated_value === null
                              ? "—"
                              : formatPricingValue(item.updated_value, item.unit)}
                          </td>
                          <td>
                            {item.changed_at
                              ? new Date(
                                  item.changed_at.replace(" ", "T")
                                ).toLocaleString()
                              : "—"}
                          </td>
                          <td>{item.admin_name}</td>
                        </tr>
                      ))}
                      {pricingHistory.length === 0 && (
                        <tr>
                          <td colSpan={7} className="pricing-empty">
                            No pricing changes have been recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </section>
          )}

          {/* ADMIN ROUTES */}
          {page === "routes" && isAdmin && (
            <div className="panel route-manager">
              <div className="route-manager-heading">
                <div>
                  <h2>Manage Routes</h2>
                  <p>Maintain the routes used by customer route search and optimization.</p>
                </div>
                <button
                  type="button"
                  className="main-btn"
                  onClick={startNewRoute}
                >
                  + Add Route
                </button>
              </div>

              {message && (
                <p
                  className={error ? "error-message" : "success-message"}
                  role={error ? "alert" : "status"}
                  aria-live="polite"
                >
                  {message}
                </p>
              )}

              <div className="route-toolbar">
                <label className="route-search">
                  Search routes
                  <input
                    type="search"
                    value={routeSearch}
                    onChange={e => setRouteSearch(e.target.value)}
                    placeholder="Route ID, origin, or destination"
                  />
                </label>

                <label>
                  Service level
                  <select
                    value={routeServiceLevelFilter}
                    onChange={e => setRouteServiceLevelFilter(e.target.value)}
                  >
                    <option>All</option>
                    {routeServiceLevels.map(level => (
                      <option key={level}>{level}</option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={loadAdminRoutes}
                  disabled={routesLoading}
                >
                  {routesLoading ? "Refreshing..." : "Refresh"}
                </button>
              </div>

              {routeFormOpen && (
                <form
                  className="route-form"
                  onSubmit={handleSaveRoute}
                  noValidate
                >
                  <div className="route-form-heading">
                    <h3>{editingRouteId ? "Edit Route" : "Add New Route"}</h3>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        setRouteFormOpen(false);
                        setEditingRouteId(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="route-form-grid">
                    <label>
                      Route ID
                      <input
                        value={routeForm.route_id}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          route_id: e.target.value
                        })}
                        placeholder="For example, R305"
                        required
                        disabled={editingRouteId !== null}
                      />
                    </label>
                    <label>
                      Origin
                      <input
                        value={routeForm.origin}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          origin: e.target.value
                        })}
                        required
                      />
                    </label>
                    <label>
                      Destination
                      <input
                        value={routeForm.destination}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          destination: e.target.value
                        })}
                        required
                      />
                    </label>
                    <label>
                      Cargo Type
                      <select
                        value={routeForm.cargo_type}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          cargo_type: e.target.value
                        })}
                        required
                      >
                        <option value="">Select cargo type</option>
                        {routeCargoTypes.map(cargoType => (
                          <option key={cargoType} value={cargoType}>
                            {cargoType}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Service level
                      <select
                        value={routeForm.service_level}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          service_level: e.target.value
                        })}
                      >
                        {SERVICE_LEVELS.map(level => (
                          <option key={level} value={level}>{level}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Distance (NM)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={routeForm.distance_nm}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          distance_nm: e.target.value
                        })}
                        required
                      />
                    </label>
                    <label>
                      Transit time (days)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={routeForm.transit_days}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          transit_days: e.target.value
                        })}
                        required
                      />
                    </label>
                    <label>
                      Transshipments
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={routeForm.transshipments}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          transshipments: e.target.value
                        })}
                        required
                      />
                    </label>
                    <label>
                      Estimated freight (USD)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={routeForm.base_freight_usd}
                        onChange={e => setRouteForm({
                          ...routeForm,
                          base_freight_usd: e.target.value
                        })}
                        required
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="main-btn"
                    disabled={routeSaving}
                  >
                    {routeSaving
                      ? "Saving..."
                      : editingRouteId
                        ? "Save Changes"
                        : "Create Route"}
                  </button>
                </form>
              )}

              <div className="route-results-heading">
                <h3>Available shipping routes</h3>
                <span>
                  {filteredRoutes.length} of {routesData.length} routes
                </span>
              </div>

              <div className="table-wrap">
                <table className="route-table">
                  <thead>
                    <tr>
                      <th>Route ID</th>
                      <th>Origin</th>
                      <th>Destination</th>
                      <th>Cargo Type</th>
                      <th>Distance</th>
                      <th>Transit</th>
                      <th>Transfers</th>
                      <th>Service Level</th>
                      <th>Est. Freight</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoutes.map(route => (
                      <tr key={route.route_id}>
                        <td><strong>{route.route_id}</strong></td>
                        <td>{formatPortName(route.origin)}</td>
                        <td>{formatPortName(route.destination)}</td>
                        <td>{route.cargo_type}</td>
                        <td>{route.distance_nm.toLocaleString()} NM</td>
                        <td>{route.transit_days} days</td>
                        <td>{route.transshipments}</td>
                        <td><span className="route-type">{route.service_level}</span></td>
                        <td>USD {Number(route.base_freight_usd).toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2
                        })}</td>
                        <td>
                          <div className="route-actions">
                            <button
                              type="button"
                              className="edit-route-btn"
                              onClick={() => startEditingRoute(route)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="delete-route-btn"
                              onClick={() => handleDeleteRoute(route)}
                              disabled={routeDeletingId === route.route_id}
                            >
                              {routeDeletingId === route.route_id
                                ? "Deleting..."
                                : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                    {filteredRoutes.length === 0 && (
                      <tr>
                        <td colSpan={10} className="route-empty">
                          {routesLoading
                            ? "Loading routes..."
                            : routesData.length === 0
                              ? "No routes are available."
                              : "No routes match your search and filter."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </section>
      </div>
      {!isAdmin && page === "dashboard" && (
        <CustomerSupportChat
          apiUrl={API_URL}
          accessToken={customerAccessToken}
        />
      )}
    </main>
  );
}

export default App;


