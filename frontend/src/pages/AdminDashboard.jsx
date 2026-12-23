import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import StatusBadge from "../components/StatusBadge";
import ConfirmModal from "../components/ConfirmModal";
import {
  IconCamera,
  IconCards,
  IconExternalLink,
  IconInbox,
  IconRefresh,
  IconSearch,
  IconTable
} from "../components/Icons";
import { apiRequest, getApiUrl } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/admin.css";

const REQUEST_FILTERS = ["All", "Pending", "Assigned", "Accepted", "Repairing", "Completed", "Cancelled"];
const APPLICATION_FILTERS = ["All", "Pending", "Approved", "Rejected"];
const ACTIVE_STATUSES = new Set(["Assigned", "Accepted", "Repairing"]);
const DIRECTORY_CATEGORIES = [
  "Mechanic Workshop",
  "Fuel Station",
  "EV Charging",
  "Towing Provider",
  "Battery Support"
];

function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState("requests");
  const [requestsView, setRequestsView] = useState("cards");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState([]);
  const [applications, setApplications] = useState([]);
  const [approvedMechanics, setApprovedMechanics] = useState([]);
  const [directoryEntries, setDirectoryEntries] = useState([]);
  const [loadedDatasets, setLoadedDatasets] = useState({
    requests: false,
    applications: false,
    approvedMechanics: false,
    directory: false
  });
  const [loadErrors, setLoadErrors] = useState({
    requests: "",
    applications: "",
    approvedMechanics: "",
    directory: ""
  });
  const [selectedMechanic, setSelectedMechanic] = useState({});
  const [search, setSearch] = useState("");
  const [requestFilter, setRequestFilter] = useState("All");
  const [applicationFilter, setApplicationFilter] = useState("All");
  const [busyAction, setBusyAction] = useState("");
  const [authError, setAuthError] = useState(location.state?.authError || "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [directoryForm, setDirectoryForm] = useState({
    id: null,
    name: "",
    category: "Mechanic Workshop",
    address: "",
    phone: "",
    hours: "",
    description: "",
    latitude: "",
    longitude: "",
    isDemo: false,
    active: true
  });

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

  const loadDashboardData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setAuthError("");
      setError("");
    }

    const endpoints = [
      { key: "requests", label: "customer requests", url: "/requests", setter: setRequests },
      { key: "applications", label: "mechanic applications", url: "/mechanic-applications", setter: setApplications },
      { key: "approvedMechanics", label: "approved mechanics", url: "/approved-mechanics", setter: setApprovedMechanics },
      { key: "directory", label: "service directory", url: "/admin/directory", setter: setDirectoryEntries }
    ];

    try {
      const results = await Promise.allSettled(
        endpoints.map((endpoint) => apiRequest(endpoint.url))
      );

      const unauthorizedResult = results.find(
        (result) => result.status === "rejected" && result.reason?.status === 401
      );
      if (unauthorizedResult) {
        await handleAuthError(
          unauthorizedResult.reason,
          "Session expired. Please log in again."
        );
        return;
      }

      const nextErrors = {
        requests: "",
        applications: "",
        approvedMechanics: "",
        directory: ""
      };
      const loadedFlags = {};

      results.forEach((result, index) => {
        const { key, label, setter } = endpoints[index];

        if (result.status === "fulfilled") {
          if (Array.isArray(result.value)) {
            setter(result.value);
            loadedFlags[key] = true;
          } else {
            nextErrors[key] = `Unexpected response format for ${label}.`;
          }
        } else {
          nextErrors[key] = result.reason?.message || `Unable to load ${label}.`;
        }
      });

      if (Object.keys(loadedFlags).length > 0) {
        setLoadedDatasets((prev) => ({ ...prev, ...loadedFlags }));
      }
      setLoadErrors(nextErrors);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [handleAuthError]);

  useEffect(() => {
    let active = true;

    const fetchInitial = async () => {
      if (!active) return;
      await loadDashboardData(false);
    };

    fetchInitial();

    return () => {
      active = false;
    };
  }, [loadDashboardData]);

  const approveMechanic = async (id) => {
    setBusyAction(`approve-${id}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/approve-mechanic/${id}`, { method: "PUT" });
      setNotice(data.message || "Mechanic approved successfully.");
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to approve mechanic application.");
    } finally {
      setBusyAction("");
    }
  };

  const rejectMechanic = async (id) => {
    setBusyAction(`reject-${id}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/reject-mechanic/${id}`, { method: "PUT" });
      setNotice(data.message || "Mechanic application rejected.");
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to reject mechanic application.");
    } finally {
      setBusyAction("");
    }
  };

  const assignMechanic = async (requestId) => {
    const mechanicId = Number(selectedMechanic[requestId]);

    if (!Number.isInteger(mechanicId) || mechanicId <= 0) {
      setError("Please select an available mechanic before assigning.");
      return;
    }

    const chosenMechanic = approvedMechanics.find((m) => m.id === mechanicId);
    if (!chosenMechanic || chosenMechanic.available === false) {
      setError("Selected mechanic is currently unavailable.");
      return;
    }

    setBusyAction(`assign-${requestId}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/assign-request/${requestId}`, {
        method: "PUT",
        body: JSON.stringify({ mechanicId })
      });

      setSelectedMechanic((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });

      setNotice(data.message || "Mechanic assigned successfully.");
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to assign mechanic.");
    } finally {
      setBusyAction("");
    }
  };

  const confirmDeleteRequest = async () => {
    if (!deleteTarget) return;

    const targetId = deleteTarget.id;
    setBusyAction(`delete-${targetId}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/delete-request/${targetId}`, { method: "DELETE" });
      setDeleteTarget(null);
      setNotice(data.message || `Request #${targetId} deleted.`);
      await loadDashboardData(false);
    } catch (err) {
      setDeleteTarget(null);
      await handleAuthError(err, "Unable to delete request.");
    } finally {
      setBusyAction("");
    }
  };

  const confirmCancelRequest = async () => {
    if (!cancelTarget) return;
    const targetId = cancelTarget.id;
    setBusyAction(`cancel-${targetId}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/cancel-request/${targetId}`, {
        method: "PUT",
        body: JSON.stringify({ reason: cancelReason.trim() })
      });
      setCancelTarget(null);
      setCancelReason("");
      setNotice(data.message || `Request #${targetId} cancelled.`);
      await loadDashboardData(false);
    } catch (err) {
      setCancelTarget(null);
      setCancelReason("");
      await handleAuthError(err, "Unable to cancel request.");
    } finally {
      setBusyAction("");
    }
  };

  const resetDirectoryForm = () => {
    setDirectoryForm({
      id: null,
      name: "",
      category: "Mechanic Workshop",
      address: "",
      phone: "",
      hours: "",
      description: "",
      latitude: "",
      longitude: "",
      isDemo: false,
      active: true
    });
  };

  const handleSaveDirectoryEntry = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusyAction("save-directory");

    const payload = {
      name: directoryForm.name.trim(),
      category: directoryForm.category,
      address: directoryForm.address.trim(),
      phone: directoryForm.phone.trim(),
      hours: directoryForm.hours.trim(),
      description: directoryForm.description.trim(),
      latitude: directoryForm.latitude !== "" ? Number(directoryForm.latitude) : null,
      longitude: directoryForm.longitude !== "" ? Number(directoryForm.longitude) : null,
      isDemo: directoryForm.isDemo,
      active: directoryForm.active
    };

    try {
      const isEditing = Boolean(directoryForm.id);
      const data = await apiRequest(
        isEditing ? `/admin/directory/${directoryForm.id}` : "/admin/directory",
        {
          method: isEditing ? "PUT" : "POST",
          body: JSON.stringify(payload)
        }
      );
      setNotice(data.message || (isEditing ? "Directory entry updated." : "Directory entry created."));
      resetDirectoryForm();
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to save directory entry.");
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteDirectoryEntry = async (id) => {
    setError("");
    setNotice("");
    setBusyAction(`del-dir-${id}`);
    try {
      const data = await apiRequest(`/admin/directory/${id}`, { method: "DELETE" });
      setNotice(data.message || "Directory entry deleted.");
      if (directoryForm.id === id) {
        resetDirectoryForm();
      }
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to delete directory entry.");
    } finally {
      setBusyAction("");
    }
  };

  const approvedMechanicById = useMemo(() => {
    const map = new Map();
    for (const mechanic of approvedMechanics) {
      map.set(mechanic.id, mechanic);
    }
    return map;
  }, [approvedMechanics]);

  const availableMechanics = useMemo(() => {
    return approvedMechanics.filter((mechanic) => mechanic.available !== false);
  }, [approvedMechanics]);

  const stats = useMemo(() => ({
    totalRequests: requests.length,
    pendingRequests: requests.filter((r) => r.status === "Pending").length,
    activeRequests: requests.filter((r) => ACTIVE_STATUSES.has(r.status)).length,
    completedRequests: requests.filter((r) => r.status === "Completed").length,
    pendingApplications: applications.filter((a) => a.status === "Pending").length,
    availableMechanics: availableMechanics.length
  }), [requests, applications, availableMechanics]);

  const combinedLoadError = useMemo(() => {
    const messages = Object.values(loadErrors).filter(Boolean);
    return messages.length > 0 ? messages.join(" ") : "";
  }, [loadErrors]);

  const filteredRequests = useMemo(() => {
    const query = search.trim().toLowerCase();

    return requests.filter((request) => {
      if (requestFilter !== "All" && request.status !== requestFilter) {
        return false;
      }

      if (!query) return true;

      const brandAndModel = [request.vehicleBrand, request.vehicleModel]
        .filter(Boolean)
        .join(" ");

      const searchableValues = [
        request.id,
        request.customerName,
        request.phoneNumber,
        request.vehicleNumber,
        request.vehicleBrand,
        request.vehicleModel,
        brandAndModel,
        request.problemType,
        request.problemDescription,
        request.assignedMechanicName,
        request.location
      ];

      return searchableValues.some((value) =>
        String(value ?? "").toLowerCase().includes(query)
      );
    });
  }, [requests, requestFilter, search]);

  const filteredApplications = useMemo(() => {
    return applications.filter((application) => {
      if (applicationFilter !== "All" && application.status !== applicationFilter) {
        return false;
      }
      return true;
    });
  }, [applications, applicationFilter]);

  const formatVehicle = (request) => {
    const parts = [request.vehicleType, request.vehicleBrand, request.vehicleModel]
      .filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : "Not specified";
  };

  return (
    <div className="ra-page">
      <Navbar />

      <main className="ra-main">
        <header className="ra-page-header">
          <div>
            <h1>Admin Dashboard</h1>
            <p className="ra-page-subtitle">
              {user?.name
                ? `Signed in as ${user.name}. Coordinate customer requests, mechanic applications, and service directory listings.`
                : "Coordinate customer requests, mechanic applications, and service directory listings."}
            </p>
          </div>

          <button
            type="button"
            className="ra-btn ra-btn-secondary ra-btn-sm"
            onClick={() => loadDashboardData(true)}
            disabled={loading || refreshing}
          >
            <IconRefresh size={15} />
            {refreshing ? "Refreshing..." : "Refresh Data"}
          </button>
        </header>

        <Alert variant="error">{authError}</Alert>
        <Alert variant="error">{error}</Alert>
        {combinedLoadError && combinedLoadError !== error && (
          <Alert variant="error">{combinedLoadError}</Alert>
        )}
        <Alert variant="success">{notice}</Alert>

        {loading ? (
          <div className="ra-loading">
            <div className="ra-spinner" aria-hidden="true" />
            <p>Loading admin dashboard...</p>
          </div>
        ) : (
          <>
            <section className="ra-admin-kpis" aria-label="Platform summary">
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Total Requests</span>
                <span className="ra-kpi-value ra-tabular">
                  {loadedDatasets.requests ? stats.totalRequests : "—"}
                </span>
              </div>
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Awaiting Assignment</span>
                <span className="ra-kpi-value ra-kpi-value-amber ra-tabular">
                  {loadedDatasets.requests ? stats.pendingRequests : "—"}
                </span>
              </div>
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Active Jobs</span>
                <span className="ra-kpi-value ra-tabular">
                  {loadedDatasets.requests ? stats.activeRequests : "—"}
                </span>
              </div>
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Completed</span>
                <span className="ra-kpi-value ra-kpi-value-green ra-tabular">
                  {loadedDatasets.requests ? stats.completedRequests : "—"}
                </span>
              </div>
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Pending Applications</span>
                <span className="ra-kpi-value ra-kpi-value-amber ra-tabular">
                  {loadedDatasets.applications ? stats.pendingApplications : "—"}
                </span>
              </div>
              <div className="ra-kpi-card">
                <span className="ra-kpi-label">Available Mechanics</span>
                <span className="ra-kpi-value ra-kpi-value-green ra-tabular">
                  {loadedDatasets.approvedMechanics ? stats.availableMechanics : "—"}
                </span>
              </div>
            </section>

            <div className="ra-admin-tabs-row">
              <div className="ra-tabs" role="tablist" aria-label="Admin sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "requests"}
                  className={`ra-tab ${activeTab === "requests" ? "ra-tab-active" : ""}`}
                  onClick={() => setActiveTab("requests")}
                >
                  Customer Requests
                  <span className="ra-tab-count">{requests.length}</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "applications"}
                  className={`ra-tab ${activeTab === "applications" ? "ra-tab-active" : ""}`}
                  onClick={() => setActiveTab("applications")}
                >
                  Mechanic Applications
                  <span
                    className={`ra-tab-count ${
                      stats.pendingApplications > 0 && activeTab !== "applications"
                        ? "ra-tab-count-alert"
                        : ""
                    }`}
                  >
                    {applications.length}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "directory"}
                  className={`ra-tab ${activeTab === "directory" ? "ra-tab-active" : ""}`}
                  onClick={() => setActiveTab("directory")}
                >
                  Service Directory
                  <span className="ra-tab-count">{directoryEntries.length}</span>
                </button>
              </div>

              {activeTab === "requests" && (
                <div className="ra-view-toggle" role="group" aria-label="Request view mode">
                  <button
                    type="button"
                    className={`ra-view-btn ${requestsView === "cards" ? "ra-view-btn-active" : ""}`}
                    onClick={() => setRequestsView("cards")}
                  >
                    <IconCards size={14} />
                    Cards
                  </button>
                  <button
                    type="button"
                    className={`ra-view-btn ${requestsView === "table" ? "ra-view-btn-active" : ""}`}
                    onClick={() => setRequestsView("table")}
                  >
                    <IconTable size={14} />
                    Table
                  </button>
                </div>
              )}
            </div>

            {activeTab === "requests" && (
              <section role="tabpanel" aria-label="Customer requests">
                <div className="ra-admin-toolbar">
                  <div className="ra-admin-search">
                    <span className="ra-search-icon">
                      <IconSearch size={16} />
                    </span>
                    <input
                      className="ra-input ra-search-input"
                      type="text"
                      placeholder="Search by customer, ID, phone, vehicle, problem, or location..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>

                  <div className="ra-tabs" aria-label="Filter requests by status">
                    {REQUEST_FILTERS.map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        className={`ra-tab ${requestFilter === filter ? "ra-tab-active" : ""}`}
                        onClick={() => setRequestFilter(filter)}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {!loadedDatasets.requests && loadErrors.requests ? (
                  <div className="ra-empty" role="alert">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>Unable to load customer requests</h3>
                    <p>{loadErrors.requests}</p>
                  </div>
                ) : loadedDatasets.requests && filteredRequests.length === 0 ? (
                  <div className="ra-empty">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>No customer requests found</h3>
                    <p>
                      {requests.length === 0
                        ? "Customer roadside assistance requests will appear here as soon as they are submitted."
                        : "Try clearing your search or selecting a different status filter."}
                    </p>
                  </div>
                ) : requestsView === "table" ? (
                  <div className="ra-table-wrap">
                    <table className="ra-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Customer</th>
                          <th>Issue &amp; Vehicle</th>
                          <th>Priority</th>
                          <th>Status</th>
                          <th>Assignment</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRequests.map((request) => {
                          const isPending = request.status === "Pending";
                          const chosenMechanicId = selectedMechanic[request.id] || "";
                          const chosenMechanic = chosenMechanicId
                            ? approvedMechanicById.get(Number(chosenMechanicId))
                            : null;
                          const canAssign =
                            isPending &&
                            chosenMechanic &&
                            chosenMechanic.available !== false &&
                            busyAction !== `assign-${request.id}`;

                          return (
                            <tr key={request.id}>
                              <td className="ra-mono">#{request.id}</td>
                              <td>
                                <strong>{request.customerName}</strong>
                                <div className="ra-admin-hint">{request.phoneNumber || "N/A"}</div>
                              </td>
                              <td>
                                <div>{request.problemType || "Roadside Assistance"}</div>
                                <div className="ra-admin-hint ra-mono">{request.vehicleNumber || "N/A"}</div>
                              </td>
                              <td>
                                <StatusBadge label={request.priority || "Normal"} />
                              </td>
                              <td>
                                <StatusBadge label={request.status} />
                              </td>
                              <td>
                                {isPending ? (
                                  <div className="ra-admin-assign-inline">
                                    <select
                                      aria-label={`Assign mechanic for request ${request.id}`}
                                      className="ra-select"
                                      value={chosenMechanicId}
                                      onChange={(e) =>
                                        setSelectedMechanic((prev) => ({
                                          ...prev,
                                          [request.id]: e.target.value
                                        }))
                                      }
                                      disabled={approvedMechanics.length === 0}
                                    >
                                      <option value="">
                                        {approvedMechanics.length === 0
                                          ? "No mechanics"
                                          : "Select mechanic..."}
                                      </option>
                                      {approvedMechanics.map((mechanic) => (
                                        <option
                                          key={mechanic.id}
                                          value={mechanic.id}
                                          disabled={mechanic.available === false}
                                        >
                                          {mechanic.fullName} ({mechanic.available !== false ? "Available" : "Busy"})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      className="ra-btn ra-btn-primary ra-btn-sm"
                                      onClick={() => assignMechanic(request.id)}
                                      disabled={!canAssign}
                                    >
                                      Assign
                                    </button>
                                  </div>
                                ) : (
                                  <span>{request.assignedMechanicName || "—"}</span>
                                )}
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: "6px", flexWrap: "nowrap" }}>
                                  {!["Completed", "Cancelled"].includes(request.status) && (
                                    <button
                                      type="button"
                                      className="ra-btn ra-btn-secondary ra-btn-sm"
                                      onClick={() => {
                                        setCancelTarget(request);
                                        setCancelReason("");
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="ra-btn ra-btn-outline-danger ra-btn-sm"
                                    onClick={() => setDeleteTarget(request)}
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="ra-admin-grid">
                    {filteredRequests.map((request) => {
                      const assignedRecord = request.assignedMechanicId
                        ? approvedMechanicById.get(request.assignedMechanicId)
                        : null;
                      const isPending = request.status === "Pending";
                      const chosenMechanicId = selectedMechanic[request.id] || "";
                      const chosenMechanic = chosenMechanicId
                        ? approvedMechanicById.get(Number(chosenMechanicId))
                        : null;
                      const canAssign =
                        isPending &&
                        chosenMechanic &&
                        chosenMechanic.available !== false &&
                        busyAction !== `assign-${request.id}`;
                      const mapUrl = buildOpenStreetMapUrl({
                        latitude: request.latitude,
                        longitude: request.longitude,
                        address: request.location
                      });

                      return (
                        <article className="ra-admin-card" key={request.id}>
                          <div className="ra-admin-card-head">
                            <div>
                              <h3>{request.customerName}</h3>
                              <div className="ra-meta-row">
                                <span className="ra-mono">Request #{request.id}</span>
                                <span className="ra-meta-sep" aria-hidden="true">·</span>
                                <span>{request.problemType || "Roadside Assistance"}</span>
                              </div>
                            </div>

                            <div className="ra-admin-badges">
                              {request.priority && <StatusBadge label={request.priority} />}
                              <StatusBadge label={request.status} />
                            </div>
                          </div>

                          <div className="ra-admin-details">
                            <div>
                              <span className="ra-kv-label">Phone</span>
                              <span className="ra-kv-value">{request.phoneNumber || "N/A"}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Registration No</span>
                              <span className="ra-kv-value ra-mono">{request.vehicleNumber || "N/A"}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Vehicle</span>
                              <span className="ra-kv-value">{formatVehicle(request)}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Location</span>
                              <span className="ra-kv-value">{request.location || "Not provided"}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Requested At</span>
                              <span className="ra-kv-value ra-tabular">
                                {request.createdAt
                                  ? new Date(request.createdAt).toLocaleString()
                                  : "Not available"}
                              </span>
                            </div>
                            {request.serviceTime && (
                              <div>
                                <span className="ra-kv-label">Service Time</span>
                                <span className="ra-kv-value">{request.serviceTime}</span>
                              </div>
                            )}
                          </div>

                          <p className="ra-admin-desc">
                            <strong style={{ color: "var(--ra-text)" }}>Issue:</strong>{" "}
                            {request.problemDescription || "No details provided."}
                          </p>

                          {request.lastDeclinedAt && request.status === "Pending" && (
                            <Alert variant="warning">
                              Previously declined by mechanic
                              {request.lastDeclinedReason ? `: ${request.lastDeclinedReason}` : ""}.
                              Ready for reassignment.
                            </Alert>
                          )}

                          {request.status === "Cancelled" && (
                            <Alert variant="error">
                              Cancelled
                              {request.cancelledByRole ? ` by ${request.cancelledByRole}` : ""}
                              {request.cancellationReason ? `: ${request.cancellationReason}` : ""}.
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

                          {request.assignedMechanicName && (
                            <div className="ra-admin-assigned">
                              <h4>Assigned Mechanic</h4>
                              <div className="ra-admin-details" style={{ border: "none", padding: 0 }}>
                                <div>
                                  <span className="ra-kv-label">Name</span>
                                  <span className="ra-kv-value">{request.assignedMechanicName}</span>
                                </div>
                                <div>
                                  <span className="ra-kv-label">Workshop</span>
                                  <span className="ra-kv-value">
                                    {request.assignedMechanicWorkshop || assignedRecord?.workshopName || "N/A"}
                                  </span>
                                </div>
                                <div>
                                  <span className="ra-kv-label">Specialization</span>
                                  <span className="ra-kv-value">
                                    {request.assignedMechanicSpecialization || assignedRecord?.specialization || "N/A"}
                                  </span>
                                </div>
                                <div>
                                  <span className="ra-kv-label">Phone</span>
                                  <span className="ra-kv-value">
                                    {request.assignedMechanicPhone || assignedRecord?.phoneNumber || "N/A"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          {isPending ? (
                            <div className="ra-admin-assign-box">
                              <label className="ra-label" htmlFor={`assign-${request.id}`}>
                                Assign Approved Available Mechanic
                              </label>
                              <select
                                id={`assign-${request.id}`}
                                className="ra-select"
                                value={chosenMechanicId}
                                onChange={(e) =>
                                  setSelectedMechanic((prev) => ({
                                    ...prev,
                                    [request.id]: e.target.value
                                  }))
                                }
                                disabled={approvedMechanics.length === 0}
                              >
                                <option value="">
                                  {!loadedDatasets.approvedMechanics && loadErrors.approvedMechanics
                                    ? "Unable to load approved mechanics"
                                    : approvedMechanics.length === 0
                                    ? "No approved mechanics available"
                                    : "Select a mechanic..."}
                                </option>
                                {approvedMechanics.map((mechanic) => {
                                  const isAvailable = mechanic.available !== false;
                                  return (
                                    <option
                                      key={mechanic.id}
                                      value={mechanic.id}
                                      disabled={!isAvailable}
                                    >
                                      {mechanic.fullName} — {mechanic.workshopName} ({mechanic.specialization}) [{isAvailable ? "Available" : "Unavailable"}]
                                    </option>
                                  );
                                })}
                              </select>

                              {approvedMechanics.length > 0 && availableMechanics.length === 0 && (
                                <p className="ra-admin-hint">
                                  All approved mechanics are currently assigned to active jobs.
                                </p>
                              )}

                              <button
                                type="button"
                                className="ra-btn ra-btn-primary"
                                onClick={() => assignMechanic(request.id)}
                                disabled={!canAssign}
                              >
                                {busyAction === `assign-${request.id}`
                                  ? "Assigning..."
                                  : "Assign Mechanic"}
                              </button>
                            </div>
                          ) : (
                            <p className="ra-admin-hint">
                              {request.status === "Completed"
                                ? `Completed${request.completedAt ? ` on ${new Date(request.completedAt).toLocaleString()}` : ""}. Assignment is locked.`
                                : `This request is ${request.status.toLowerCase()} and cannot be reassigned.`}
                            </p>
                          )}

                          <div className="ra-admin-actions">
                            {!["Completed", "Cancelled"].includes(request.status) && (
                              <button
                                type="button"
                                className="ra-btn ra-btn-secondary ra-btn-sm"
                                onClick={() => {
                                  setCancelTarget(request);
                                  setCancelReason("");
                                }}
                                disabled={busyAction === `cancel-${request.id}`}
                              >
                                Cancel Request
                              </button>
                            )}
                            <button
                              type="button"
                              className="ra-btn ra-btn-outline-danger ra-btn-sm"
                              onClick={() => setDeleteTarget(request)}
                              disabled={busyAction === `delete-${request.id}`}
                            >
                              Delete Request
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === "applications" && (
              <section role="tabpanel" aria-label="Mechanic applications">
                <div className="ra-admin-toolbar">
                  <div className="ra-tabs" aria-label="Filter applications by status">
                    {APPLICATION_FILTERS.map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        className={`ra-tab ${applicationFilter === filter ? "ra-tab-active" : ""}`}
                        onClick={() => setApplicationFilter(filter)}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {!loadedDatasets.applications && loadErrors.applications ? (
                  <div className="ra-empty" role="alert">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>Unable to load mechanic applications</h3>
                    <p>{loadErrors.applications}</p>
                  </div>
                ) : loadedDatasets.applications && filteredApplications.length === 0 ? (
                  <div className="ra-empty">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>No mechanic applications found</h3>
                    <p>
                      {applications.length === 0
                        ? "New mechanic partner applications submitted by customers will appear here."
                        : "No applications match the selected status filter."}
                    </p>
                  </div>
                ) : (
                  <div className="ra-admin-grid">
                    {filteredApplications.map((application) => {
                      const approvedInfo =
                        application.status === "Approved"
                          ? approvedMechanicById.get(application.mechanicId ?? application.id)
                          : null;
                      const isAvailable = approvedInfo
                        ? approvedInfo.available !== false
                        : application.available !== false;
                      const isApproving = busyAction === `approve-${application.id}`;
                      const isRejecting = busyAction === `reject-${application.id}`;

                      return (
                        <article className="ra-admin-card" key={application.id}>
                          <div className="ra-admin-card-head">
                            <div>
                              <h3>{application.fullName}</h3>
                              <div className="ra-meta-row">
                                <span className="ra-mono">Application #{application.id}</span>
                                <span className="ra-meta-sep" aria-hidden="true">·</span>
                                <span>{application.workshopName}</span>
                              </div>
                            </div>

                            <div className="ra-admin-badges">
                              <StatusBadge label={application.status} />
                              {application.status === "Approved" && (
                                <StatusBadge
                                  label={isAvailable ? "Available" : "On Active Job"}
                                  variant={isAvailable ? "available" : "busy"}
                                />
                              )}
                            </div>
                          </div>

                          <div className="ra-admin-details">
                            <div>
                              <span className="ra-kv-label">Phone</span>
                              <span className="ra-kv-value">{application.phoneNumber}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Email</span>
                              <span className="ra-kv-value">{application.email}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Workshop</span>
                              <span className="ra-kv-value">{application.workshopName}</span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Experience</span>
                              <span className="ra-kv-value ra-tabular">
                                {application.experience} Years
                              </span>
                            </div>
                            <div>
                              <span className="ra-kv-label">Specialization</span>
                              <span className="ra-kv-value">{application.specialization}</span>
                            </div>
                            {application.status === "Approved" && (
                              <div>
                                <span className="ra-kv-label">Completed Jobs</span>
                                <span className="ra-kv-value ra-tabular">
                                  {approvedInfo?.totalJobs ?? application.totalJobs ?? 0}
                                </span>
                              </div>
                            )}
                          </div>

                          <p className="ra-admin-desc">
                            <strong style={{ color: "var(--ra-text)" }}>Address:</strong>{" "}
                            {application.address}
                          </p>

                          {application.reviewedAt && (
                            <p className="ra-admin-hint ra-tabular">
                              Reviewed on {new Date(application.reviewedAt).toLocaleString()}
                            </p>
                          )}

                          {application.status === "Pending" && (
                            <div className="ra-admin-actions">
                              <button
                                type="button"
                                className="ra-btn ra-btn-success"
                                onClick={() => approveMechanic(application.id)}
                                disabled={isApproving || isRejecting}
                              >
                                {isApproving ? "Approving..." : "Approve Mechanic"}
                              </button>
                              <button
                                type="button"
                                className="ra-btn ra-btn-outline-danger"
                                onClick={() => rejectMechanic(application.id)}
                                disabled={isApproving || isRejecting}
                              >
                                {isRejecting ? "Rejecting..." : "Reject Application"}
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === "directory" && (
              <section role="tabpanel" aria-label="Service directory">
                <form
                  className="ra-card ra-admin-dir-form"
                  onSubmit={handleSaveDirectoryEntry}
                >
                  <div className="ra-form-card-head" style={{ marginBottom: "18px", paddingBottom: "12px", borderBottom: "1px solid var(--ra-border-subtle)" }}>
                    <h2 style={{ fontSize: "18px" }}>
                      {directoryForm.id
                        ? `Edit Directory Entry #${directoryForm.id}`
                        : "Add Service Directory Entry"}
                    </h2>
                    <p style={{ fontSize: "13.5px", color: "var(--ra-text-secondary)" }}>
                      Manage public workshops, fuel points, EV charging hubs, and towing providers.
                    </p>
                  </div>

                  <div className="ra-admin-dir-grid">
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-name">Business / Hub Name *</label>
                      <input
                        id="dir-name"
                        type="text"
                        className="ra-input"
                        placeholder="e.g., Central Auto Hub"
                        value={directoryForm.name}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, name: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-category">Category</label>
                      <select
                        id="dir-category"
                        className="ra-select"
                        value={directoryForm.category}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, category: e.target.value }))}
                      >
                        {DIRECTORY_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-address">Address *</label>
                      <input
                        id="dir-address"
                        type="text"
                        className="ra-input"
                        placeholder="Street address or landmark"
                        value={directoryForm.address}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, address: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-phone">Phone (optional)</label>
                      <input
                        id="dir-phone"
                        type="text"
                        className="ra-input"
                        placeholder="Contact number"
                        value={directoryForm.phone}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, phone: e.target.value }))}
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-hours">Hours (optional)</label>
                      <input
                        id="dir-hours"
                        type="text"
                        className="ra-input"
                        placeholder="e.g., 24/7 or 8:00 AM – 9:00 PM"
                        value={directoryForm.hours}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, hours: e.target.value }))}
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-desc">Description (optional)</label>
                      <input
                        id="dir-desc"
                        type="text"
                        className="ra-input"
                        placeholder="Brief summary of services offered"
                        value={directoryForm.description}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, description: e.target.value }))}
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-lat">Latitude (optional)</label>
                      <input
                        id="dir-lat"
                        type="number"
                        step="any"
                        className="ra-input ra-mono"
                        placeholder="e.g., 13.0827"
                        value={directoryForm.latitude}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, latitude: e.target.value }))}
                      />
                    </div>
                    <div className="ra-field">
                      <label className="ra-label" htmlFor="dir-lng">Longitude (optional)</label>
                      <input
                        id="dir-lng"
                        type="number"
                        step="any"
                        className="ra-input ra-mono"
                        placeholder="e.g., 80.2707"
                        value={directoryForm.longitude}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, longitude: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="ra-admin-dir-checks">
                    <label className="ra-checkbox-label">
                      <input
                        type="checkbox"
                        checked={directoryForm.isDemo}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, isDemo: e.target.checked }))}
                      />
                      Mark as Demo Listing
                    </label>
                    <label className="ra-checkbox-label">
                      <input
                        type="checkbox"
                        checked={directoryForm.active}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, active: e.target.checked }))}
                      />
                      Visible in Public Directory
                    </label>
                  </div>

                  <div className="ra-admin-actions" style={{ borderTop: "none", paddingTop: 0 }}>
                    <button
                      type="submit"
                      className="ra-btn ra-btn-primary"
                      disabled={busyAction === "save-directory"}
                    >
                      {busyAction === "save-directory"
                        ? "Saving..."
                        : directoryForm.id
                        ? "Update Entry"
                        : "Add Entry"}
                    </button>
                    {directoryForm.id && (
                      <button
                        type="button"
                        className="ra-btn ra-btn-secondary"
                        onClick={resetDirectoryForm}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </form>

                {!loadedDatasets.directory && loadErrors.directory ? (
                  <div className="ra-empty" role="alert">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>Unable to load service directory</h3>
                    <p>{loadErrors.directory}</p>
                  </div>
                ) : loadedDatasets.directory && directoryEntries.length === 0 ? (
                  <div className="ra-empty">
                    <div className="ra-empty-icon"><IconInbox size={20} /></div>
                    <h3>No directory entries yet</h3>
                    <p>Add verified local workshops, fuel stations, or EV charging hubs above.</p>
                  </div>
                ) : (
                  <div className="ra-admin-grid">
                    {directoryEntries.map((entry) => (
                      <article className="ra-admin-card" key={entry.id}>
                        <div className="ra-admin-card-head">
                          <div>
                            <h3>{entry.name}</h3>
                            <p className="ra-admin-hint">{entry.category}</p>
                          </div>
                          <div className="ra-admin-badges">
                            {entry.isDemo && <StatusBadge label="Demo" />}
                            <StatusBadge label={entry.active ? "Active" : "Hidden"} />
                          </div>
                        </div>

                        <p className="ra-admin-desc">{entry.address}</p>
                        {(entry.hours || entry.phone) && (
                          <div className="ra-meta-row">
                            {entry.hours && <span>{entry.hours}</span>}
                            {entry.hours && entry.phone && (
                              <span className="ra-meta-sep" aria-hidden="true">·</span>
                            )}
                            {entry.phone && <span>Phone: {entry.phone}</span>}
                          </div>
                        )}

                        <div className="ra-admin-actions">
                          <button
                            type="button"
                            className="ra-btn ra-btn-secondary ra-btn-sm"
                            onClick={() =>
                              setDirectoryForm({
                                id: entry.id,
                                name: entry.name || "",
                                category: entry.category || "Mechanic Workshop",
                                address: entry.address || "",
                                phone: entry.phone || "",
                                hours: entry.hours || "",
                                description: entry.description || "",
                                latitude: entry.latitude ?? "",
                                longitude: entry.longitude ?? "",
                                isDemo: Boolean(entry.isDemo),
                                active: entry.active !== false
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="ra-btn ra-btn-outline-danger ra-btn-sm"
                            onClick={() => handleDeleteDirectoryEntry(entry.id)}
                            disabled={busyAction === `del-dir-${entry.id}`}
                          >
                            {busyAction === `del-dir-${entry.id}` ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        <ConfirmModal
          open={Boolean(cancelTarget)}
          title={cancelTarget ? `Cancel Request #${cancelTarget.id}?` : ""}
          titleId="cancel-modal-title"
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
                disabled={cancelTarget && busyAction === `cancel-${cancelTarget.id}`}
              >
                {cancelTarget && busyAction === `cancel-${cancelTarget.id}`
                  ? "Cancelling..."
                  : "Confirm Cancel"}
              </button>
            </>
          }
        >
          {cancelTarget && (
            <>
              <p style={{ marginBottom: "12px" }}>
                Cancel <strong>{cancelTarget.customerName}</strong>&apos;s request?
                {cancelTarget.assignedMechanicName
                  ? ` ${cancelTarget.assignedMechanicName} will be released back to available status.`
                  : ""}
              </p>
              <div className="ra-field">
                <label className="ra-label" htmlFor="admin-cancel-reason">
                  Optional cancellation reason
                </label>
                <textarea
                  id="admin-cancel-reason"
                  className="ra-textarea"
                  rows={3}
                  placeholder="Optional reason for cancelling this request"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              </div>
            </>
          )}
        </ConfirmModal>

        <ConfirmModal
          open={Boolean(deleteTarget)}
          title={deleteTarget ? `Delete Request #${deleteTarget.id}?` : ""}
          titleId="delete-modal-title"
          onClose={() => setDeleteTarget(null)}
          actions={
            <>
              <button
                type="button"
                className="ra-btn ra-btn-secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteTarget && busyAction === `delete-${deleteTarget.id}`}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ra-btn ra-btn-danger"
                onClick={confirmDeleteRequest}
                disabled={deleteTarget && busyAction === `delete-${deleteTarget.id}`}
              >
                {deleteTarget && busyAction === `delete-${deleteTarget.id}`
                  ? "Deleting..."
                  : "Confirm Delete"}
              </button>
            </>
          }
        >
          {deleteTarget && (
            <p>
              Are you sure you want to permanently remove{" "}
              <strong>{deleteTarget.customerName}</strong>&apos;s{" "}
              {deleteTarget.problemType || "roadside assistance"} request?
              {deleteTarget.assignedMechanicName
                ? ` If this job is still active, ${deleteTarget.assignedMechanicName} will be marked available again.`
                : ""}
            </p>
          )}
        </ConfirmModal>
      </main>
      <Footer />
    </div>
  );
}

export default AdminDashboard;
