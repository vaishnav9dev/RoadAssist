import { useState } from "react";

function MechanicApplicationPage() {

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");

  const [workshopName, setWorkshopName] =
    useState("");

  const [experience, setExperience] =
    useState("");

  const [specialization, setSpecialization] =
    useState("");

  const [address, setAddress] =
    useState("");

  const handleSubmit = async () => {

    const mechanicData = {

      fullName,
      phoneNumber,
      email,

      workshopName,

      experience,

      specialization,

      address
    };

    await fetch(
      "http://localhost:5000/apply-mechanic",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json"
        },

        body: JSON.stringify(
          mechanicData
        )
      }
    );

    alert(
      "Application Submitted Successfully"
    );
  };

  return (

    <div className="mechanic-application">

      <h1>
        Become A RoadAssist Partner
      </h1>

      <input
        type="text"
        placeholder="Full Name"
        value={fullName}
        onChange={(e) =>
          setFullName(
            e.target.value
          )
        }
      />

      <input
        type="text"
        placeholder="Phone Number"
        value={phoneNumber}
        onChange={(e) =>
          setPhoneNumber(
            e.target.value
          )
        }
      />

      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) =>
          setEmail(
            e.target.value
          )
        }
      />

      <input
        type="text"
        placeholder="Workshop Name"
        value={workshopName}
        onChange={(e) =>
          setWorkshopName(
            e.target.value
          )
        }
      />

      <input
        type="number"
        placeholder="Experience (Years)"
        value={experience}
        onChange={(e) =>
          setExperience(
            e.target.value
          )
        }
      />

      <select
        value={specialization}
        onChange={(e) =>
          setSpecialization(
            e.target.value
          )
        }
      >
        <option value="">
          Select Specialization
        </option>

        <option>
          Bike Repair
        </option>

        <option>
          Car Repair
        </option>

        <option>
          EV Service
        </option>

        <option>
          Fuel Delivery
        </option>

        <option>
          Tow Service
        </option>
      </select>

      <textarea
        placeholder="Workshop Address"
        value={address}
        onChange={(e) =>
          setAddress(
            e.target.value
          )
        }
      />

      <button
        onClick={handleSubmit}
      >
        Submit Application
      </button>

    </div>

  );
}

export default MechanicApplicationPage;