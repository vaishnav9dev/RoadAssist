import { useCallback, useEffect, useMemo, useState } from "react";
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
  IconRefresh
} from "../components/Icons";
import { apiRequest, getApiUrl } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/mechanic.css";

function MechanicDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, refreshUser } = useAuth();

  const [activeTab, setActiveTab] = useState("active");
  const [requests, setRequests] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [authError, setAuthError] = useState(location.state?.authError || "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineReason, setDeclineReason] = useState("");

  const handleAuthError = useCallback(async (err, fallbackMessage) => {
    const message = err.message || fallbackMessage;
    setError(message);

    if (err.status === 401) {
      await logout();
      navigate("/login", {
        replace: true,
        state: { authError: message }
      });
    }
  }, [logout, navigate]);

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setAuthError("");
      setError("");
    }

    try {
      const [requestsResult] = await Promise.allSettled([
        apiRequest("/requests?scope=mechanic"),
        refreshUser()
      ]);

      if (requestsResult.status === "rejected") {
        await handleAuthError(requestsResult.reason, "Unable to load assigned jobs.");
        return;
      }

      if (!Array.isArray(requestsResult.value)) {
        setError("Unexpected response format from server.");
        return;
      }

      setRequests(requestsResult.value);
      setLoaded(true);
      if (isManualRefresh) {
        setError("");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [handleAuthError, refreshUser]);

  useEffect(() => {
    let active = true;

    const fetchInitial = async () => {
      if (!active) return;
      await loadData(false);
    };

    fetchInitial();

    const interval = setInterval(() => {
      if (active) {
        loadData(false);
      }
    }, 6000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadData]);

  const acceptJob = async (id) => {
    setBusyAction(`accept-${id}`);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/accept-request/${id}`, { method: "PUT" });
      setNotice(data.message || `Accepted Request #${id}.`);
      await loadData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to accept job.");
    } finally {
      setBusyAction("");
    }
  };

  const confirmDeclineJob = async () => {
    if (!declineTarget) return;
    const id = declineTarget.id;
    setBusyAction(`decline-${id}`);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/decline-request/${id}`, {
        method: "PUT",
        body: JSON.stringify({ reason: declineReason.trim() })
      });
      setDeclineTarget(null);
      setDeclineReason("");
      setNotice(data.message || `Declined Request #${id}. Returned to admin queue.`);
      await loadData(false);
    } catch (err) {
      setDeclineTarget(null);
      setDeclineReason("");
      await handleAuthError(err, "Unable to decline job.");
    } finally {
      setBusyAction("");
    }
  };

  const updateStatus = async (id, status) => {
    setBusyAction(`status-${id}`);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/update-status/${id}`, {
        method: "PUT",
        body: JSON.stringify({ status })
      });
      setNotice(data.message || `Request #${id} updated to ${status}.`);
      await loadData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to update job status.");
    } finally {
      setBusyAction("");
    }
  };

  const activeRequests = useMemo(
    () => requests.filter((r) => ["Assigned", "Accepted", "Repairing"].includes(r.status)),
    [requests]
  );

  const historyRequests = useMemo(
    () => requests.filter((r) => ["Completed", "Cancelled"].includes(r.status)),
    [requests]
  );

  const profile = user?.mechanicProfile || null;
  const isAvailable = profile ? profile.available !== false : activeRequests.length === 0;
  const shownRequests = activeTab === "active" ? activeRequests : historyRequests;

  const formatVehicle = (request) => {
    const parts = [request.vehicleType, request.vehicleBrand, request.vehicleModel].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : "Not specified";
  };

  return (
    <div className="ra-page">
      <Navbar />

      <main className="ra-main">
        <header className="ra-page-header">
          <div>
            <h1>Mechanic Dashboard</h1>
            <p className="ra-page-subtitle">
              {profile
                ? `${profile.fullName} · ${profile.workshopName} (${profile.specialization})`
                : user?.name
                ? `Signed in as ${user.name}`
                : "Manage your assigned roadside assistance jobs."}
            </p>
          </div>

          <div className="ra-header-actions">
            <StatusBadge
              label={isAvailable ? "Available for Jobs" : "On Active Job"}
              variant={isAvailable ? "available" : "busy"}
            />

            <button
              type="button"
              className="ra-btn ra-btn-secondary ra-btn-sm"
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
            >
              <IconRefresh size={15} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </header>

        <Alert variant="error">{authError}</Alert>
        <Alert variant="error">{error}</Alert>
        <Alert variant="success">{notice}</Alert>

        <section className="ra-mech-kpis" aria-label="Mechanic summary">
          <div className="ra-kpi-card">
            <span className="ra-kpi-label">Active Assigned</span>
            <span className="ra-kpi-value ra-tabular">
              {loaded ? activeRequests.length : "—"}
            </span>
          </div>
          <div className="ra-kpi-card">
            <span className="ra-kpi-label">Completed Jobs</span>
            <span className="ra-kpi-value ra-kpi-value-green ra-tabular">
              {loaded
                ? profile?.totalJobs ??
                  historyRequests.filter((r) => r.status === "Completed").length
                : "—"}
            </span>
          </div>
          <div className="ra-kpi-card">
            <span className="ra-kpi-label">Experience</span>
            <span className="ra-kpi-value ra-tabular">
              {profile ? `${profile.experience} yrs` : "—"}
            </span>
          </div>
        </section>

        <div className="ra-mech-toolbar">
          <div className="ra-tabs" role="tablist" aria-label="Job sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "active"}
              className={`ra-tab ${activeTab === "active" ? "ra-tab-active" : ""}`}
              onClick={() => setActiveTab("active")}
            >
              Active Jobs
              <span className="ra-tab-count">{activeRequests.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              className={`ra-tab ${activeTab === "history" ? "ra-tab-active" : ""}`}
              onClick={() => setActiveTab("history")}
            >
              Job History
              <span className="ra-tab-count">{historyRequests.length}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="ra-loading">
            <div className="ra-spinner" aria-hidden="true" />
            <p>Loading your assigned jobs...</p>
          </div>
        ) : !loaded && error ? (
          <div className="ra-empty" role="alert">
            <div className="ra-empty-icon">
              <IconInbox size={20} />
            </div>
            <h3>Unable to load jobs</h3>
            <p>{error}</p>
          </div>
        ) : shownRequests.length === 0 ? (
          <div className="ra-empty">
            <div className="ra-empty-icon">
              <IconInbox size={20} />
            </div>
            <h3>
              {activeTab === "active"
                ? "No active jobs assigned"
                : "No completed or past jobs yet"}
            </h3>
            <p>
              {activeTab === "active"
                ? "When an administrator assigns a roadside request to you, it will appear here."
                : "Completed and cancelled assignments will appear in your history."}
            </p>
          </div>
        ) : (
          <div className="ra-mech-grid">
            {shownRequests.map((request) => {
              const mapUrl = buildOpenStreetMapUrl({
                latitude: request.latitude,
                longitude: request.longitude,
                address: request.location
              });

              return (
                <article className="ra-mech-card" key={request.id}>
                  <div className="ra-mech-card-top">
                    <div>
                      <h2>{request.customerName}</h2>
                      <div className="ra-meta-row">
                        <span className="ra-mono">Request #{request.id}</span>
                        <span className="ra-meta-sep" aria-hidden="true">·</span>
                        <span>{request.problemType || "Roadside Assistance"}</span>
                        <span className="ra-meta-sep" aria-hidden="true">·</span>
                        <span>{request.priority || "Normal"} priority</span>
                      </div>
                    </div>
                    <StatusBadge label={request.status} />
                  </div>

                  <div className="ra-mech-details">
                    <div>
                      <span className="ra-kv-label">Customer Phone</span>
                      <a href={`tel:${request.phoneNumber}`} className="ra-link-inline">
                        <IconPhone size={13} />
                        {request.phoneNumber}
                      </a>
                    </div>
                    <div>
                      <span className="ra-kv-label">Registration No</span>
                      <span className="ra-kv-value ra-mono">{request.vehicleNumber}</span>
                    </div>
                    <div>
                      <span className="ra-kv-label">Vehicle</span>
                      <span className="ra-kv-value">{formatVehicle(request)}</span>
                    </div>
                    <div>
                      <span className="ra-kv-label">Preferred Time</span>
                      <span className="ra-kv-value">{request.serviceTime || "Immediately"}</span>
                    </div>
                    <div>
                      <span className="ra-kv-label">Requested At</span>
                      <span className="ra-kv-value ra-tabular">
                        {request.createdAt
                          ? new Date(request.createdAt).toLocaleString()
                          : "N/A"}
                      </span>
                    </div>
                    {request.completedAt && (
                      <div>
                        <span className="ra-kv-label">Completed At</span>
                        <span className="ra-kv-value ra-tabular">
                          {new Date(request.completedAt).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="ra-mech-desc">
                    <p>
                      <strong style={{ color: "var(--ra-text)" }}>Issue:</strong>{" "}
                      {request.problemDescription}
                    </p>
                    <p>
                      <strong style={{ color: "var(--ra-text)" }}>Location:</strong>{" "}
                      {request.location || "Not provided"}
                    </p>
                  </div>

                  {(mapUrl || (request.hasPhoto && request.photoUrl)) && (
                    <div className="ra-mech-links">
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ra-link-inline"
                        >
                          Open Location on Map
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

                  {activeTab === "active" && (
                    <div className="ra-mech-actions">
                      {request.status === "Assigned" && (
                        <>
                          <button
                            type="button"
                            className="ra-btn ra-btn-success"
                            onClick={() => acceptJob(request.id)}
                            disabled={
                              busyAction === `accept-${request.id}` ||
                              busyAction === `decline-${request.id}`
                            }
                          >
                            {busyAction === `accept-${request.id}`
                              ? "Accepting..."
                              : "Accept Job"}
                          </button>
                          <button
                            type="button"
                            className="ra-btn ra-btn-outline-danger"
                            onClick={() => {
                              setDeclineTarget(request);
                              setDeclineReason("");
                            }}
                            disabled={
                              busyAction === `accept-${request.id}` ||
                              busyAction === `decline-${request.id}`
                            }
                          >
                            Decline Job
                          </button>
                        </>
                      )}

                      {request.status === "Accepted" && (
                        <button
                          type="button"
                          className="ra-btn ra-btn-primary"
                          onClick={() => updateStatus(request.id, "Repairing")}
                          disabled={busyAction === `status-${request.id}`}
                        >
                          {busyAction === `status-${request.id}`
                            ? "Updating..."
                            : "Start Repair"}
                        </button>
                      )}

                      {request.status === "Repairing" && (
                        <button
                          type="button"
                          className="ra-btn ra-btn-success"
                          onClick={() => updateStatus(request.id, "Completed")}
                          disabled={busyAction === `status-${request.id}`}
                        >
                          {busyAction === `status-${request.id}`
                            ? "Completing..."
                            : "Complete Job"}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <ConfirmModal
          open={Boolean(declineTarget)}
          title={declineTarget ? `Decline Request #${declineTarget.id}?` : ""}
          titleId="decline-modal-title"
          onClose={() => {
            setDeclineTarget(null);
            setDeclineReason("");
          }}
          actions={
            <>
              <button
                type="button"
                className="ra-btn ra-btn-secondary"
                onClick={() => {
                  setDeclineTarget(null);
                  setDeclineReason("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ra-btn ra-btn-danger"
                onClick={confirmDeclineJob}
                disabled={declineTarget && busyAction === `decline-${declineTarget.id}`}
              >
                {declineTarget && busyAction === `decline-${declineTarget.id}`
                  ? "Declining..."
                  : "Confirm Decline"}
              </button>
            </>
          }
        >
          <p style={{ marginBottom: "12px" }}>
            Declining will mark you available again and return this request to
            the administrator queue for reassignment.
          </p>
          <div className="ra-field">
            <label className="ra-label" htmlFor="decline-reason">
              Optional Reason
            </label>
            <textarea
              id="decline-reason"
              className="ra-textarea"
              rows={3}
              placeholder="e.g., Currently out of required spare parts"
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
            />
          </div>
        </ConfirmModal>
      </main>
      <Footer />
    </div>
  );
}

export default MechanicDashboard;