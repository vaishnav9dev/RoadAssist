import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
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

  useEffect(() => {
    let active = true;
    const loadServices = async () => {
      try {
        const data = await apiRequest("/services");
        if (active && Array.isArray(data) && data.length > 0) {
          setServices(data);
        }
      } catch {
        // Keep core fallback list if services endpoint fails briefly.
      }
    };
    loadServices();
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
      if (vehiclePhoto) {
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
    <>
      <Navbar />
      <div className="request-page">
        <div className="request-container">
          <h1>Request Roadside Assistance</h1>
          <p className="request-subtitle">
            Share your vehicle details and location so an administrator can assign an available approved mechanic.
          </p>

          {error && (
            <div className="customer-alert customer-alert-error" role="alert">
              {error}
            </div>
          )}

          {info && (
            <div className="customer-alert customer-alert-success" role="status">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <section className="form-section">
              <h2>Contact Information</h2>
              <label htmlFor="req-name">Full Name *</label>
              <input
                id="req-name"
                type="text"
                placeholder="Customer Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />

              <label htmlFor="req-phone">Phone Number (10 digits) *</label>
              <input
                id="req-phone"
                type="tel"
                placeholder="10-digit mobile number"
                maxLength={10}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
              />
            </section>

            <section className="form-section">
              <h2>Vehicle Details</h2>
              <label htmlFor="req-vtype">Vehicle Type *</label>
              <select
                id="req-vtype"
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

              <label htmlFor="req-brand">Vehicle Brand</label>
              <input
                id="req-brand"
                type="text"
                placeholder="e.g., Honda, Hyundai, Ola"
                value={vehicleBrand}
                onChange={(e) => setVehicleBrand(e.target.value)}
              />

              <label htmlFor="req-model">Vehicle Model</label>
              <input
                id="req-model"
                type="text"
                placeholder="e.g., Activa, i20, S1"
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
              />

              <label htmlFor="req-vnum">Vehicle Registration Number *</label>
              <input
                id="req-vnum"
                type="text"
                placeholder="e.g., TN 01 AB 1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                required
              />
            </section>

            <section className="form-section">
              <h2>Issue & Urgency</h2>
              <label htmlFor="req-problem">Problem Category *</label>
              <select
                id="req-problem"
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

              <label htmlFor="req-desc">Problem Description *</label>
              <textarea
                id="req-desc"
                placeholder="Describe what happened and any helpful details for the mechanic"
                value={problemDescription}
                onChange={(e) => setProblemDescription(e.target.value)}
                rows={4}
                required
              />

              <label htmlFor="req-photo">Optional Vehicle Photo (JPEG, PNG, WebP — max 5 MB)</label>
              <input
                id="req-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoChange}
              />
              {vehiclePhoto && (
                <p style={{ fontSize: "13px", color: "#475569", marginBottom: "12px" }}>
                  Selected photo: {vehiclePhoto.name} ({Math.round(vehiclePhoto.size / 1024)} KB)
                </p>
              )}

              <label htmlFor="req-time">Preferred Service Time</label>
              <select
                id="req-time"
                value={serviceTime}
                onChange={(e) => setServiceTime(e.target.value)}
              >
                <option value="Immediately">Immediately</option>
                <option value="Within 1 Hour">Within 1 Hour</option>
                <option value="Schedule Later">Schedule Later</option>
              </select>

              <label htmlFor="req-priority">Priority Level</label>
              <select
                id="req-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="Normal">Normal</option>
                <option value="Urgent">Urgent</option>
                <option value="Emergency">Emergency</option>
              </select>
            </section>

            <section className="form-section">
              <h2>Service Location</h2>
              <label htmlFor="req-loc">Address or Landmark *</label>
              <input
                id="req-loc"
                type="text"
                placeholder="Street address, area, or nearby landmark"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />

              <button
                type="button"
                onClick={getCurrentLocation}
                disabled={locating}
                style={{ marginBottom: "12px", background: "#0f766e" }}
              >
                {locating ? "Fetching Location..." : "Use Current Location"}
              </button>

              {latitude && longitude && (
                <p style={{ fontSize: "13px", color: "#334155", marginBottom: "8px" }}>
                  Coordinates captured: {latitude}, {longitude}
                  {mapPreviewUrl && (
                    <>
                      {" • "}
                      <a href={mapPreviewUrl} target="_blank" rel="noopener noreferrer">
                        Preview on OpenStreetMap
                      </a>
                    </>
                  )}
                </p>
              )}
            </section>

            <button type="submit" disabled={loading}>
              {loading ? "Submitting Request..." : "Submit Request"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

export default RequestPage;