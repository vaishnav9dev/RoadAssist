import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import StatusBadge from "../components/StatusBadge";
import { IconMapPin } from "../components/Icons";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/request.css";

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
    <div className="ra-page">
      <Navbar />

      <main className="ra-main">
        <div className="ra-form-shell">
          <header className="ra-page-header">
            <div>
              <h1>Become a RoadAssist Partner</h1>
              <p className="ra-page-subtitle">
                Submit your workshop details for administrator review. Your
                account remains a customer account until approved.
              </p>
            </div>
            <Link to="/customer" className="ra-btn ra-btn-secondary ra-btn-sm">
              Back to Dashboard
            </Link>
          </header>

          <Alert variant="error">{error}</Alert>
          <Alert variant="success">{success}</Alert>

          {checkingStatus ? (
            <div className="ra-card">
              <div className="ra-loading">
                <div className="ra-spinner" aria-hidden="true" />
                <p>Checking your application status...</p>
              </div>
            </div>
          ) : hasExistingApplication ? (
            <section className="ra-card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                  marginBottom: "14px"
                }}
              >
                <h2 style={{ fontSize: "19px" }}>Current Application Status</h2>
                <StatusBadge label={mechanicStatus} />
              </div>

              {mechanicStatus === "Pending" && (
                <p className="ra-page-subtitle">
                  Your mechanic application has been submitted and is waiting for
                  administrator review. You cannot submit another application
                  while it is pending.
                </p>
              )}

              {mechanicStatus === "Approved" && (
                <p className="ra-page-subtitle">
                  Your application has been approved. You retain full customer
                  access and can switch to the Mechanic Dashboard anytime to
                  manage assigned jobs.
                </p>
              )}

              {mechanicStatus === "Rejected" && (
                <p className="ra-page-subtitle">
                  Your previous mechanic application was rejected. Each account
                  can submit one application under current MVP rules.
                </p>
              )}

              <div style={{ marginTop: "20px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                {mechanicStatus === "Approved" && (
                  <button
                    type="button"
                    className="ra-btn ra-btn-success"
                    onClick={() => navigate("/mechanic")}
                  >
                    Open Mechanic Dashboard
                  </button>
                )}
                <button
                  type="button"
                  className="ra-btn ra-btn-primary"
                  onClick={() => navigate("/customer")}
                >
                  Back to Customer Dashboard
                </button>
              </div>
            </section>
          ) : (
            <form className="ra-form-stack" onSubmit={handleSubmit}>
              <section className="ra-form-card">
                <div className="ra-form-card-head">
                  <h2>Applicant Details</h2>
                  <p>Provide accurate contact details for verification.</p>
                </div>
                <div className="ra-form-grid-2">
                  <div className="ra-field">
                    <label className="ra-label" htmlFor="app-name">
                      Full Name *
                    </label>
                    <input
                      id="app-name"
                      className="ra-input"
                      type="text"
                      placeholder="Full Name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="ra-field">
                    <label className="ra-label" htmlFor="app-phone">
                      Phone Number (10 digits) *
                    </label>
                    <input
                      id="app-phone"
                      className="ra-input"
                      type="tel"
                      placeholder="10-digit mobile number"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      maxLength={10}
                      required
                    />
                  </div>

                  <div className="ra-field ra-form-span-2">
                    <label className="ra-label" htmlFor="app-email">
                      Email Address *
                    </label>
                    <input
                      id="app-email"
                      className="ra-input"
                      type="email"
                      placeholder="workshop@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </section>

              <section className="ra-form-card">
                <div className="ra-form-card-head">
                  <h2>Workshop Profile</h2>
                  <p>Tell administrators about your experience and specialty.</p>
                </div>
                <div className="ra-form-grid-2">
                  <div className="ra-field ra-form-span-2">
                    <label className="ra-label" htmlFor="app-workshop">
                      Workshop Name *
                    </label>
                    <input
                      id="app-workshop"
                      className="ra-input"
                      type="text"
                      placeholder="e.g., Central Auto Care"
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="ra-field">
                    <label className="ra-label" htmlFor="app-exp">
                      Experience (Years) *
                    </label>
                    <input
                      id="app-exp"
                      className="ra-input"
                      type="number"
                      placeholder="e.g., 5"
                      value={experience}
                      onChange={(e) => setExperience(e.target.value)}
                      min="0"
                      max="70"
                      step="1"
                      required
                    />
                  </div>

                  <div className="ra-field">
                    <label className="ra-label" htmlFor="app-spec">
                      Primary Specialization *
                    </label>
                    <select
                      id="app-spec"
                      className="ra-select"
                      value={specialization}
                      onChange={(e) => setSpecialization(e.target.value)}
                      required
                    >
                      <option value="">Select Specialization</option>
                      <option value="Bike Repair">Bike Repair</option>
                      <option value="Car Repair">Car Repair</option>
                      <option value="Puncture Repair">Puncture Repair</option>
                      <option value="Battery Support">Battery Support</option>
                      <option value="EV Service">EV Service</option>
                      <option value="Fuel Delivery">Fuel Delivery</option>
                      <option value="Tow Service">Tow Service</option>
                    </select>
                  </div>

                  <div className="ra-field ra-form-span-2">
                    <label className="ra-label" htmlFor="app-address">
                      Workshop Address *
                    </label>
                    <textarea
                      id="app-address"
                      className="ra-textarea"
                      placeholder="Full workshop street address and area"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                      rows={3}
                    />
                  </div>
                </div>

                <div className="ra-location-bar">
                  <button
                    type="button"
                    className="ra-btn ra-btn-secondary ra-btn-sm"
                    onClick={handleCaptureLocation}
                    disabled={locating}
                  >
                    <IconMapPin size={15} />
                    {locating
                      ? "Capturing Coordinates..."
                      : "Capture Optional Workshop Coordinates"}
                  </button>

                  {latitude && longitude && (
                    <span className="ra-file-meta ra-mono">
                      {latitude}, {longitude}
                    </span>
                  )}
                </div>
              </section>

              <div className="ra-form-actions">
                <button
                  type="button"
                  className="ra-btn ra-btn-secondary"
                  onClick={() => navigate("/customer")}
                >
                  Back to Customer Dashboard
                </button>
                <button
                  type="submit"
                  className="ra-btn ra-btn-success ra-btn-lg"
                  disabled={loading}
                >
                  {loading ? "Submitting..." : "Submit Application"}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default MechanicApplicationPage;
