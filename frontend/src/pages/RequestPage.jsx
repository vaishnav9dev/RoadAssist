import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/request.css";

function RequestPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [customerName, setCustomerName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  const [vehicleType, setVehicleType] = useState("");
  const [vehicleBrand, setVehicleBrand] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  //Future feature
  const [vehiclePhoto, setVehiclePhoto] =useState(null);

  const [problemType, setProblemType] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [serviceTime, setServiceTime] =useState("");
  const [priority, setPriority] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");

  const getCurrentLocation = () => {

  navigator.geolocation.getCurrentPosition(

    (position) => {

      setLatitude(
        position.coords.latitude
      );

      setLongitude(
        position.coords.longitude
      );

      setLocation(
        `Lat: ${position.coords.latitude},
         Lng: ${position.coords.longitude}`
      );

    },

    (error) => {
      alert(
        "Unable to fetch location"
      );
    }

  );

};

  const handleSubmit = async () => {

    setLoading(true);

    if(customerName===""){

    alert("Enter Customer Name");

    return;

}

if(phoneNumber.length!==10){

    alert("Phone Number must contain 10 digits");

    return;

}

  if(vehicleNumber===""){

    alert("Enter Vehicle Number");

    return;

}

  if(problemDescription===""){

    alert("Describe the problem");

    return;

}

    const requestData = {
    customerName,
    phoneNumber,

    vehicleType,
    vehicleBrand,
    vehicleModel,
    vehicleNumber,

    problemType,
    problemDescription,
    serviceTime,
    priority,

    location,
    latitude,
    longitude
};

    try {
      setError("");
      await apiRequest("/request-mechanic", {
        method: "POST",
        body: JSON.stringify(requestData)
      });

      navigate("/success");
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

  return (
  <>
  <Navbar />
  <div className="request-container">

    <h1>Request Roadside Assistance</h1>

    {error && (
      <p style={{ color: "red", marginBottom: "12px" }}>
        {error}
      </p>
    )}

    <input
      type="text"
      placeholder="Customer Name"
      value={customerName}
      onChange={(e) =>
        setCustomerName(e.target.value)
      }
    />
    

    <input
      type="text"
      placeholder="Phone Number"
      value={phoneNumber}
      onChange={(e) =>
        setPhoneNumber(e.target.value)
      }
    />

    <select
      value={vehicleType}
      onChange={(e) =>
        setVehicleType(e.target.value)
      }
    >
      <option value="">
        Select Vehicle Type
      </option>

      <option>Bike</option>
      <option>Scooter</option>
      <option>Car</option>
      <option>Truck</option>
      <option>Bus</option>
      <option>EV Bike</option>
      <option>EV Car</option>
    </select>

    <input
      type="text"
      placeholder="Vehicle Brand"
      value={vehicleBrand}
      onChange={(e) =>
        setVehicleBrand(e.target.value)
      }
    />

    <input
      type="text"
      placeholder="Vehicle Model"
      value={vehicleModel}
      onChange={(e) =>
        setVehicleModel(e.target.value)
      }
    />

    <input
      type="text"
      placeholder="Vehicle Number"
      value={vehicleNumber}
      onChange={(e) =>
        setVehicleNumber(e.target.value)
      }
    />

    <select
      value={problemType}
      onChange={(e) =>
        setProblemType(e.target.value)
      }
    >
      <option value="">
        Select Problem Type
      </option>

      <option>Puncture Repair</option>
      <option>Fuel Delivery</option>
      <option>Battery Support</option>
      <option>Engine Breakdown</option>
      <option>EV Charging</option>
      <option>Towing Service</option>
      <option>Other</option>
    </select>

    <textarea
      placeholder="Describe the problem in detail"
      value={problemDescription}
      onChange={(e) =>
        setProblemDescription(e.target.value)
      }
      rows="5"
    />
    <input
  type="file"
  onChange={(e) =>
    setVehiclePhoto(e.target.files[0])
  }
/>
    <select
    
  value={serviceTime}
  onChange={(e) =>
    setServiceTime(e.target.value)
  }
    >
  <option value="">
    Service Time
  </option>

  <option>Immediately</option>

  <option>Within 1 Hour</option>

  <option>Schedule Later</option>
</select>

  <select
  value={priority}
  onChange={(e) =>
    setPriority(e.target.value)
  }
  >
  <option value="">
    Select Priority
  </option>

  <option>Normal</option>
  <option>Urgent</option>
  <option>Emergency</option>
  </select>

    <input
      type="text"
      placeholder="Current Location"
      value={location}
      onChange={(e) =>
        setLocation(e.target.value)
      }
    />

    <button
  type="button"
  onClick={getCurrentLocation}
>
  Use Current Location
</button>


<button
disabled={loading}
onClick={handleSubmit}
>
{
loading
?
"Submitting..."
:
"Request Assistance"
}
</button>

  </div>
  </>
);
}

export default RequestPage;