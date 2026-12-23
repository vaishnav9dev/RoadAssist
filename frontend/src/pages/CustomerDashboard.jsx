import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import StatusBadge from "../components/StatusBadge";
import ConfirmModal from "../components/ConfirmModal";
import {
  IconCamera,
  IconExternalLink,
  IconInbox,
  IconPhone,
  IconShield,
  IconWrench
} from "../components/Icons";
import { apiRequest, getApiUrl } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/customer.css";

const REQUEST_STEPS = ["Pending", "Assigned", "Accepted", "Repairing", "Completed"];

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
      const [requestsResult] = await Promise.allSettled([
        apiRequest("/requests?scope=customer"),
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
  const isApprovedMechanic = Boolean(user?.isMechanic);
  const hasSubmittedApplication =
    mechanicStatus === "Pending" ||
    mechanicStatus === "Approved" ||
    mechanicStatus === "Rejected";

  const handleGoToRequest = () => {
    setNotice("");
    navigate("/request");
  };

  const handleGoToMechanicApplication = () => {
    if (isApprovedMechanic) {
      setNotice("");
      navigate("/mechanic");
      return;
    }
    if (hasSubmittedApplication) return;
    setNotice("");
    navigate("/become-mechanic");
  };

  const formatVehicleSummary = (request) => {
    const parts = [request.vehicleType, request.vehicleBrand, request.vehicleModel].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : "Not specified";
  };

  return (
    <div className="ra-page">
      <Navbar />

      <main className="ra-main">
        <header className="ra-page-header">
          <div>
            <h1>Customer Dashboard</h1>
            <p className="ra-page-subtitle">
              {user?.name
                ? `Welcome back, ${user.name}${user.email ? ` (${user.email})` : ""}. Manage your roadside requests and partner application.`
                : "Manage your roadside requests and partner application."}
            </p>
          </div>

          <div className="ra-customer-summary">
            <span className="ra-customer-summary-label">Total Requests</span>
            <span className="ra-customer-summary-val ra-tabular">
              {loaded ? requests.length : "—"}
            </span>
          </div>
        </header>

        <Alert variant="error">{authError}</Alert>
        <Alert variant="error">{error}</Alert>
        <Alert variant="success">{notice}</Alert>

        {loading ? (
          <div className="ra-loading">
            <div className="ra-spinner" aria-hidden="true" />
            <p>Loading your dashboard...</p>
          </div>
        ) : (
          <>
            <section className="ra-actions-grid" aria-label="Quick actions">
              <article className="ra-action-card">
                <div className="ra-action-head">
                  <div className="ra-action-icon ra-action-icon-navy" aria-hidden="true">
                    <IconShield size={22} />
                  </div>
                  <div>
                    <h2>Request Roadside Assistance</h2>
                    <p>
                      Flat tire, dead battery, fuel shortage, EV charging, or
                      towing? Submit your vehicle details and location for fast
                      dispatch.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className="ra-btn ra-btn-primary ra-btn-full"
                  onClick={handleGoToRequest}
                >
                  Request Assistance
                </button>
              </article>

              <article className="ra-action-card">
                <div>
                  <div className="ra-action-head">
                    <div className="ra-action-icon ra-action-icon-green" aria-hidden="true">
                      <IconWrench size={22} />
                    </div>
                    <div>
                      <h2>Become a Mechanic</h2>
                      <p>
                        Join the RoadAssist network to receive roadside repair
                        jobs once verified by an administrator.
                      </p>
                    </div>
                  </div>

                  {hasSubmittedApplication && (
                    <div className="ra-app-status-strip">
                      <div className="ra-app-status-row">
                        <span className="ra-app-status-label">Application Status</span>
                        <StatusBadge label={mechanicStatus} />
                      </div>

                      {mechanicStatus === "Pending" && (
                        <p className="ra-app-status-note">
                          Your application is currently under review by an administrator.
                        </p>
                      )}

                      {mechanicStatus === "Approved" && (
                        <p className="ra-app-status-note">
                          Your mechanic access is active. Keep using RoadAssist
                          as a customer or switch to the Mechanic Dashboard to
                          manage assigned jobs.
                        </p>
                      )}

                      {mechanicStatus === "Rejected" && (
                        <p className="ra-app-status-note">
                          Your previous application was rejected. Each account
                          can submit one mechanic application under current MVP
                          rules.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="ra-btn ra-btn-success ra-btn-full"
                  onClick={handleGoToMechanicApplication}
                  disabled={hasSubmittedApplication && !isApprovedMechanic}
                >
                  {mechanicStatus === "Pending" && "Application Pending Review"}
                  {isApprovedMechanic && "Open Mechanic Dashboard"}
                  {mechanicStatus === "Approved" && !isApprovedMechanic && "Application Approved"}
                  {mechanicStatus === "Rejected" && "Reapplication Unavailable"}
                  {!hasSubmittedApplication && "Apply as a Mechanic"}
                </button>
              </article>
            </section>

            <section aria-label="Request history">
              <div className="ra-section-bar">
                <h2>Your Request History</h2>
                <span className="ra-section-count ra-tabular">
                  {loaded
                    ? `${requests.length} ${requests.length === 1 ? "request" : "requests"}`
                    : ""}
                </span>
              </div>

              {!loaded && error ? (
                <div className="ra-empty" role="alert">
                  <div className="ra-empty-icon">
                    <IconInbox size={20} />
                  </div>
                  <h3>Unable to load your requests</h3>
                  <p>{error}</p>
                  <button
                    type="button"
                    className="ra-btn ra-btn-primary"
                    onClick={() => loadDashboardData(true)}
                  >
                    Try Again
                  </button>
                </div>
              ) : loaded && requests.length === 0 ? (
                <div className="ra-empty">
                  <div className="ra-empty-icon">
                    <IconInbox size={20} />
                  </div>
                  <h3>No assistance requests yet</h3>
                  <p>
                    When you submit a roadside assistance request, you can track
                    its status, assigned mechanic, and repair progress right here.
                  </p>
                  <button
                    type="button"
                    className="ra-btn ra-btn-primary"
                    onClick={handleGoToRequest}
                  >
                    Submit Your First Request
                  </button>
                </div>
              ) : (
                <div className="ra-requests-grid">
                  {requests.map((request) => {
                    const currentStepIndex = REQUEST_STEPS.indexOf(request.status);
                    const canCancel =
                      request.status === "Pending" || request.status === "Assigned";
                    const mapUrl = buildOpenStreetMapUrl({
                      latitude: request.latitude,
                      longitude: request.longitude,
                      address: request.location
                    });

                    return (
                      <article className="ra-req-card" key={request.id}>
                        <div className="ra-req-top">
                          <div>
                            <h3 className="ra-req-title">
                              {request.problemType || "Roadside Assistance"}
                            </h3>
                            <div className="ra-meta-row">
                              <span className="ra-mono">Request #{request.id}</span>
                              <span className="ra-meta-sep" aria-hidden="true">·</span>
                              <span>
                                {request.createdAt
                                  ? new Date(request.createdAt).toLocaleString()
                                  : "Not available"}
                              </span>
                            </div>
                          </div>
                          <StatusBadge label={request.status} />
                        </div>

                        {request.status !== "Cancelled" && (
                          <div className="ra-stepper" aria-label="Request progress">
                            {REQUEST_STEPS.map((step, stepIndex) => {
                              const isCompleted =
                                currentStepIndex > stepIndex ||
                                (request.status === "Completed" && stepIndex === REQUEST_STEPS.length - 1);
                              const isCurrent =
                                currentStepIndex === stepIndex && request.status !== "Completed";
                              const stateClass = isCompleted
                                ? "ra-step-done"
                                : isCurrent
                                ? "ra-step-current"
                                : "";

                              return (
                                <div className={`ra-step ${stateClass}`} key={step}>
                                  <span className="ra-step-node" aria-hidden="true">
                                    {isCompleted ? "✓" : stepIndex + 1}
                                  </span>
                                  <span className="ra-step-label">{step}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="ra-req-details">
                          <div>
                            <span className="ra-kv-label">Vehicle</span>
                            <span className="ra-kv-value">{formatVehicleSummary(request)}</span>
                          </div>
                          <div>
                            <span className="ra-kv-label">Registration No</span>
                            <span className="ra-kv-value ra-mono">
                              {request.vehicleNumber || "Not provided"}
                            </span>
                          </div>
                          <div>
                            <span className="ra-kv-label">Priority</span>
                            <span className="ra-kv-value">{request.priority || "Normal"}</span>
                          </div>
                          <div>
                            <span className="ra-kv-label">Location</span>
                            <span className="ra-kv-value">
                              {request.location || "Not provided"}
                            </span>
                          </div>
                        </div>

                        <p className="ra-req-desc">
                          {request.problemDescription || "No additional details provided."}
                        </p>

                        {request.completedAt && (
                          <div className="ra-meta-row">
                            <span>
                              Completed {new Date(request.completedAt).toLocaleString()}
                            </span>
                          </div>
                        )}

                        {request.status === "Pending" && request.lastDeclinedAt && (
                          <Alert variant="warning">
                            The previously assigned mechanic could not accept this
                            job. Your request is back in the admin queue for
                            reassignment.
                          </Alert>
                        )}

                        {request.status === "Cancelled" && (
                          <Alert variant="error">
                            Cancelled
                            {request.cancellationReason
                              ? `: ${request.cancellationReason}`
                              : "."}
                          </Alert>
                        )}

                        {(mapUrl || (request.hasPhoto && request.photoUrl)) && (
                          <div className="ra-req-links">
                            {mapUrl && (
                              <a
                                href={mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ra-link-inline"
                              >
                                Open on Map
                                <IconExternalLink size={13} />
                              </a>
                            )}
                            {request.hasPhoto && request.photoUrl && (
                              <a
                                href={getApiUrl(request.photoUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ra-link-inline"
                              >
                                <IconCamera size={14} />
                                View Vehicle Photo
                              </a>
                            )}
                          </div>
                        )}

                        <div className="ra-req-footer">
                          <div className="ra-assigned-summary">
                            <span className="ra-kv-label">Assigned Mechanic</span>
                            <strong>
                              {request.assignedMechanicName || "Awaiting assignment"}
                            </strong>
                            {request.assignedMechanicName && (
                              <div className="ra-meta-row">
                                <span>{request.assignedMechanicWorkshop || "Workshop"}</span>
                                {request.assignedMechanicSpecialization && (
                                  <>
                                    <span className="ra-meta-sep" aria-hidden="true">·</span>
                                    <span>{request.assignedMechanicSpecialization}</span>
                                  </>
                                )}
                                {request.assignedMechanicPhone && (
                                  <>
                                    <span className="ra-meta-sep" aria-hidden="true">·</span>
                                    <a
                                      href={`tel:${request.assignedMechanicPhone}`}
                                      className="ra-link-inline"
                                    >
                                      <IconPhone size={13} />
                                      {request.assignedMechanicPhone}
                                    </a>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {canCancel && (
                            <button
                              type="button"
                              className="ra-btn ra-btn-outline-danger ra-btn-sm"
                              onClick={() => {
                                setCancelTarget(request);
                                setCancelReason("");
                              }}
                              disabled={cancellingId === request.id}
                            >
                              {cancellingId === request.id
                                ? "Cancelling..."
                                : "Cancel Request"}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        <ConfirmModal
          open={Boolean(cancelTarget)}
          title={cancelTarget ? `Cancel Request #${cancelTarget.id}?` : ""}
          titleId="cancel-req-title"
          onClose={() => {
            setCancelTarget(null);
            setCancelReason("");
          }}
          actions={
            <>
              <button
                type="button"
                className="ra-btn ra-btn-secondary"
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason("");
                }}
              >
                Keep Request
              </button>
              <button
                type="button"
                className="ra-btn ra-btn-danger"
                onClick={confirmCancelRequest}
                disabled={cancelTarget && cancellingId === cancelTarget.id}
              >
                Confirm Cancel
              </button>
            </>
          }
        >
          <p style={{ marginBottom: "12px" }}>
            If a mechanic was assigned, they will be released back to available
            status.
          </p>
          <div className="ra-field">
            <label className="ra-label" htmlFor="cust-cancel-reason">
              Optional reason
            </label>
            <textarea
              id="cust-cancel-reason"
              className="ra-textarea"
              rows={3}
              placeholder="e.g., Issue resolved on my own"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </ConfirmModal>
      </main>
      <Footer />
    </div>
  );
}

export default CustomerDashboard;
