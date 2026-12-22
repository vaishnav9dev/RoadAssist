import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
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

const getStatusBadgeClass = (status) => {
  switch (status) {
    case "Pending": return "badge-pending";
    case "Assigned": return "badge-assigned";
    case "Accepted": return "badge-accepted";
    case "Repairing": return "badge-repairing";
    case "Completed": return "badge-completed";
    case "Approved": return "badge-approved";
    case "Rejected": return "badge-rejected";
    case "Cancelled": return "badge-rejected";
    default: return "badge-pending";
  }
};

const getPriorityBadgeClass = (priority) => {
  switch (priority) {
    case "Emergency": return "badge-priority-emergency";
    case "Urgent": return "badge-priority-urgent";
    default: return "badge-priority-normal";
  }
};

function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState("requests");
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
      {
        key: "requests",
        label: "customer requests",
        url: "/requests",
        setter: setRequests
      },
      {
        key: "applications",
        label: "mechanic applications",
        url: "/mechanic-applications",
        setter: setApplications
      },
      {
        key: "approvedMechanics",
        label: "approved mechanics",
        url: "/approved-mechanics",
        setter: setApprovedMechanics
      },
      {
        key: "directory",
        label: "service directory",
        url: "/admin/directory",
        setter: setDirectoryEntries
      }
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

  // Approve mechanic application
  const approveMechanic = async (id) => {
    setBusyAction(`approve-${id}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/approve-mechanic/${id}`, {
        method: "PUT"
      });

      setNotice(data.message || "Mechanic approved successfully.");
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to approve mechanic application.");
    } finally {
      setBusyAction("");
    }
  };

  // Reject mechanic application
  const rejectMechanic = async (id) => {
    setBusyAction(`reject-${id}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/reject-mechanic/${id}`, {
        method: "PUT"
      });

      setNotice(data.message || "Mechanic application rejected.");
      await loadDashboardData(false);
    } catch (err) {
      await handleAuthError(err, "Unable to reject mechanic application.");
    } finally {
      setBusyAction("");
    }
  };

  // Assign an approved, available mechanic to a pending request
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

  // Delete customer request after in-page confirmation
  const confirmDeleteRequest = async () => {
    if (!deleteTarget) return;

    const targetId = deleteTarget.id;
    setBusyAction(`delete-${targetId}`);
    setError("");
    setNotice("");

    try {
      const data = await apiRequest(`/delete-request/${targetId}`, {
        method: "DELETE"
      });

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

  // Cancel customer request (admin operational exception)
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
    return parts.length > 0 ? parts.join(" • ") : "Not specified";
  };

  return (
    <div className="admin-page">
      <Navbar />

      <main className="admin-container">
        <header className="admin-header">
          <div>
            <h1>Admin Dashboard</h1>
            <p className="admin-subtitle">
              {user?.name
                ? `Signed in as ${user.name}. Manage customer requests, mechanic applications, and assignments.`
                : "Manage customer requests, mechanic applications, and assignments."}
            </p>
          </div>

          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => loadDashboardData(true)}
            disabled={loading || refreshing}
          >
            {refreshing ? "Refreshing..." : "Refresh Data"}
          </button>
        </header>

        {authError && (
          <div className="admin-alert admin-alert-error" role="alert">
            {authError}
          </div>
        )}

        {error && (
          <div className="admin-alert admin-alert-error" role="alert">
            {error}
          </div>
        )}

        {combinedLoadError && combinedLoadError !== error && (
          <div className="admin-alert admin-alert-error" role="alert">
            {combinedLoadError}
          </div>
        )}

        {notice && (
          <div className="admin-alert admin-alert-success" role="status">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="admin-loading">
            <div className="admin-spinner" aria-hidden="true" />
            <p>Loading admin dashboard...</p>
          </div>
        ) : (
          <>
            {/* Summary KPIs */}
            <section className="dashboard-summary" aria-label="Platform summary">
              <div className="summary-card">
                <h3>Total Requests</h3>
                <div className="summary-value">
                  {loadedDatasets.requests ? stats.totalRequests : "—"}
                </div>
              </div>
              <div className="summary-card summary-card-amber">
                <h3>Awaiting Assignment</h3>
                <div className="summary-value">
                  {loadedDatasets.requests ? stats.pendingRequests : "—"}
                </div>
              </div>
              <div className="summary-card summary-card-blue">
                <h3>Active Jobs</h3>
                <div className="summary-value">
                  {loadedDatasets.requests ? stats.activeRequests : "—"}
                </div>
              </div>
              <div className="summary-card summary-card-green">
                <h3>Completed</h3>
                <div className="summary-value">
                  {loadedDatasets.requests ? stats.completedRequests : "—"}
                </div>
              </div>
              <div className="summary-card summary-card-amber">
                <h3>Pending Applications</h3>
                <div className="summary-value">
                  {loadedDatasets.applications ? stats.pendingApplications : "—"}
                </div>
              </div>
              <div className="summary-card summary-card-green">
                <h3>Available Mechanics</h3>
                <div className="summary-value">
                  {loadedDatasets.approvedMechanics ? stats.availableMechanics : "—"}
                </div>
              </div>
            </section>

            {/* Section Tabs */}
            <div className="admin-tabs" role="tablist" aria-label="Admin sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "requests"}
                className={`admin-tab ${activeTab === "requests" ? "admin-tab-active" : ""}`}
                onClick={() => setActiveTab("requests")}
              >
                Customer Requests
                <span className="tab-count">{requests.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "applications"}
                className={`admin-tab ${activeTab === "applications" ? "admin-tab-active" : ""}`}
                onClick={() => setActiveTab("applications")}
              >
                Mechanic Applications
                <span
                  className={`tab-count ${
                    stats.pendingApplications > 0 && activeTab !== "applications"
                      ? "tab-count-alert"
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
                className={`admin-tab ${activeTab === "directory" ? "admin-tab-active" : ""}`}
                onClick={() => setActiveTab("directory")}
              >
                Service Directory
                <span className="tab-count">{directoryEntries.length}</span>
              </button>
            </div>

            {/* Customer Requests Tab */}
            {activeTab === "requests" && (
              <section role="tabpanel" aria-label="Customer requests">
                <div className="admin-toolbar">
                  <input
                    className="search-box"
                    type="text"
                    placeholder="Search by customer, ID, phone, vehicle, problem, mechanic, or location..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />

                  <div className="filter-group" aria-label="Filter requests by status">
                    {REQUEST_FILTERS.map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        className={`filter-chip ${
                          requestFilter === filter ? "filter-chip-active" : ""
                        }`}
                        onClick={() => setRequestFilter(filter)}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {!loadedDatasets.requests && loadErrors.requests ? (
                  <div className="admin-empty-state" role="alert">
                    <h3>Unable to load customer requests</h3>
                    <p>{loadErrors.requests}</p>
                  </div>
                ) : loadedDatasets.requests && filteredRequests.length === 0 ? (
                  <div className="admin-empty-state">
                    <h3>No customer requests found</h3>
                    <p>
                      {requests.length === 0
                        ? "Customer roadside assistance requests will appear here as soon as they are submitted."
                        : "Try clearing your search or selecting a different status filter."}
                    </p>
                  </div>
                ) : (
                  <div className="admin-grid">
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

                      return (
                        <article className="admin-card" key={request.id}>
                          <div className="admin-card-header">
                            <div>
                              <h3 className="admin-card-title">
                                Request #{request.id} — {request.customerName}
                              </h3>
                              <p className="admin-card-meta">
                                {request.problemType || "Roadside Assistance"}
                              </p>
                            </div>

                            <div className="admin-badges">
                              {request.priority && (
                                <span
                                  className={`admin-badge ${getPriorityBadgeClass(request.priority)}`}
                                >
                                  {request.priority}
                                </span>
                              )}
                              <span
                                className={`admin-badge ${getStatusBadgeClass(request.status)}`}
                              >
                                {request.status}
                              </span>
                            </div>
                          </div>

                          <div className="admin-detail-grid">
                            <p><strong>Phone:</strong> {request.phoneNumber || "N/A"}</p>
                            <p><strong>Vehicle No:</strong> {request.vehicleNumber || "N/A"}</p>
                            <p><strong>Vehicle:</strong> {formatVehicle(request)}</p>
                            <p><strong>Location:</strong> {request.location || "Not provided"}</p>
                            <p>
                              <strong>Requested At:</strong>{" "}
                              {request.createdAt
                                ? new Date(request.createdAt).toLocaleString()
                                : "Not available"}
                            </p>
                            {request.serviceTime && (
                              <p><strong>Service Time:</strong> {request.serviceTime}</p>
                            )}
                          </div>

                          <div className="admin-description-box">
                            <p>
                              <strong>Problem Description:</strong>{" "}
                              {request.problemDescription || "No details provided."}
                            </p>
                          </div>

                          {request.lastDeclinedAt && request.status === "Pending" && (
                            <p className="admin-hint" style={{ color: "#b91c1c" }}>
                              Previously declined by mechanic
                              {request.lastDeclinedReason ? `: ${request.lastDeclinedReason}` : ""}. Ready for reassignment.
                            </p>
                          )}

                          {request.status === "Cancelled" && (
                            <p className="admin-hint" style={{ color: "#b91c1c" }}>
                              Cancelled{request.cancelledByRole ? ` by ${request.cancelledByRole}` : ""}
                              {request.cancellationReason ? `: ${request.cancellationReason}` : ""}.
                            </p>
                          )}

                          {(buildOpenStreetMapUrl({
                            latitude: request.latitude,
                            longitude: request.longitude,
                            address: request.location
                          }) ||
                            (request.hasPhoto && request.photoUrl)) && (
                            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "10px" }}>
                              {buildOpenStreetMapUrl({
                                latitude: request.latitude,
                                longitude: request.longitude,
                                address: request.location
                              }) && (
                                <a
                                  href={buildOpenStreetMapUrl({
                                    latitude: request.latitude,
                                    longitude: request.longitude,
                                    address: request.location
                                  })}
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

                          {request.assignedMechanicName && (
                            <div className="admin-assigned-box">
                              <h4>Assigned Mechanic</h4>
                              <div className="admin-detail-grid">
                                <p><strong>Name:</strong> {request.assignedMechanicName}</p>
                                <p>
                                  <strong>Workshop:</strong>{" "}
                                  {request.assignedMechanicWorkshop ||
                                    assignedRecord?.workshopName ||
                                    "N/A"}
                                </p>
                                <p>
                                  <strong>Specialization:</strong>{" "}
                                  {request.assignedMechanicSpecialization ||
                                    assignedRecord?.specialization ||
                                    "N/A"}
                                </p>
                                <p>
                                  <strong>Phone:</strong>{" "}
                                  {request.assignedMechanicPhone ||
                                    assignedRecord?.phoneNumber ||
                                    "N/A"}
                                </p>
                              </div>
                            </div>
                          )}

                          {isPending ? (
                            <div className="admin-assign-box">
                              <label htmlFor={`assign-${request.id}`}>
                                Assign Approved Available Mechanic
                              </label>
                              <select
                                id={`assign-${request.id}`}
                                className="admin-select"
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
                                <p className="admin-hint">
                                  All approved mechanics are currently assigned to active jobs.
                                </p>
                              )}

                              <button
                                type="button"
                                className="admin-btn admin-btn-primary"
                                onClick={() => assignMechanic(request.id)}
                                disabled={!canAssign}
                              >
                                {busyAction === `assign-${request.id}`
                                  ? "Assigning..."
                                  : "Assign Mechanic"}
                              </button>
                            </div>
                          ) : (
                            <p className="admin-hint">
                              {request.status === "Completed"
                                ? `Completed${request.completedAt ? ` on ${new Date(request.completedAt).toLocaleString()}` : ""}. Assignment is locked.`
                                : `This request is ${request.status.toLowerCase()} and cannot be reassigned.`}
                            </p>
                          )}

                          <div className="admin-card-actions">
                            {!["Completed", "Cancelled"].includes(request.status) && (
                              <button
                                type="button"
                                className="admin-btn admin-btn-secondary"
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
                              className="admin-btn admin-btn-outline-danger"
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

            {/* Mechanic Applications Tab */}
            {activeTab === "applications" && (
              <section role="tabpanel" aria-label="Mechanic applications">
                <div className="admin-toolbar">
                  <div className="filter-group" aria-label="Filter applications by status">
                    {APPLICATION_FILTERS.map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        className={`filter-chip ${
                          applicationFilter === filter ? "filter-chip-active" : ""
                        }`}
                        onClick={() => setApplicationFilter(filter)}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {!loadedDatasets.applications && loadErrors.applications ? (
                  <div className="admin-empty-state" role="alert">
                    <h3>Unable to load mechanic applications</h3>
                    <p>{loadErrors.applications}</p>
                  </div>
                ) : loadedDatasets.applications && filteredApplications.length === 0 ? (
                  <div className="admin-empty-state">
                    <h3>No mechanic applications found</h3>
                    <p>
                      {applications.length === 0
                        ? "New mechanic partner applications submitted by customers will appear here."
                        : "No applications match the selected status filter."}
                    </p>
                  </div>
                ) : (
                  <div className="admin-grid">
                    {filteredApplications.map((application) => {
                      const approvedInfo =
                        application.status === "Approved"
                          ? approvedMechanicById.get(application.id)
                          : null;
                      const isAvailable = approvedInfo
                        ? approvedInfo.available !== false
                        : application.available !== false;
                      const isApproving = busyAction === `approve-${application.id}`;
                      const isRejecting = busyAction === `reject-${application.id}`;

                      return (
                        <article className="admin-card" key={application.id}>
                          <div className="admin-card-header">
                            <div>
                              <h3 className="admin-card-title">{application.fullName}</h3>
                              <p className="admin-card-meta">
                                Application #{application.id} • {application.workshopName}
                              </p>
                            </div>

                            <div className="admin-badges">
                              <span
                                className={`admin-badge ${getStatusBadgeClass(application.status)}`}
                              >
                                {application.status}
                              </span>
                              {application.status === "Approved" && (
                                <span
                                  className={`admin-badge ${
                                    isAvailable ? "badge-available" : "badge-busy"
                                  }`}
                                >
                                  {isAvailable ? "Available" : "On Active Job"}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="admin-detail-grid">
                            <p><strong>Phone:</strong> {application.phoneNumber}</p>
                            <p><strong>Email:</strong> {application.email}</p>
                            <p><strong>Workshop:</strong> {application.workshopName}</p>
                            <p><strong>Experience:</strong> {application.experience} Years</p>
                            <p><strong>Specialization:</strong> {application.specialization}</p>
                            {application.status === "Approved" && (
                              <p>
                                <strong>Completed Jobs:</strong>{" "}
                                {approvedInfo?.totalJobs ?? application.totalJobs ?? 0}
                              </p>
                            )}
                          </div>

                          <div className="admin-description-box">
                            <p><strong>Address:</strong> {application.address}</p>
                          </div>

                          {application.reviewedAt && (
                            <p className="admin-hint">
                              Reviewed on {new Date(application.reviewedAt).toLocaleString()}
                            </p>
                          )}

                          {application.status === "Pending" && (
                            <div className="admin-card-actions">
                              <button
                                type="button"
                                className="admin-btn admin-btn-success"
                                onClick={() => approveMechanic(application.id)}
                                disabled={isApproving || isRejecting}
                              >
                                {isApproving ? "Approving..." : "Approve Mechanic"}
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-danger"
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

            {/* Service Directory Tab */}
            {activeTab === "directory" && (
              <section role="tabpanel" aria-label="Service directory">
                <form className="admin-card" onSubmit={handleSaveDirectoryEntry} style={{ marginBottom: "24px" }}>
                  <h3 className="admin-card-title" style={{ marginBottom: "14px" }}>
                    {directoryForm.id ? `Edit Directory Entry #${directoryForm.id}` : "Add Directory Entry"}
                  </h3>
                  <div className="admin-detail-grid" style={{ gap: "12px" }}>
                    <input
                      type="text"
                      className="search-box"
                      placeholder="Business / Hub Name *"
                      value={directoryForm.name}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, name: e.target.value }))}
                      required
                    />
                    <select
                      className="admin-select"
                      value={directoryForm.category}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, category: e.target.value }))}
                    >
                      {DIRECTORY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="search-box"
                      placeholder="Address *"
                      value={directoryForm.address}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, address: e.target.value }))}
                      required
                    />
                    <input
                      type="text"
                      className="search-box"
                      placeholder="Phone (optional)"
                      value={directoryForm.phone}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, phone: e.target.value }))}
                    />
                    <input
                      type="text"
                      className="search-box"
                      placeholder="Hours (optional, e.g., 24/7)"
                      value={directoryForm.hours}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, hours: e.target.value }))}
                    />
                    <input
                      type="text"
                      className="search-box"
                      placeholder="Description (optional)"
                      value={directoryForm.description}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, description: e.target.value }))}
                    />
                    <input
                      type="number"
                      step="any"
                      className="search-box"
                      placeholder="Latitude (optional)"
                      value={directoryForm.latitude}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, latitude: e.target.value }))}
                    />
                    <input
                      type="number"
                      step="any"
                      className="search-box"
                      placeholder="Longitude (optional)"
                      value={directoryForm.longitude}
                      onChange={(e) => setDirectoryForm((prev) => ({ ...prev, longitude: e.target.value }))}
                    />
                  </div>
                  <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", margin: "12px 0" }}>
                    <label style={{ fontSize: "14px", display: "flex", alignItems: "center", gap: "6px" }}>
                      <input
                        type="checkbox"
                        checked={directoryForm.isDemo}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, isDemo: e.target.checked }))}
                      />
                      Mark as Demo Listing
                    </label>
                    <label style={{ fontSize: "14px", display: "flex", alignItems: "center", gap: "6px" }}>
                      <input
                        type="checkbox"
                        checked={directoryForm.active}
                        onChange={(e) => setDirectoryForm((prev) => ({ ...prev, active: e.target.checked }))}
                      />
                      Visible in Public Directory
                    </label>
                  </div>
                  <div className="admin-card-actions">
                    <button
                      type="submit"
                      className="admin-btn admin-btn-primary"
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
                        className="admin-btn admin-btn-secondary"
                        onClick={resetDirectoryForm}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </form>

                {!loadedDatasets.directory && loadErrors.directory ? (
                  <div className="admin-empty-state" role="alert">
                    <h3>Unable to load service directory</h3>
                    <p>{loadErrors.directory}</p>
                  </div>
                ) : loadedDatasets.directory && directoryEntries.length === 0 ? (
                  <div className="admin-empty-state">
                    <h3>No directory entries yet</h3>
                    <p>Add verified local workshops, fuel stations, or EV charging hubs above.</p>
                  </div>
                ) : (
                  <div className="admin-grid">
                    {directoryEntries.map((entry) => (
                      <article className="admin-card" key={entry.id}>
                        <div className="admin-card-header">
                          <div>
                            <h3 className="admin-card-title">{entry.name}</h3>
                            <p className="admin-card-meta">{entry.category}</p>
                          </div>
                          <div className="admin-badges">
                            {entry.isDemo && (
                              <span className="admin-badge badge-pending">Demo</span>
                            )}
                            <span className={`admin-badge ${entry.active ? "badge-approved" : "badge-rejected"}`}>
                              {entry.active ? "Active" : "Hidden"}
                            </span>
                          </div>
                        </div>
                        <p>{entry.address}</p>
                        {entry.hours && <p className="admin-hint">{entry.hours}</p>}
                        {entry.phone && <p className="admin-hint">Phone: {entry.phone}</p>}
                        <div className="admin-card-actions">
                          <button
                            type="button"
                            className="admin-btn admin-btn-secondary"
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
                            className="admin-btn admin-btn-outline-danger"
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

        {/* In-page cancel confirmation modal */}
        {cancelTarget && (
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-modal-title"
          >
            <div className="admin-modal">
              <h3 id="cancel-modal-title">Cancel Request #{cancelTarget.id}?</h3>
              <p>
                Cancel <strong>{cancelTarget.customerName}</strong>'s request?
                {cancelTarget.assignedMechanicName
                  ? ` ${cancelTarget.assignedMechanicName} will be released back to available status.`
                  : ""}
              </p>
              <textarea
                rows={3}
                placeholder="Optional cancellation reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", margin: "10px 0 14px" }}
              />
              <div className="admin-modal-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => {
                    setCancelTarget(null);
                    setCancelReason("");
                  }}
                >
                  Keep Request
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-danger"
                  onClick={confirmCancelRequest}
                  disabled={busyAction === `cancel-${cancelTarget.id}`}
                >
                  {busyAction === `cancel-${cancelTarget.id}` ? "Cancelling..." : "Confirm Cancel"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* In-page confirmation modal (replaces window.confirm) */}
        {deleteTarget && (
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-modal-title"
          >
            <div className="admin-modal">
              <h3 id="delete-modal-title">Delete Request #{deleteTarget.id}?</h3>
              <p>
                Are you sure you want to permanently remove{" "}
                <strong>{deleteTarget.customerName}</strong>'s{" "}
                {deleteTarget.problemType || "roadside assistance"} request?
                {deleteTarget.assignedMechanicName
                  ? ` If this job is still active, ${deleteTarget.assignedMechanicName} will be marked available again.`
                  : ""}
              </p>
              <div className="admin-modal-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => setDeleteTarget(null)}
                  disabled={busyAction === `delete-${deleteTarget.id}`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-danger"
                  onClick={confirmDeleteRequest}
                  disabled={busyAction === `delete-${deleteTarget.id}`}
                >
                  {busyAction === `delete-${deleteTarget.id}`
                    ? "Deleting..."
                    : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default AdminDashboard;
