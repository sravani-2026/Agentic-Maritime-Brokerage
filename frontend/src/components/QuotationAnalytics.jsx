import { useEffect, useMemo, useState } from "react";
import { formatPortName } from "../ports.js";
import "./QuotationAnalytics.css";

const STATUS_OPTIONS = ["All", "Approved", "Rejected", "Pending"];

const STATUS_COLORS = {
  Approved: "#3d8065",
  Rejected: "#bc6262",
  Pending: "#c7963f"
};

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatCurrency(value) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD"
      }).format(amount)
    : "—";
}

function formatCreatedDate(value) {
  if (!value) return "—";
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
      });
}

export default function QuotationAnalytics({ apiUrl, adminToken }) {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [reportType, setReportType] = useState("monthly");
  const [downloadingReport, setDownloadingReport] = useState("");
  const [downloadError, setDownloadError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchAnalytics() {
      const [year, month] = selectedMonth.split("-");

      try {
        const response = await fetch(
          `${apiUrl}/admin/quotation-analytics?month=${month}&year=${year}`,
          {
            headers: {
              Authorization: `Bearer ${adminToken}`
            }
          }
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.detail || "Unable to load quotation analytics.");
        }
        if (
          !data.status_counts
          || !Array.isArray(data.cargo_type_counts)
          || !data.cargo_type_data_quality
          || !Number.isInteger(data.cargo_type_data_quality.invalid)
          || !Array.isArray(data.quotations)
        ) {
          throw new Error("Quotation analytics data is incomplete.");
        }

        if (active) {
          setAnalytics(data);
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setAnalytics(null);
          setError(requestError.message || "Unable to load quotation analytics.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchAnalytics();
    return () => {
      active = false;
    };
  }, [adminToken, apiUrl, selectedMonth]);

  const filteredQuotations = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return (analytics?.quotations || []).filter(quotation => {
      const matchesStatus = statusFilter === "All"
        || quotation.status === statusFilter;
      const matchesSearch = [
        quotation.id,
        quotation.customer_name,
        quotation.origin,
        quotation.destination,
        quotation.cargo_type,
        quotation.service_level
      ].some(value => String(value || "")
        .toLowerCase()
        .includes(normalizedSearch));

      return matchesStatus && matchesSearch;
    });
  }, [analytics, search, statusFilter]);

  const counts = analytics?.status_counts || {
    total: 0,
    approved: 0,
    rejected: 0,
    pending: 0
  };
  const percentages = analytics?.status_percentages || {
    approved: 0,
    rejected: 0,
    pending: 0
  };
  const cargoDataQuality = analytics?.cargo_type_data_quality || { invalid: 0 };
  const cargoDemand = useMemo(
    () => [...(analytics?.cargo_type_counts || [])].sort((a, b) => (
      Number(b.count) - Number(a.count)
      || String(a.cargo_type).localeCompare(String(b.cargo_type))
    )),
    [analytics]
  );
  const maxCargoCount = Math.max(
    0,
    ...cargoDemand.map(cargo => Number(cargo.count) || 0)
  );
  const cargoTickStep = Math.max(1, Math.ceil(maxCargoCount / 4));
  const cargoAxisMaximum = maxCargoCount
    ? Math.ceil(maxCargoCount / cargoTickStep) * cargoTickStep
    : 0;
  const cargoAxisTicks = cargoAxisMaximum
    ? Array.from(
        { length: cargoAxisMaximum / cargoTickStep + 1 },
        (_, index) => cargoAxisMaximum - index * cargoTickStep
      )
    : [0];
  const approvedEnd = percentages.approved;
  const rejectedEnd = approvedEnd + percentages.rejected;
  const donutStyle = counts.total
    ? {
        background: `conic-gradient(
          ${STATUS_COLORS.Approved} 0% ${approvedEnd}%,
          ${STATUS_COLORS.Rejected} ${approvedEnd}% ${rejectedEnd}%,
          ${STATUS_COLORS.Pending} ${rejectedEnd}% 100%
        )`
      }
    : undefined;
  const monthLabel = selectedMonth
    ? new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric"
      })
    : "";

  function handleMonthChange(event) {
    if (!event.target.value) return;
    setSelectedMonth(event.target.value);
    setAnalytics(null);
    setLoading(true);
    setError("");
  }

  async function downloadReport(format) {
    if (!adminToken) {
      setDownloadError("Please sign in again to download reports.");
      return;
    }

    setDownloadingReport(format);
    setDownloadError("");
    try {
      const query = new URLSearchParams({ format });
      if (reportType !== "complete") {
        const [year, month] = selectedMonth.split("-");
        query.set("month", month);
        query.set("year", year);
      }
      const response = await fetch(
        `${apiUrl}/admin/quotation-reports/${reportType}/download?${query}`,
        {
          headers: {
            Authorization: `Bearer ${adminToken}`
          }
        }
      );
      if (!response.ok) {
        let detail = "Unable to download quotation report.";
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
      const filename = response.headers
        .get("Content-Disposition")
        ?.match(/filename="?([^";]+)"?/i)?.[1];
      link.href = url;
      link.download = filename
        || `${reportType}-quotation-report.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setDownloadError(
        requestError.message || "Unable to download quotation report."
      );
    } finally {
      setDownloadingReport("");
    }
  }

  return (
    <section className="quotation-analytics panel" aria-labelledby="quotation-analytics-title">
      <div className="quotation-analytics__heading">
        <div>
          <span className="quotation-analytics__eyebrow">ADMIN REPORTING</span>
          <h2 id="quotation-analytics-title">Quotation Analytics</h2>
          <p>Quotation activity and status for the selected calendar month.</p>
        </div>
        <label className="quotation-analytics__month">
          Month and year
          <input
            type="month"
            value={selectedMonth}
            onChange={handleMonthChange}
            aria-label="Select quotation analytics month and year"
          />
        </label>
      </div>

      <div className="quotation-analytics__downloads">
        <div>
          <h3>Download reports</h3>
          <p>
            Monthly and status reports use the selected month. The complete
            report includes all quotations.
          </p>
        </div>
        <div className="quotation-analytics__download-controls">
          <label>
            Report type
            <select
              value={reportType}
              onChange={event => setReportType(event.target.value)}
              disabled={Boolean(downloadingReport)}
            >
              <option value="monthly">Monthly quotation report</option>
              <option value="status">Quotation status report</option>
              <option value="complete">Complete quotation report</option>
            </select>
          </label>
          {["pdf", "csv", "xlsx"].map(format => (
            <button
              type="button"
              className="quotation-analytics__download-button"
              key={format}
              disabled={Boolean(downloadingReport)}
              onClick={() => downloadReport(format)}
            >
              {downloadingReport === format
                ? "Preparing..."
                : `Download ${format === "xlsx" ? "Excel" : format.toUpperCase()}`}
            </button>
          ))}
        </div>
      </div>
      {downloadError && (
        <p className="quotation-analytics__error" role="alert">
          {downloadError}
        </p>
      )}

      {loading && (
        <p className="quotation-analytics__notice" role="status">
          Loading quotation analytics...
        </p>
      )}
      {!loading && error && (
        <p className="quotation-analytics__error" role="alert">{error}</p>
      )}

      {!loading && !error && analytics && (
        <>
          <div className="quotation-analytics__summary">
            {[
              ["Total Quotations Generated", counts.total, "total"],
              ["Approved Quotations", counts.approved, "approved"],
              ["Rejected Quotations", counts.rejected, "rejected"],
              ["Pending Quotations", counts.pending, "pending"]
            ].map(([label, count, status]) => (
              <article
                className={`quotation-analytics__summary-card quotation-analytics__summary-card--${status}`}
                key={status}
              >
                <span>{label}</span>
                <strong>{count}</strong>
                <small>{monthLabel}</small>
              </article>
            ))}
          </div>

          <div className="quotation-analytics__charts">
            <section className="quotation-analytics__chart-card">
              <div className="quotation-analytics__chart-heading">
                <div>
                  <h3>Customer Demand by Cargo Type</h3>
                  <p>Quotation requests by cargo type in {monthLabel}</p>
                </div>
                <strong>{counts.total} quotations</strong>
              </div>
              <div className="quotation-analytics__demand-chart">
                <div className="quotation-analytics__demand-y-axis">
                  <span className="quotation-analytics__demand-axis-title">
                    Number of Quotations
                  </span>
                  <div className="quotation-analytics__demand-axis-ticks">
                    {cargoAxisTicks.map((tick, index) => (
                      <span key={`${index}-${tick}`}>{tick}</span>
                    ))}
                  </div>
                </div>
                <div className="quotation-analytics__demand-chart-area">
                  <div
                    className="quotation-analytics__demand-plot"
                    style={{ "--cargo-count": Math.max(cargoDemand.length, 1) }}
                    role="img"
                    aria-label={`Customer quotation demand by cargo type in ${monthLabel}`}
                  >
                    {cargoAxisTicks.map((tick, index) => (
                      <span
                        className="quotation-analytics__demand-gridline"
                        key={`grid-${index}`}
                        style={{
                          top: cargoAxisTicks.length > 1
                            ? `${24 + index / (cargoAxisTicks.length - 1) * 216}px`
                            : "240px"
                        }}
                        aria-hidden="true"
                      />
                    ))}
                    {cargoDemand.map(cargo => {
                      const count = Number(cargo.count) || 0;
                      const height = cargoAxisMaximum
                        ? count / cargoAxisMaximum * 100
                        : 0;
                      return (
                        <div
                          className="quotation-analytics__demand-column"
                          key={cargo.cargo_type}
                          title={`${cargo.cargo_type}: ${count} quotations`}
                          aria-label={`${cargo.cargo_type}: ${count} quotations`}
                        >
                          <div className="quotation-analytics__demand-bar-area">
                            <span
                              className="quotation-analytics__demand-count"
                              style={{
                                bottom: `calc(${height}% + 4px)`,
                                "--bar-height": `${height}%`
                              }}
                            >
                              {count}
                            </span>
                            <span
                              className="quotation-analytics__demand-bar"
                              style={{ height: `${height}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {cargoDemand.length === 0 && (
                      <p className="quotation-analytics__demand-empty">
                        No quotations for this month.
                      </p>
                    )}
                  </div>
                  <div
                    className="quotation-analytics__demand-labels"
                    style={{ "--cargo-count": Math.max(cargoDemand.length, 1) }}
                  >
                    {cargoDemand.map(cargo => (
                      <span
                        className="quotation-analytics__demand-label"
                        key={cargo.cargo_type}
                      >
                        {cargo.cargo_type}
                      </span>
                    ))}
                  </div>
                  <span className="quotation-analytics__demand-x-axis-title">
                    Cargo Type
                  </span>
                </div>
              </div>
              {cargoDataQuality.invalid > 0 && (
                <p className="quotation-analytics__cargo-data-quality" role="status">
                  <strong>Data quality:</strong>
                  <span>
                    Unsupported cargo type: {cargoDataQuality.invalid}
                  </span>
                </p>
              )}
            </section>

            <div className="quotation-analytics__side-stack">
              <section className="quotation-analytics__chart-card quotation-analytics__status-card">
                <div className="quotation-analytics__chart-heading">
                  <div>
                    <h3>Quotation Status Distribution</h3>
                    <p>Current admin decision status</p>
                  </div>
                </div>
                <div className="quotation-analytics__distribution">
                  <div
                    className="quotation-analytics__donut"
                    style={donutStyle}
                    role="img"
                    aria-label={`Status distribution for ${counts.total} quotations`}
                  >
                    <span>
                      <strong>{counts.total}</strong>
                      <small>quotations</small>
                    </span>
                  </div>
                  <ul className="quotation-analytics__legend">
                    {["Approved", "Rejected", "Pending"].map(status => {
                      const key = status.toLowerCase();
                      return (
                        <li key={status}>
                          <span
                            className={`quotation-analytics__legend-dot quotation-analytics__legend-dot--${key}`}
                            aria-hidden="true"
                          />
                          <span>{status}</span>
                          <strong>{counts[key]}</strong>
                          <small>{Number(percentages[key] || 0).toFixed(2)}%</small>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </section>

              <section className="quotation-analytics__approval">
                <h3>Quotation Approval Analysis</h3>
                <div className="quotation-analytics__approval-metrics">
                  {["Approved", "Rejected", "Pending"].map(status => {
                    const key = status.toLowerCase();
                    return (
                      <div key={status}>
                        <span>{status}</span>
                        <strong>{Number(percentages[key] || 0).toFixed(2)}%</strong>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          <section className="quotation-analytics__records">
            <div className="quotation-analytics__records-heading">
              <div>
                <h3>Quotation Summary</h3>
                <p>{filteredQuotations.length} of {analytics.quotations.length} quotations</p>
              </div>
              <div className="quotation-analytics__filters">
                <label>
                  Search quotations
                  <input
                    type="search"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Customer, port, cargo, or ID"
                  />
                </label>
                <label>
                  Status
                  <select
                    value={statusFilter}
                    onChange={event => setStatusFilter(event.target.value)}
                  >
                    {STATUS_OPTIONS.map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="quotation-analytics__table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Quotation ID</th>
                    <th>Customer Name</th>
                    <th>Origin</th>
                    <th>Destination</th>
                    <th>Cargo Type</th>
                    <th>Service Level</th>
                    <th>Containers</th>
                    <th>Quotation Amount</th>
                    <th>Status</th>
                    <th>Created Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQuotations.map(quotation => (
                    <tr key={quotation.id}>
                      <td>#{quotation.id}</td>
                      <td>{quotation.customer_name || "—"}</td>
                      <td>{formatPortName(quotation.origin)}</td>
                      <td>{formatPortName(quotation.destination)}</td>
                      <td>{quotation.cargo_type || "—"}</td>
                      <td>{quotation.service_level || "—"}</td>
                      <td>{quotation.containers}</td>
                      <td>{formatCurrency(quotation.quotation_amount)}</td>
                      <td>
                        <span className={`quotation-analytics__status quotation-analytics__status--${String(quotation.status).toLowerCase()}`}>
                          {quotation.status}
                        </span>
                      </td>
                      <td>{formatCreatedDate(quotation.created_at)}</td>
                    </tr>
                  ))}
                  {filteredQuotations.length === 0 && (
                    <tr>
                      <td colSpan="10" className="quotation-analytics__empty">
                        {analytics.quotations.length === 0
                          ? "No quotations were generated in this month."
                          : "No quotations match the current search and status filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
