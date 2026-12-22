import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest, getApiUrl } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/mechanic.css";

const getStatusBadgeClass = (status) => {
  switch (status) {
    case "Assigned": return "mech-badge-assigned";
    case "Accepted": return "mech-badge-accepted";
    case "Repairing": return "mech-badge-repairing";
    case "Completed": return "mech-badge-completed";
    case "Cancelled": return "mech-badge-cancelled";
    default: return "mech-badge-pending";
  }
};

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
        apiRequest("/requests"),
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
    return parts.length > 0 ? parts.join(" • ") : "Not specified";
  };

  return (
    <div className="mech-page">
      <Navbar />

      <main className="mech-container">
        <header className="mech-header">
          <div>
            <h1>Mechanic Dashboard</h1>
            <p className="mech-subtitle">
              {profile
                ? `${profile.fullName} • ${profile.workshopName} (${profile.specialization})`
                : user?.name
                ? `Signed in as ${user.name}`
                : "Manage your assigned roadside assistance jobs."}
            </p>
          </div>

          <div className="mech-header-actions">
            <span
              className={`mech-availability-pill ${
                isAvailable ? "mech-avail-yes" : "mech-avail-busy"
              }`}
            >
              {isAvailable ? "Available for Jobs" : "On Active Job"}
            </span>

            <button
              type="button"
              className="mech-btn mech-btn-secondary"
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </header>

        {authError && (
          <div className="mech-alert mech-alert-error" role="alert">
            {authError}
          </div>
        )}

        {error && (
          <div className="mech-alert mech-alert-error" role="alert">
            {error}
          </div>
        )}

        {notice && (
          <div className="mech-alert mech-alert-success" role="status">
            {notice}
          </div>
        )}

        <section className="mech-kpis" aria-label="Mechanic summary">
          <div className="mech-kpi-card">
            <h3>Active Assigned</h3>
            <div className="mech-kpi-val">{loaded ? activeRequests.length : "—"}</div>
          </div>
          <div className="mech-kpi-card">
            <h3>Completed Jobs</h3>
            <div className="mech-kpi-val">
              {loaded ? (profile?.totalJobs ?? historyRequests.filter((r) => r.status === "Completed").length) : "—"}
            </div>
          </div>
          <div className="mech-kpi-card">
            <h3>Experience</h3>
            <div className="mech-kpi-val">
              {profile ? `${profile.experience} yrs` : "—"}
            </div>
          </div>
        </section>

        <div className="mech-tabs" role="tablist" aria-label="Job sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "active"}
            className={`mech-tab ${activeTab === "active" ? "mech-tab-active" : ""}`}
            onClick={() => setActiveTab("active")}
          >
            Active Jobs ({activeRequests.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            className={`mech-tab ${activeTab === "history" ? "mech-tab-active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            Job History ({historyRequests.length})
          </button>
        </div>

        {loading ? (
          <div className="mech-state-card">
            <p>Loading your assigned jobs...</p>
          </div>
        ) : !loaded && error ? (
          <div className="mech-state-card" role="alert">
            <h3>Unable to load jobs</h3>
            <p>{error}</p>
          </div>
        ) : shownRequests.length === 0 ? (
          <div className="mech-state-card">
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
          <div className="mech-grid">
            {shownRequests.map((request) => {
              const mapUrl = buildOpenStreetMapUrl({
                latitude: request.latitude,
                longitude: request.longitude,
                address: request.location
              });

              return (
                <article className="mech-card" key={request.id}>
                  <div className="mech-card-top">
                    <div>
                      <h2>
                        Request #{request.id} — {request.customerName}
                      </h2>
                      <p className="mech-card-meta">
                        {request.problemType || "Roadside Assistance"} • Priority: {request.priority || "Normal"}
                      </p>
                    </div>
                    <span className={`mech-badge ${getStatusBadgeClass(request.status)}`}>
                      {request.status}
                    </span>
                  </div>

                  <div className="mech-detail-grid">
                    <p>
                      <strong>Customer Phone:</strong>{" "}
                      <a href={`tel:${request.phoneNumber}`}>{request.phoneNumber}</a>
                    </p>
                    <p><strong>Vehicle:</strong> {formatVehicle(request)}</p>
                    <p><strong>Vehicle No:</strong> {request.vehicleNumber}</p>
                    <p><strong>Service Time:</strong> {request.serviceTime || "Immediately"}</p>
                    <p>
                      <strong>Requested At:</strong>{" "}
                      {request.createdAt ? new Date(request.createdAt).toLocaleString() : "N/A"}
                    </p>
                    {request.completedAt && (
                      <p>
                        <strong>Completed At:</strong>{" "}
                        {new Date(request.completedAt).toLocaleString()}
                      </p>
                    )}
                  </div>

                  <div className="mech-desc-box">
                    <p><strong>Description:</strong> {request.problemDescription}</p>
                    <p style={{ marginTop: "6px" }}>
                      <strong>Location:</strong> {request.location || "Not provided"}
                    </p>
                  </div>

                  <div className="mech-links">
                    {mapUrl && (
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mech-link-btn"
                      >
                        Open Location on Map
                      </a>
                    )}
                    {request.hasPhoto && request.photoUrl && (
                      <a
                        href={getApiUrl(request.photoUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mech-link-btn"
                      >
                        View Vehicle Photo
                      </a>
                    )}
                  </div>

                  {activeTab === "active" && (
                    <div className="mech-actions">
                      {request.status === "Assigned" && (
                        <>
                          <button
                            type="button"
                            className="mech-btn mech-btn-success"
                            onClick={() => acceptJob(request.id)}
                            disabled={busyAction === `accept-${request.id}` || busyAction === `decline-${request.id}`}
                          >
                            {busyAction === `accept-${request.id}` ? "Accepting..." : "Accept Job"}
                          </button>
                          <button
                            type="button"
                            className="mech-btn mech-btn-danger"
                            onClick={() => {
                              setDeclineTarget(request);
                              setDeclineReason("");
                            }}
                            disabled={busyAction === `accept-${request.id}` || busyAction === `decline-${request.id}`}
                          >
                            Decline Job
                          </button>
                        </>
                      )}

                      {request.status === "Accepted" && (
                        <button
                          type="button"
                          className="mech-btn mech-btn-primary"
                          onClick={() => updateStatus(request.id, "Repairing")}
                          disabled={busyAction === `status-${request.id}`}
                        >
                          {busyAction === `status-${request.id}` ? "Updating..." : "Start Repair"}
                        </button>
                      )}

                      {request.status === "Repairing" && (
                        <button
                          type="button"
                          className="mech-btn mech-btn-success"
                          onClick={() => updateStatus(request.id, "Completed")}
                          disabled={busyAction === `status-${request.id}`}
                        >
                          {busyAction === `status-${request.id}` ? "Completing..." : "Complete Job"}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {declineTarget && (
          <div
            className="mech-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="decline-modal-title"
          >
            <div className="mech-modal">
              <h3 id="decline-modal-title">Decline Request #{declineTarget.id}?</h3>
              <p>
                Declining will mark you available again and return this request to the administrator queue for reassignment.
              </p>
              <label htmlFor="decline-reason">Optional Reason</label>
              <textarea
                id="decline-reason"
                rows={3}
                placeholder="e.g., Currently out of required spare parts"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
              />
              <div className="mech-modal-actions">
                <button
                  type="button"
                  className="mech-btn mech-btn-secondary"
                  onClick={() => {
                    setDeclineTarget(null);
                    setDeclineReason("");
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="mech-btn mech-btn-danger"
                  onClick={confirmDeclineJob}
                  disabled={busyAction === `decline-${declineTarget.id}`}
                >
                  {busyAction === `decline-${declineTarget.id}` ? "Declining..." : "Confirm Decline"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default MechanicDashboard;