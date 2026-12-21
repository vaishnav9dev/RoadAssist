import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/customer.css";

const REQUEST_STEPS = ["Pending", "Assigned", "Accepted", "Repairing", "Completed"];

const getStatusClass = (status) => {
    switch (status) {
        case "Pending":
            return "pending-bg";
        case "Assigned":
            return "assigned-bg";
        case "Accepted":
            return "accepted-bg";
        case "Repairing":
            return "repairing-bg";
        case "Completed":
            return "completed-bg";
        case "Approved":
            return "completed-bg";
        case "Rejected":
            return "rejected-bg";
        default:
            return "pending-bg";
    }
};

function CustomerDashboard() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, logout, refreshUser } = useAuth();

    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(location.state?.authError || "");
    const [notice, setNotice] = useState(location.state?.successMessage || "");

    const loadDashboardData = useCallback(async () => {
        try {
            const [requestsData, freshUser] = await Promise.all([
                apiRequest("/requests"),
                refreshUser()
            ]);

            if (!Array.isArray(requestsData)) {
                throw new Error("Unexpected response from server.");
            }

            setRequests(requestsData);
            setError("");

            if (freshUser?.role === "mechanic") {
                navigate("/mechanic", {
                    replace: true,
                    state: {
                        authError: ""
                    }
                });
            }
        } catch (err) {
            setError(err.message || "Unable to load dashboard data.");

            if (err.status === 401) {
                await logout();
                navigate("/login", {
                    replace: true,
                    state: { authError: err.message }
                });
            }
        } finally {
            setLoading(false);
        }
    }, [logout, navigate, refreshUser]);

    useEffect(() => {
        let active = true;

        const fetchInitial = async () => {
            if (!active) return;
            await loadDashboardData();
        };

        fetchInitial();

        const interval = setInterval(() => {
            if (active) {
                loadDashboardData();
            }
        }, 5000);

        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [loadDashboardData]);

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
        if (hasSubmittedApplication) {
            return;
        }
        setNotice("");
        navigate("/become-mechanic");
    };

    const formatVehicleSummary = (request) => {
        const parts = [request.vehicleType, request.vehicleBrand, request.vehicleModel]
            .filter(Boolean);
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
                                ? `Welcome back, ${user.name}. Manage your roadside requests and partner application.`
                                : "Manage your roadside requests and partner application."}
                        </p>
                    </div>

                    <div className="customer-summary-pill">
                        Total Requests: {requests.length}
                    </div>
                </header>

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
                                                Join the RoadAssist network to receive roadside repair jobs from nearby drivers once verified by an admin.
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
                                                    Your application is currently under review by an administrator. Duplicate submissions are disabled while it is pending.
                                                </p>
                                            )}

                                            {mechanicStatus === "Approved" && (
                                                <p className="application-status-note">
                                                    Your mechanic application has been approved. Sign in with your mechanic access to manage assigned jobs.
                                                </p>
                                            )}

                                            {mechanicStatus === "Rejected" && (
                                                <p className="application-status-note">
                                                    Your previous application was rejected. Under the current backend rules, each account can submit only one mechanic application, so reapplying is not currently available.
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
                                    {requests.length}{" "}
                                    {requests.length === 1 ? "request" : "requests"}
                                </span>
                            </div>

                            {requests.length === 0 ? (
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

                                        return (
                                            <article className="customer-card" key={request.id}>
                                                <div className="request-header">
                                                    <h3>{request.problemType || "Roadside Assistance"}</h3>
                                                    <span className="request-id">
                                                        Request #{request.id}
                                                    </span>
                                                </div>

                                                <div className="request-details">
                                                    <p>
                                                        <strong>Vehicle:</strong>{" "}
                                                        {formatVehicleSummary(request)}
                                                    </p>
                                                    <p>
                                                        <strong>Vehicle No:</strong>{" "}
                                                        {request.vehicleNumber || "Not provided"}
                                                    </p>
                                                    <p>
                                                        <strong>Priority:</strong>{" "}
                                                        {request.priority || "Standard"}
                                                    </p>
                                                    <p>
                                                        <strong>Location:</strong>{" "}
                                                        {request.location || "Not provided"}
                                                    </p>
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

                                                <div className="progress-container" aria-label="Request progress">
                                                    {REQUEST_STEPS.map((step, stepIndex) => (
                                                        <span
                                                            key={step}
                                                            className={`progress ${
                                                                currentStepIndex >= stepIndex
                                                                    ? "completed-step"
                                                                    : ""
                                                            }`}
                                                        >
                                                            {step}
                                                        </span>
                                                    ))}
                                                </div>

                                                <div className="request-footer">
                                                    <p>
                                                        <strong>Assigned Mechanic:</strong>{" "}
                                                        {request.assignedMechanicName || "Awaiting assignment"}
                                                    </p>
                                                    <span className={`status-badge ${getStatusClass(request.status)}`}>
                                                        {request.status}
                                                    </span>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    </>
                )}
            </main>
        </div>
    );
}

export default CustomerDashboard;
