
import { useState } from "react";
import { apiRequest } from "../services/api";

function MechanicApplicationPage() {
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [experience, setExperience] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (
      !fullName.trim() ||
      !phoneNumber.trim() ||
      !email.trim() ||
      !workshopName.trim() ||
      experience === "" ||
      !specialization ||
      !address.trim()
    ) {
      alert("Please fill in all fields.");
      return;
    }

    if (!/^\d{10}$/.test(phoneNumber.trim())) {
      alert("Please enter a valid 10-digit phone number.");
      return;
    }

    const mechanicData = {
      fullName: fullName.trim(),
      phoneNumber: phoneNumber.trim(),
      email: email.trim(),
      workshopName: workshopName.trim(),
      experience: Number(experience),
      specialization,
      address: address.trim()
    };

    try {
      setLoading(true);

      const response = await apiRequest("/apply-mechanic", {
        method: "POST",
        body: JSON.stringify(mechanicData)
      });

      console.log("Application response:", response);

      alert(
        response.message ||
        "Mechanic application submitted successfully!"
      );

      setFullName("");
      setPhoneNumber("");
      setEmail("");
      setWorkshopName("");
      setExperience("");
      setSpecialization("");
      setAddress("");

    } catch (error) {
      console.error("Application submission failed:", error);

      alert(
        error.message ||
        "Unable to submit application. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mechanic-application">
      <h1>Become A RoadAssist Partner</h1>

      <form onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Full Name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />

        <input
          type="tel"
          placeholder="Phone Number"
          value={phoneNumber}
          onChange={(e) => setPhoneNumber(e.target.value)}
          maxLength={10}
          required
        />

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="text"
          placeholder="Workshop Name"
          value={workshopName}
          onChange={(e) => setWorkshopName(e.target.value)}
          required
        />

        <input
          type="number"
          placeholder="Experience (Years)"
          value={experience}
          onChange={(e) => setExperience(e.target.value)}
          min="0"
          step="1"
          required
        />

        <select
          value={specialization}
          onChange={(e) => setSpecialization(e.target.value)}
          required
        >
          <option value="">Select Specialization</option>
          <option value="Bike Repair">Bike Repair</option>
          <option value="Car Repair">Car Repair</option>
          <option value="EV Service">EV Service</option>
          <option value="Fuel Delivery">Fuel Delivery</option>
          <option value="Tow Service">Tow Service</option>
        </select>

        <textarea
          placeholder="Workshop Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          required
        />

        <button type="submit" disabled={loading}>
          {loading ? "Submitting..." : "Submit Application"}
        </button>
      </form>
    </div>
  );
}

export default MechanicApplicationPage;
