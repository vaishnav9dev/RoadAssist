
import { useEffect, useState } from "react";
import "../styles/admin.css";
import { apiRequest } from "../services/api";

function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [mechanics, setMechanics] = useState([]);
  const [selectedMechanic, setSelectedMechanic] = useState({});
  const [search, setSearch] = useState("");

  const getStatusColor = (status) => {
    switch (status) {
      case "Pending": return "gold";
      case "Accepted": return "dodgerblue";
      case "Assigned": return "orange";
      case "Completed": return "green";
      case "Approved": return "green";
      case "Repairing": return "purple";
      case "Rejected": return "red";
      default: return "gray";
    }
  };

  // Load customer requests
  const loadRequests = async () => {
    try {
      const data = await apiRequest("/requests");

      if (!Array.isArray(data)) {
        throw new Error("Invalid requests response.");
      }

      setRequests(data);
    } catch (error) {
      console.error("Loading requests failed:", error);
      setRequests([]);
      alert(error.message);
    }
  };

  // Load mechanic applications
  const loadMechanics = async () => {
    try {
      const data = await apiRequest("/mechanic-applications");

      console.log("MECHANIC APPLICATIONS:", data);

      if (!Array.isArray(data)) {
        throw new Error("Invalid mechanic applications response.");
      }

      setMechanics(data);
    } catch (error) {
      console.error("Loading mechanics failed:", error);
      setMechanics([]);
      alert(error.message);
    }
  };

  // Delete customer request
  const deleteRequest = async (id) => {
    if (!window.confirm("Are you sure you want to delete this request?")) {
      return;
    }

    try {
      const data = await apiRequest(`/delete-request/${id}`, {
        method: "DELETE"
      });

      alert(data.message || "Request deleted.");
      await loadRequests();
    } catch (error) {
      alert(error.message);
    }
  };

  // Approve mechanic
  const approveMechanic = async (id) => {
    try {
      const data = await apiRequest(`/approve-mechanic/${id}`, {
        method: "PUT"
      });

      alert(data.message || "Mechanic approved.");
      await loadMechanics();
    } catch (error) {
      alert(error.message);
    }
  };

  // Reject mechanic
  const rejectMechanic = async (id) => {
    try {
      const data = await apiRequest(`/reject-mechanic/${id}`, {
        method: "PUT"
      });

      alert(data.message || "Mechanic rejected.");
      await loadMechanics();
    } catch (error) {
      alert(error.message);
    }
  };

  // Assign mechanic to a customer request
  const assignMechanic = async (requestId) => {
    const mechanicId = selectedMechanic[requestId];

    if (!mechanicId) {
      alert("Please select a mechanic.");
      return;
    }

    try {
      const data = await apiRequest(`/assign-request/${requestId}`, {
        method: "PUT",
        body: JSON.stringify({
          mechanicId: Number(mechanicId)
        })
      });

      alert(data.message || "Mechanic assigned successfully.");
      await loadRequests();
    } catch (error) {
      alert(error.message);
    }
  };

  // Load dashboard data
  useEffect(() => {
    const loadDashboard = async () => {
      setLoading(true);

      await Promise.all([
        loadRequests(),
        loadMechanics()
      ]);

      setLoading(false);
    };

    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="admin-container">
        <h1>Loading Dashboard...</h1>
      </div>
    );
  }

  const filteredRequests = requests.filter((request) =>
    (request.customerName || "")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="admin-container">
      <h1>Admin Dashboard</h1>

      <hr />

      {/* Dashboard Summary */}
      <div className="dashboard-summary">
        <div className="summary-card">
          <h3>Total Requests</h3>
          <h1>{requests.length}</h1>
        </div>

        <div className="summary-card">
          <h3>Mechanic Applications</h3>
          <h1>{mechanics.length}</h1>
        </div>
      </div>

      {/* Customer Requests */}
      <h1>Customer Requests</h1>

      <input
        className="search-box"
        type="text"
        placeholder="Search Customer Name"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {filteredRequests.length === 0 ? (
        <p>No customer requests found.</p>
      ) : (
        filteredRequests.map((request) => (
          <div className="admin-card" key={request.id}>
            <h3>{request.customerName}</h3>

            <p><strong>Phone:</strong> {request.phoneNumber}</p>
            <p><strong>Vehicle:</strong> {request.vehicleType}</p>
            <p><strong>Brand:</strong> {request.vehicleBrand}</p>
            <p><strong>Model:</strong> {request.vehicleModel}</p>
            <p><strong>Vehicle No:</strong> {request.vehicleNumber}</p>
            <p><strong>Problem:</strong> {request.problemType}</p>
            <p><strong>Description:</strong> {request.problemDescription}</p>
            <p>
              <strong>Requested At:</strong>{" "}
              {request.createdAt
                ? new Date(request.createdAt).toLocaleString()
                : "Not available"}
            </p>
            <p><strong>Location:</strong> {request.location}</p>

            <p>
              <strong>Status:</strong>{" "}
              <span
                style={{
                  backgroundColor: getStatusColor(request.status),
                  color: "white",
                  padding: "5px 12px",
                  borderRadius: "20px",
                  marginLeft: "10px",
                  fontWeight: "bold"
                }}
              >
                {request.status}
              </span>
            </p>

            <label>Assign Mechanic</label>

            <br /><br />

            <select
              value={selectedMechanic[request.id] || ""}
              onChange={(e) =>
                setSelectedMechanic({
                  ...selectedMechanic,
                  [request.id]: e.target.value
                })
              }
              disabled={request.status !== "Pending"}
            >
              <option value="">Select Mechanic</option>

              {mechanics
                .filter((mechanic) => mechanic.status === "Approved")
                .map((mechanic) => (
                  <option key={mechanic.id} value={mechanic.id}>
                    {mechanic.fullName}
                  </option>
                ))}
            </select>

            <br /><br />

            <button
              onClick={() => assignMechanic(request.id)}
              disabled={request.status !== "Pending"}
            >
              Assign Mechanic
            </button>

            <br /><br />

            <button onClick={() => deleteRequest(request.id)}>
              Delete Request
            </button>
          </div>
        ))
      )}

      <hr />

      {/* Mechanic Applications */}
      <h1>Mechanic Applications</h1>

      <h2>Total Applications: {mechanics.length}</h2>

      {mechanics.length === 0 ? (
        <p>No mechanic applications found.</p>
      ) : (
        mechanics.map((mechanic) => (
          <div className="admin-card" key={mechanic.id}>
            <h3>{mechanic.fullName}</h3>

            <p><strong>Phone:</strong> {mechanic.phoneNumber}</p>
            <p><strong>Email:</strong> {mechanic.email}</p>
            <p><strong>Workshop:</strong> {mechanic.workshopName}</p>
            <p><strong>Experience:</strong> {mechanic.experience} Years</p>
            <p><strong>Specialization:</strong> {mechanic.specialization}</p>
            <p><strong>Address:</strong> {mechanic.address}</p>

            <p>
              <strong>Status:</strong>{" "}
              <span
                style={{
                  backgroundColor: getStatusColor(mechanic.status),
                  color: "white",
                  padding: "5px 12px",
                  borderRadius: "20px",
                  marginLeft: "10px",
                  fontWeight: "bold"
                }}
              >
                {mechanic.status}
              </span>
            </p>

            {mechanic.status === "Pending" && (
              <>
                <button onClick={() => approveMechanic(mechanic.id)}>
                  Approve
                </button>

                <button
                  style={{ marginLeft: "10px" }}
                  onClick={() => rejectMechanic(mechanic.id)}
                >
                  Reject
                </button>
              </>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export default AdminDashboard;
