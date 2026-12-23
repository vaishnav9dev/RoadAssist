import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import { IconExternalLink, IconMapPin } from "../components/Icons";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/request.css";

const FALLBACK_SERVICES = [
  "Puncture Repair",
  "Fuel Delivery",
  "Battery Support",
  "EV Charging",
  "Towing Service"
];

const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function RequestPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [services, setServices] = useState(FALLBACK_SERVICES);
  const [customerName, setCustomerName] = useState(user?.name || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone || "");
  const [vehicleType, setVehicleType] = useState("Bike");
  const [vehicleBrand, setVehicleBrand] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehiclePhoto, setVehiclePhoto] = useState(null);

  const [problemType, setProblemType] = useState("Puncture Repair");
  const [problemDescription, setProblemDescription] = useState("");
  const [serviceTime, setServiceTime] = useState("Immediately");
  const [priority, setPriority] = useState("Normal");

  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [locating, setLocating] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [photoUploadsEnabled, setPhotoUploadsEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const data = await apiRequest("/services");
        if (active && Array.isArray(data) && data.length > 0) {
          setServices(data);
        }
      } catch {
        // Keep core fallback list if services endpoint fails briefly.
      }
      try {
        const config = await apiRequest("/public-config");
        if (active) {
          setPhotoUploadsEnabled(Boolean(config?.photoUploadsEnabled));
        }
      } catch {
        if (active) {
          setPhotoUploadsEnabled(false);
        }
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const getCurrentLocation = () => {
    setError("");
    setInfo("");

    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser. Please enter your address manually.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLatitude(String(lat));
        setLongitude(String(lng));
        if (!location.trim()) {
          setLocation(`Lat: ${lat}, Lng: ${lng}`);
        }
        setInfo("Current coordinates captured. You can also add a landmark or street address.");
        setLocating(false);
      },
      () => {
        setError("Unable to retrieve your current location. Please allow location access or enter your address manually.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoChange = (e) => {
    setError("");
    const file = e.target.files?.[0] || null;
    if (!file) {
      setVehiclePhoto(null);
      return;
    }

    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      setError("Please select a JPEG, PNG, or WebP image file.");
      e.target.value = "";
      setVehiclePhoto(null);
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      setError("Vehicle photo must be 5 MB or smaller.");
      e.target.value = "";
      setVehiclePhoto(null);
      return;
    }

    setVehiclePhoto(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    const trimmedName = customerName.trim();
    const trimmedPhone = phoneNumber.trim();
    const trimmedVehicleNumber = vehicleNumber.trim().toUpperCase();
    const trimmedDescription = problemDescription.trim();
    const trimmedLocation = location.trim();

    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }
    if (!/^\d{10}$/.test(trimmedPhone)) {
      setError("Phone number must contain exactly 10 digits.");
      return;
    }
    if (!vehicleType) {
      setError("Please select a vehicle type.");
      return;
    }
    if (!trimmedVehicleNumber) {
      setError("Please enter your vehicle registration number.");
      return;
    }
    if (!problemType) {
      setError("Please select a problem category.");
      return;
    }
    if (!trimmedDescription) {
      setError("Please describe the problem.");
      return;
    }
    if (!trimmedLocation && (!latitude || !longitude)) {
      setError("Please enter your service location or capture current coordinates.");
      return;
    }

    try {
      setLoading(true);

      let response;
      if (photoUploadsEnabled && vehiclePhoto) {
        const formData = new FormData();
        formData.append("customerName", trimmedName);
        formData.append("phoneNumber", trimmedPhone);
        formData.append("vehicleType", vehicleType);
        formData.append("vehicleBrand", vehicleBrand.trim());
        formData.append("vehicleModel", vehicleModel.trim());
        formData.append("vehicleNumber", trimmedVehicleNumber);
        formData.append("problemType", problemType);
        formData.append("problemDescription", trimmedDescription);
        formData.append("serviceTime", serviceTime);
        formData.append("priority", priority);
        formData.append("location", trimmedLocation);
        if (latitude !== "") formData.append("latitude", String(latitude));
        if (longitude !== "") formData.append("longitude", String(longitude));
        formData.append("photo", vehiclePhoto);

        response = await apiRequest("/request-mechanic", {
          method: "POST",
          body: formData
        });
      } else {
        response = await apiRequest("/request-mechanic", {
          method: "POST",
          body: JSON.stringify({
            customerName: trimmedName,
            phoneNumber: trimmedPhone,
            vehicleType,
            vehicleBrand: vehicleBrand.trim(),
            vehicleModel: vehicleModel.trim(),
            vehicleNumber: trimmedVehicleNumber,
            problemType,
            problemDescription: trimmedDescription,
            serviceTime,
            priority,
            location: trimmedLocation,
            latitude: latitude !== "" ? Number(latitude) : null,
            longitude: longitude !== "" ? Number(longitude) : null
          })
        });
      }

      navigate("/success", {
        state: { requestId: response?.request?.id || null }
      });
    } catch (err) {
      const message = err.message || "Unable to submit request.";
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

  const mapPreviewUrl = buildOpenStreetMapUrl({
    latitude,
    longitude,
    address: location
  });

  return (
    <div className="ra-page">
      <Navbar />
      <main className="ra-main">
        <div className="ra-form-shell">
          <header className="ra-page-header">
            <div>
              <h1>Request Roadside Assistance</h1>
              <p className="ra-page-subtitle">
                Share your vehicle details and location so an administrator can
                assign an available approved mechanic.
              </p>
            </div>
            <Link to="/customer" className="ra-btn ra-btn-secondary ra-btn-sm">
              Back to Dashboard
            </Link>
          </header>

          <Alert variant="error">{error}</Alert>
          <Alert variant="success">{info}</Alert>

          <form className="ra-form-stack" onSubmit={handleSubmit}>
            <section className="ra-form-card">
              <div className="ra-form-card-head">
                <h2>Contact Information</h2>
                <p>Used by the assigned mechanic to reach you on arrival.</p>
              </div>
              <div className="ra-form-grid-2">
                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-name">
                    Full Name *
                  </label>
                  <input
                    id="req-name"
                    className="ra-input"
                    type="text"
                    placeholder="Customer Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                  />
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-phone">
                    Phone Number (10 digits) *
                  </label>
                  <input
                    id="req-phone"
                    className="ra-input"
                    type="tel"
                    placeholder="10-digit mobile number"
                    maxLength={10}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    required
                  />
                </div>
              </div>
            </section>

            <section className="ra-form-card">
              <div className="ra-form-card-head">
                <h2>Vehicle Details</h2>
                <p>Helps the mechanic carry the right tools and parts.</p>
              </div>
              <div className="ra-form-grid-2">
                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-vtype">
                    Vehicle Type *
                  </label>
                  <select
                    id="req-vtype"
                    className="ra-select"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    required
                  >
                    <option value="Bike">Bike</option>
                    <option value="Car">Car</option>
                    <option value="Scooter">Scooter</option>
                    <option value="EV Bike">EV Bike</option>
                    <option value="EV Car">EV Car</option>
                    <option value="Truck">Truck</option>
                    <option value="Bus">Bus</option>
                  </select>
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-vnum">
                    Registration Number *
                  </label>
                  <input
                    id="req-vnum"
                    className="ra-input ra-mono"
                    type="text"
                    placeholder="e.g., TN 01 AB 1234"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    required
                  />
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-brand">
                    Vehicle Brand
                  </label>
                  <input
                    id="req-brand"
                    className="ra-input"
                    type="text"
                    placeholder="e.g., Honda, Hyundai, Ola"
                    value={vehicleBrand}
                    onChange={(e) => setVehicleBrand(e.target.value)}
                  />
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-model">
                    Vehicle Model
                  </label>
                  <input
                    id="req-model"
                    className="ra-input"
                    type="text"
                    placeholder="e.g., Activa, i20, S1"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                  />
                </div>
              </div>
            </section>

            <section className="ra-form-card">
              <div className="ra-form-card-head">
                <h2>Issue &amp; Urgency</h2>
                <p>
                  {photoUploadsEnabled
                    ? "Describe what happened and attach an optional photo."
                    : "Describe what happened to help the mechanic prepare."}
                </p>
              </div>
              <div className="ra-form-grid-2">
                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-problem">
                    Problem Category *
                  </label>
                  <select
                    id="req-problem"
                    className="ra-select"
                    value={problemType}
                    onChange={(e) => setProblemType(e.target.value)}
                    required
                  >
                    {services.map((service) => (
                      <option key={service} value={service}>
                        {service}
                      </option>
                    ))}
                    <option value="Engine Breakdown">Engine Breakdown</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-priority">
                    Priority Level
                  </label>
                  <select
                    id="req-priority"
                    className="ra-select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Emergency">Emergency</option>
                  </select>
                </div>

                <div className="ra-field ra-form-span-2">
                  <label className="ra-label" htmlFor="req-desc">
                    Problem Description *
                  </label>
                  <textarea
                    id="req-desc"
                    className="ra-textarea"
                    placeholder="Describe what happened and any helpful details for the mechanic"
                    value={problemDescription}
                    onChange={(e) => setProblemDescription(e.target.value)}
                    rows={4}
                    required
                  />
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-time">
                    Preferred Service Time
                  </label>
                  <select
                    id="req-time"
                    className="ra-select"
                    value={serviceTime}
                    onChange={(e) => setServiceTime(e.target.value)}
                  >
                    <option value="Immediately">Immediately</option>
                    <option value="Within 1 Hour">Within 1 Hour</option>
                    <option value="Schedule Later">Schedule Later</option>
                  </select>
                </div>

                <div className="ra-field">
                  <label className="ra-label" htmlFor="req-photo">
                    Optional Vehicle Photo
                  </label>
                  <input
                    id="req-photo"
                    className="ra-input ra-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    disabled={!photoUploadsEnabled}
                  />
                  <span className="ra-file-meta">
                    {!photoUploadsEnabled
                      ? "Photo uploads are temporarily unavailable during beta. Please describe the issue above instead."
                      : vehiclePhoto
                        ? `Selected: ${vehiclePhoto.name} (${Math.round(vehiclePhoto.size / 1024)} KB)`
                        : "JPEG, PNG, or WebP — max 5 MB"}
                  </span>
                </div>
              </div>
            </section>

            <section className="ra-form-card">
              <div className="ra-form-card-head">
                <h2>Service Location</h2>
                <p>Enter a clear street address/landmark or capture coordinates.</p>
              </div>
              <div className="ra-field">
                <label className="ra-label" htmlFor="req-loc">
                  Address or Landmark *
                </label>
                <input
                  id="req-loc"
                  className="ra-input"
                  type="text"
                  placeholder="Street address, area, or nearby landmark"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <div className="ra-location-bar">
                <button
                  type="button"
                  className="ra-btn ra-btn-secondary ra-btn-sm"
                  onClick={getCurrentLocation}
                  disabled={locating}
                >
                  <IconMapPin size={15} />
                  {locating ? "Fetching Location..." : "Use Current Location"}
                </button>

                {latitude && longitude && (
                  <span className="ra-file-meta ra-mono">
                    {latitude}, {longitude}
                  </span>
                )}

                {mapPreviewUrl && (
                  <a
                    href={mapPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ra-link-inline"
                  >
                    Preview on OpenStreetMap
                    <IconExternalLink size={13} />
                  </a>
                )}
              </div>
            </section>

            <div className="ra-form-actions">
              <Link to="/customer" className="ra-btn ra-btn-secondary">
                Cancel
              </Link>
              <button
                type="submit"
                className="ra-btn ra-btn-success ra-btn-lg"
                disabled={loading}
              >
                {loading ? "Submitting Request..." : "Submit Assistance Request"}
              </button>
            </div>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default RequestPage;