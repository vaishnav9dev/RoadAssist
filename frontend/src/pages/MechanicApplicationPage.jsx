import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/customer.css";

function MechanicApplicationPage() {
  const navigate = useNavigate();
  const { user, logout, refreshUser } = useAuth();

  const [fullName, setFullName] = useState(user?.name || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone || "");
  const [email, setEmail] = useState(user?.email || "");
  const [workshopName, setWorkshopName] = useState("");
  const [experience, setExperience] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;

    const loadStatus = async () => {
      try {
        const fresh = await refreshUser();
        if (active && fresh) {
          setFullName((prev) => prev || fresh.name || "");
          setPhoneNumber((prev) => prev || fresh.phone || "");
          setEmail((prev) => prev || fresh.email || "");
        }
      } catch (err) {
        if (active && err.status === 401) {
          await logout();
          navigate("/login", {
            replace: true,
            state: { authError: err.message }
          });
        }
      } finally {
        if (active) {
          setCheckingStatus(false);
        }
      }
    };

    loadStatus();

    return () => {
      active = false;
    };
  }, [logout, navigate, refreshUser]);

  const mechanicStatus = user?.mechanicStatus || null;
  const hasExistingApplication =
    mechanicStatus === "Pending" ||
    mechanicStatus === "Approved" ||
    mechanicStatus === "Rejected";

  const getStatusBadgeClass = (status) => {
    if (status === "Approved") return "completed-bg";
    if (status === "Rejected") return "rejected-bg";
    return "pending-bg";
  };

  const handleCaptureLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("Geolocation is not supported in your browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(String(Number(position.coords.latitude.toFixed(6))));
        setLongitude(String(Number(position.coords.longitude.toFixed(6))));
        setLocating(false);
      },
      () => {
        setError("Unable to capture workshop coordinates.");
        setLocating(false);
      }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (hasExistingApplication) {
      setError(`You have already submitted an application (current status: ${mechanicStatus}).`);
      return;
    }

    if (
      !fullName.trim() ||
      !phoneNumber.trim() ||
      !email.trim() ||
      !workshopName.trim() ||
      experience === "" ||
      !specialization ||
      !address.trim()
    ) {
      setError("Please fill in all required fields.");
      return;
    }

    if (!/^\d{10}$/.test(phoneNumber.trim())) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }

    const mechanicData = {
      fullName: fullName.trim(),
      phoneNumber: phoneNumber.trim(),
      email: email.trim(),
      workshopName: workshopName.trim(),
      experience: Number(experience),
      specialization,
      address: address.trim(),
      latitude: latitude !== "" ? Number(latitude) : null,
      longitude: longitude !== "" ? Number(longitude) : null
    };

    try {
      setLoading(true);
      setError("");
      setSuccess("");

      const response = await apiRequest("/apply-mechanic", {
        method: "POST",
        body: JSON.stringify(mechanicData)
      });

      setSuccess(
        response.message || "Mechanic application submitted successfully!"
      );

      setWorkshopName("");
      setExperience("");
      setSpecialization("");
      setAddress("");
      setLatitude("");
      setLongitude("");

      await refreshUser();
    } catch (err) {
      const message =
        err.message || "Unable to submit application. Please try again.";
      setError(message);

      if (err.status === 401) {
        await logout();
        navigate("/login", {
          replace: true,
          state: { authError: message }
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="customer-page">
      <Navbar />

      <main className="customer-container">
        <div className="customer-card" style={{ maxWidth: "700px", margin: "0 auto" }}>
          <h1 style={{ color: "#1e3a8a", marginBottom: "8px" }}>
            Become A RoadAssist Partner
          </h1>
          <p style={{ color: "#475569", marginBottom: "20px" }}>
            Submit your workshop details for administrator review. Your account remains a customer account until approved.
          </p>

          {error && (
            <div className="customer-alert customer-alert-error" role="alert">
              {error}
            </div>
          )}

          {success && (
            <div className="customer-alert customer-alert-success" role="status">
              {success}
            </div>
          )}

          {checkingStatus ? (
            <div className="customer-loading" style={{ padding: "30px 10px" }}>
              <div className="customer-spinner" aria-hidden="true" />
              <p>Checking your application status...</p>
            </div>
          ) : hasExistingApplication ? (
            <div className="application-status-box">
              <div className="application-status-row">
                <span className="application-status-label">
                  Current Application Status
                </span>
                <span className={`status-badge ${getStatusBadgeClass(mechanicStatus)}`}>
                  {mechanicStatus}
                </span>
              </div>

              {mechanicStatus === "Pending" && (
                <p className="application-status-note">
                  Your mechanic application has been submitted and is waiting for administrator review. You cannot submit another application while it is pending.
                </p>
              )}

              {mechanicStatus === "Approved" && (
                <p className="application-status-note">
                  Your application has been approved. Please use your Mechanic Dashboard to manage assigned jobs.
                </p>
              )}

              {mechanicStatus === "Rejected" && (
                <p className="application-status-note">
                  Your previous mechanic application was rejected. Each account can submit one application under current MVP rules.
                </p>
              )}

              <button
                type="button"
                className="action-btn action-btn-primary"
                style={{ marginTop: "18px" }}
                onClick={() => navigate("/customer")}
              >
                Back to Customer Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mechanic-application" style={{ display: "grid", gap: "14px" }}>
              <input
                type="text"
                placeholder="Full Name *"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <input
                type="tel"
                placeholder="Phone Number (10 digits) *"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                maxLength={10}
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <input
                type="email"
                placeholder="Email *"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <input
                type="text"
                placeholder="Workshop Name *"
                value={workshopName}
                onChange={(e) => setWorkshopName(e.target.value)}
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <input
                type="number"
                placeholder="Experience (Years) *"
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                min="0"
                max="70"
                step="1"
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <select
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                required
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }}
              >
                <option value="">Select Specialization *</option>
                <option value="Bike Repair">Bike Repair</option>
                <option value="Car Repair">Car Repair</option>
                <option value="Puncture Repair">Puncture Repair</option>
                <option value="Battery Support">Battery Support</option>
                <option value="EV Service">EV Service</option>
                <option value="Fuel Delivery">Fuel Delivery</option>
                <option value="Tow Service">Tow Service</option>
              </select>

              <textarea
                placeholder="Workshop Address *"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                rows="4"
                style={{ padding: "12px", borderRadius: "10px", border: "1px solid #cbd5e1" }}
              />

              <button
                type="button"
                className="action-btn action-btn-primary"
                onClick={handleCaptureLocation}
                disabled={locating}
              >
                {locating ? "Capturing Coordinates..." : "Capture Optional Workshop Coordinates"}
              </button>

              {latitude && longitude && (
                <p style={{ fontSize: "13px", color: "#334155" }}>
                  Workshop coordinates: {latitude}, {longitude}
                </p>
              )}

              <button type="submit" className="action-btn action-btn-success" disabled={loading}>
                {loading ? "Submitting..." : "Submit Application"}
              </button>

              <button
                type="button"
                className="action-btn action-btn-primary"
                onClick={() => navigate("/customer")}
              >
                Back to Customer Dashboard
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

export default MechanicApplicationPage;
