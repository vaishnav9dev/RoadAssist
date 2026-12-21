
import { useEffect, useState } from "react";
import { apiRequest, logout } from "../services/api";
import { useNavigate } from "react-router-dom";
import "../styles/customer.css";

function CustomerDashboard() {
    const navigate = useNavigate();

    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadRequests = async () => {
        try {
            const data = await apiRequest("/requests");

            if (!Array.isArray(data)) {
                throw new Error("Unexpected response from server.");
            }

            setRequests(data);
            setError("");
        } catch (err) {
            setError(err.message);

            if (
                err.message.includes("token") ||
                err.message.includes("Authentication")
            ) {
                logout();
                navigate("/login");
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadRequests();

        const interval = setInterval(loadRequests, 5000);

        return () => clearInterval(interval);
    }, []);

    const handleLogout = () => {
        logout();
        navigate("/login");
    };

    if (loading) {
        return <h2>Loading Customer Dashboard...</h2>;
    }

    return (
        <div className="customer-container">
            <button onClick={handleLogout}>Logout</button>

            <h1>Customer Dashboard</h1>
            <h2>Total Requests: {requests.length}</h2>

            {error && <p style={{ color: "red" }}>{error}</p>}

            {requests.length === 0 && !error && (
                <p>You haven't submitted any assistance requests yet.</p>
            )}

            {requests.map((request, index) => (
                <div className="customer-card" key={request.id}>
                    <div className="request-header">
                        <h3>{request.customerName}</h3>
                        <span className="request-id">
                            Request #{index + 1}
                        </span>
                    </div>

                    <p><strong>Vehicle:</strong> {request.vehicleType}</p>
                    <p><strong>Brand:</strong> {request.vehicleBrand}</p>
                    <p><strong>Model:</strong> {request.vehicleModel}</p>
                    <p><strong>Vehicle No:</strong> {request.vehicleNumber}</p>
                    <p><strong>Problem:</strong> {request.problemType}</p>
                    <p><strong>Description:</strong> {request.problemDescription}</p>
                    <p><strong>Location:</strong> {request.location}</p>
                    <p><strong>Priority:</strong> {request.priority}</p>

                    <p>
                        <strong>Requested At:</strong>{" "}
                        {new Date(request.createdAt).toLocaleString()}
                    </p>

                    {request.completedAt && (
                        <p>
                            <strong>Completed At:</strong>{" "}
                            {new Date(request.completedAt).toLocaleString()}
                        </p>
                    )}

                    <div className="status-badge">
                        {request.status}
                    </div>

                    <p>
                        <strong>Assigned Mechanic:</strong>{" "}
                        {request.assignedMechanicName || "Awaiting assignment"}
                    </p>
                </div>
            ))}
        </div>
    );
}

export default CustomerDashboard;
