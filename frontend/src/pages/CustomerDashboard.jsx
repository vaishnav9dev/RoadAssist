import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest, getApiUrl } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/customer.css";

const REQUEST_STEPS = ["Pending", "Assigned", "Accepted", "Repairing", "Completed"];

const getStatusClass = (status) => {
  switch (status) {
    case "Pending": return "pending-bg";
    case "Assigned": return "assigned-bg";
    case "Accepted": return "accepted-bg";
    case "Repairing": return "repairing-bg";
    case "Completed": return "completed-bg";
    case "Approved": return "completed-bg";
    case "Rejected": return "rejected-bg";
    case "Cancelled": return "rejected-bg";
    default: return "pending-bg";
  }
};

function CustomerDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, refreshUser } = useAuth();

  const [requests, setRequests] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(location.state?.authError || "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.successMessage || "");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancellingId, setCancellingId] = useState(null);

  const loadDashboardData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setAuthError("");
      setError("");
    }

    try {
      const [requestsResult, freshUserResult] = await Promise.allSettled([
        apiRequest("/requests"),
        refreshUser()
      ]);

      if (requestsResult.status === "rejected") {
        const err = requestsResult.reason;
        setError(err.message || "Unable to load your requests.");
        if (err.status === 401) {
          await logout();
          navigate("/login", {
            replace: true,
            state: { authError: err.message }
          });
        }
        return;
      }

      if (!Array.isArray(requestsResult.value)) {
        setError("Unexpected response from server.");
        return;
      }

      setRequests(requestsResult.value);
      setLoaded(true);

      if (isManualRefresh) {
        setError("");
      }

      if (freshUserResult.status === "fulfilled" && freshUserResult.value?.role === "mechanic") {
        navigate("/mechanic", { replace: true });
      }
    } finally {
      setLoading(false);
    }
  }, [logout, navigate, refreshUser]);

  useEffect(() => {
    let active = true;

    const fetchInitial = async () => {
      if (!active) return;
      await loadDashboardData(false);
    };

    fetchInitial();

    const interval = setInterval(() => {
      if (active) {
        loadDashboardData(false);
      }
    }, 6000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadDashboardData]);

  const confirmCancelRequest = async () => {
    if (!cancelTarget) return;
    const id = cancelTarget.id;
    setCancellingId(id);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/cancel-request/${id}`, {
        method: "PUT",
        body: JSON.stringify({ reason: cancelReason.trim() })
      });
      setCancelTarget(null);
      setCancelReason("");
      setNotice(data.message || `Request #${id} cancelled.`);
      await loadDashboardData(false);
    } catch (err) {
      setCancelTarget(null);
      setCancelReason("");
      setError(err.message || "Unable to cancel request.");
      if (err.status === 401) {
        await logout();
        navigate("/login", {
          replace: true,
          state: { authError: err.message }
        });
      }
    } finally {
      setCancellingId(null);
    }
  };

  const mechanicStatus = user?.mechanicStatus || null;
  const hasSubmittedApplication =
    mechanicStatus === "Pending" ||
    mechanicStatus === "Approved" ||
    mechanicStatus === "Rejected";

  const handleGoToRequest = () => {
    setNotice("");
    navigate("/request");
  };

  const handleGoToMechanicApplication = () => {
    if (hasSubmittedApplication) return;
    setNotice("");
    navigate("/become-mechanic");
  };

  const formatVehicleSummary = (request) => {
    const parts = [request.vehicleType, request.vehicleBrand, request.vehicleModel].filter(Boolean);
    return parts.length > 0 ? parts.join(" • ") : "Not specified";
  };

  return (
    <div className="customer-page">
      <Navbar />

      <main className="customer-container">
        <header className="customer-header">
          <div>
            <h1>Customer Dashboard</h1>
            <p className="customer-subtitle">
              {user?.name
                ? `Welcome back, ${user.name}${user.email ? ` (${user.email})` : ""}. Manage your roadside requests and partner application.`
                : "Manage your roadside requests and partner application."}
            </p>
          </div>

          <div className="customer-summary-pill">
            Total Requests: {loaded ? requests.length : "—"}
          </div>
        </header>

        {authError && (
          <div className="customer-alert customer-alert-error" role="alert">
            {authError}
          </div>
        )}

        {error && (
          <div className="customer-alert customer-alert-error" role="alert">
            {error}
          </div>
        )}

        {notice && (
          <div className="customer-alert customer-alert-success" role="status">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="customer-loading">
            <div className="customer-spinner" aria-hidden="true" />
            <p>Loading your dashboard...</p>
          </div>
        ) : (
          <>
            <section className="customer-actions-grid" aria-label="Quick actions">
              <article className="action-card action-card-assist">
                <div>
                  <div className="action-card-top">
                    <div className="action-icon action-icon-blue" aria-hidden="true">
                      <svg
                        width="26"
                        height="26"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z" />
                        <path d="M12 8v4" />
                        <path d="M12 16h.01" />
                      </svg>
                    </div>
                    <div>
                      <h2>Request Roadside Assistance</h2>
                      <p>
                        Flat tire, dead battery, fuel shortage, EV charging, or towing? Submit your vehicle details and location for fast help.
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="action-btn action-btn-primary"
                  onClick={handleGoToRequest}
                >
                  Request Assistance
                </button>
              </article>

              <article className="action-card action-card-mechanic">
                <div>
                  <div className="action-card-top">
                    <div className="action-icon action-icon-green" aria-hidden="true">
                      <svg
                        width="26"
                        height="26"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                      </svg>
                    </div>
                    <div>
                      <h2>Become a Mechanic</h2>
                      <p>
                        Join the RoadAssist network to receive roadside repair jobs once verified by an administrator.
                      </p>
                    </div>
                  </div>

                  {hasSubmittedApplication && (
                    <div className="application-status-box" style={{ marginTop: "16px" }}>
                      <div className="application-status-row">
                        <span className="application-status-label">
                          Application Status
                        </span>
                        <span className={`status-badge ${getStatusClass(mechanicStatus)}`}>
                          {mechanicStatus}
                        </span>
                      </div>

                      {mechanicStatus === "Pending" && (
                        <p className="application-status-note">
                          Your application is currently under review by an administrator.
                        </p>
                      )}

                      {mechanicStatus === "Approved" && (
                        <p className="application-status-note">
                          Your mechanic application has been approved. Sign in with your mechanic access to manage assigned jobs.
                        </p>
                      )}

                      {mechanicStatus === "Rejected" && (
                        <p className="application-status-note">
                          Your previous application was rejected. Each account can submit one mechanic application under current MVP rules.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="action-btn action-btn-success"
                  onClick={handleGoToMechanicApplication}
                  disabled={hasSubmittedApplication}
                >
                  {mechanicStatus === "Pending" && "Application Pending Review"}
                  {mechanicStatus === "Approved" && "Application Approved"}
                  {mechanicStatus === "Rejected" && "Reapplication Unavailable"}
                  {!hasSubmittedApplication && "Apply as a Mechanic"}
                </button>
              </article>
            </section>

            <section aria-label="Request history">
              <div className="history-section-header">
                <h2>Your Request History</h2>
                <span className="history-count">
                  {loaded ? `${requests.length} ${requests.length === 1 ? "request" : "requests"}` : ""}
                </span>
              </div>

              {!loaded && error ? (
                <div className="empty-state-card" role="alert">
                  <h3>Unable to load your requests</h3>
                  <p>{error}</p>
                  <button
                    type="button"
                    className="action-btn action-btn-primary"
                    onClick={() => loadDashboardData(true)}
                  >
                    Try Again
                  </button>
                </div>
              ) : loaded && requests.length === 0 ? (
                <div className="empty-state-card">
                  <h3>No assistance requests yet</h3>
                  <p>
                    When you submit a roadside assistance request, you can track its status, assigned mechanic, and repair progress right here.
                  </p>
                  <button
                    type="button"
                    className="action-btn action-btn-primary"
                    onClick={handleGoToRequest}
                  >
                    Submit Your First Request
                  </button>
                </div>
              ) : (
                <div className="requests-grid">
                  {requests.map((request) => {
                    const currentStepIndex = REQUEST_STEPS.indexOf(request.status);
                    const canCancel = request.status === "Pending" || request.status === "Assigned";
                    const mapUrl = buildOpenStreetMapUrl({
                      latitude: request.latitude,
                      longitude: request.longitude,
                      address: request.location
                    });

                    return (
                      <article className="customer-card" key={request.id}>
                        <div className="request-header">
                          <h3>{request.problemType || "Roadside Assistance"}</h3>
                          <span className="request-id">
                            Request #{request.id}
                          </span>
                        </div>

                        <div className="request-details">
                          <p><strong>Vehicle:</strong> {formatVehicleSummary(request)}</p>
                          <p><strong>Vehicle No:</strong> {request.vehicleNumber || "Not provided"}</p>
                          <p><strong>Priority:</strong> {request.priority || "Normal"}</p>
                          <p><strong>Location:</strong> {request.location || "Not provided"}</p>
                        </div>

                        <p>
                          <strong>Description:</strong>{" "}
                          {request.problemDescription || "No details provided"}
                        </p>

                        <p>
                          <strong>Requested At:</strong>{" "}
                          {request.createdAt
                            ? new Date(request.createdAt).toLocaleString()
                            : "Not available"}
                        </p>

                        {request.completedAt && (
                          <p>
                            <strong>Completed At:</strong>{" "}
                            {new Date(request.completedAt).toLocaleString()}
                          </p>
                        )}

                        {request.status === "Pending" && request.lastDeclinedAt && (
                          <div className="customer-alert customer-alert-error" style={{ margin: "10px 0", padding: "10px 12px", fontSize: "13px" }}>
                            The previously assigned mechanic could not accept this job. Your request is back in the admin queue for reassignment.
                          </div>
                        )}

                        {request.status === "Cancelled" && (
                          <div className="customer-alert customer-alert-error" style={{ margin: "10px 0", padding: "10px 12px", fontSize: "13px" }}>
                            Cancelled{request.cancellationReason ? `: ${request.cancellationReason}` : "."}
                          </div>
                        )}

                        {(mapUrl || (request.hasPhoto && request.photoUrl)) && (
                          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "8px" }}>
                            {mapUrl && (
                              <a
                                href={mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: "13px", fontWeight: 600, color: "#1d4ed8" }}
                              >
                                Open on Map
                              </a>
                            )}
                            {request.hasPhoto && request.photoUrl && (
                              <a
                                href={getApiUrl(request.photoUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: "13px", fontWeight: 600, color: "#1d4ed8" }}
                              >
                                View Vehicle Photo
                              </a>
                            )}
                          </div>
                        )}

                        {request.status !== "Cancelled" && (
                          <div className="progress-container" aria-label="Request progress">
                            {REQUEST_STEPS.map((step, stepIndex) => (
                              <span
                                key={step}
                                className={`progress ${
                                  currentStepIndex >= stepIndex ? "completed-step" : ""
                                }`}
                              >
                                {step}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="request-footer">
                          <div>
                            <p>
                              <strong>Assigned Mechanic:</strong>{" "}
                              {request.assignedMechanicName || "Awaiting assignment"}
                            </p>
                            {request.assignedMechanicName && (
                              <p style={{ fontSize: "13px", color: "#475569" }}>
                                {request.assignedMechanicWorkshop || "Workshop"}
                                {request.assignedMechanicSpecialization
                                  ? ` • ${request.assignedMechanicSpecialization}`
                                  : ""}
                                {request.assignedMechanicPhone && (
                                  <>
                                    {" • "}
                                    <a href={`tel:${request.assignedMechanicPhone}`}>
                                      {request.assignedMechanicPhone}
                                    </a>
                                  </>
                                )}
                              </p>
                            )}
                          </div>
                          <span className={`status-badge ${getStatusClass(request.status)}`}>
                            {request.status}
                          </span>
                        </div>

                        {canCancel && (
                          <div style={{ marginTop: "12px" }}>
                            <button
                              type="button"
                              className="action-btn"
                              style={{ background: "#fee2e2", color: "#b91c1c" }}
                              onClick={() => {
                                setCancelTarget(request);
                                setCancelReason("");
                              }}
                              disabled={cancellingId === request.id}
                            >
                              {cancellingId === request.id ? "Cancelling..." : "Cancel Request"}
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {cancelTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-req-title"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              display: "grid",
              placeItems: "center",
              padding: "20px",
              zIndex: 2000
            }}
          >
            <div className="customer-card" style={{ maxWidth: "460px", width: "100%" }}>
              <h3 id="cancel-req-title" style={{ color: "#1e3a8a", marginBottom: "8px" }}>
                Cancel Request #{cancelTarget.id}?
              </h3>
              <p style={{ color: "#475569", marginBottom: "12px" }}>
                If a mechanic was assigned, they will be released back to available status.
              </p>
              <textarea
                rows={3}
                placeholder="Optional cancellation reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                style={{ width: "100%", padding: "10px", borderRadius: "10px", border: "1px solid #cbd5e1", marginBottom: "14px" }}
              />
              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="action-btn"
                  style={{ width: "auto", background: "#e2e8f0", color: "#1e293b" }}
                  onClick={() => {
                    setCancelTarget(null);
                    setCancelReason("");
                  }}
                >
                  Keep Request
                </button>
                <button
                  type="button"
                  className="action-btn"
                  style={{ width: "auto", background: "#dc2626", color: "white" }}
                  onClick={confirmCancelRequest}
                  disabled={cancellingId === cancelTarget.id}
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default CustomerDashboard;
