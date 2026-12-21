import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/mechanic.css";

function MechanicDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(location.state?.authError || "");

  const loadRequests = useCallback(async () => {
    try {
      const data = await apiRequest("/requests");

      if (!Array.isArray(data)) {
        throw new Error("Unexpected response from server.");
      }

      setRequests(data);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load assigned jobs.");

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
  }, [logout, navigate]);

  const acceptJob = async (id) => {
    try {
      setError("");
      await apiRequest(`/accept-request/${id}`, {
        method: "PUT"
      });

      await loadRequests();
    } catch (err) {
      setError(err.message || "Unable to accept job.");

      if (err.status === 401) {
        await logout();
        navigate("/login", {
          replace: true,
          state: { authError: err.message }
        });
      }
    }
  };

  const updateStatus = async (id, status) => {
    try {
      setError("");
      await apiRequest(`/update-status/${id}`, {
        method: "PUT",
        body: JSON.stringify({ status })
      });

      await loadRequests();
    } catch (err) {
      setError(err.message || "Unable to update job status.");

      if (err.status === 401) {
        await logout();
        navigate("/login", {
          replace: true,
          state: { authError: err.message }
        });
      }
    }
  };

  useEffect(() => {
    let active = true;

    const fetchInitial = async () => {
      if (!active) return;
      await loadRequests();
    };

    fetchInitial();

    const interval = setInterval(() => {
      if (active) {
        loadRequests();
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadRequests]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  if (loading) {
    return (
      <h2>
        Loading Jobs...
      </h2>
    );
  }

  const activeRequests = requests.filter(
    (request) => request.status !== "Completed"
  );

  return (
    <div style={{ padding: "20px" }}>
      <button onClick={handleLogout}>Logout</button>

      <h1>Mechanic Dashboard</h1>
      {user?.name && <p>Signed in as: <strong>{user.name}</strong></p>}

      {error && (
        <p style={{ color: "red", margin: "12px 0" }}>
          {error}
        </p>
      )}

      {!error && activeRequests.length === 0 && (
        <p>No active jobs assigned to you yet.</p>
      )}

      {activeRequests.map((request) => (
        <div
          key={request.id}
          style={{
            border: "1px solid gray",
            padding: "15px",
            marginBottom: "15px"
          }}
        >
          <h3>
            {request.customerName}
          </h3>

          <p>
            Vehicle:
            {" "}
            {request.vehicleType}
          </p>

          <p>
            Problem:
            {" "}
            {request.problemType}
          </p>

          <p>
            <strong>
              Phone Number:
            </strong>
            {" "}
            {request.phoneNumber}
          </p>
          <p>
            <strong>
              Vehicle Number:
            </strong>
            {" "}
            {request.vehicleNumber}
          </p>

          <p>
            <strong>Priority:</strong>
            {" "}
            {request.priority}
          </p>

          <p>
            <strong>Description:</strong>
            {" "}
            {request.problemDescription}
          </p>
          <p>
            <strong>Requested At:</strong>
            {" "}
            {new Date(request.createdAt).toLocaleString()}
          </p>

          <p>
            Location:
            {" "}
            {request.location}
          </p>

          <p>
            Status: {request.status}
          </p>
          <br />

          {request.status === "Assigned" && (
            <button onClick={() => acceptJob(request.id)}>
              Accept Job
            </button>
          )}

          {request.status === "Accepted" && (
            <button onClick={() => updateStatus(request.id, "Repairing")}>
              Start Repair
            </button>
          )}

          {request.status === "Repairing" && (
            <button onClick={() => updateStatus(request.id, "Completed")}>
              Complete Job
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export default MechanicDashboard;