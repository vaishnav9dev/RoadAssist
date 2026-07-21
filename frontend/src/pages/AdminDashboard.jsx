import { useEffect, useState } from "react";
import "../styles/admin.css";

function AdminDashboard() {

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [mechanics, setMechanics] = useState([]);
  const [selectedMechanic, setSelectedMechanic] = useState({});
  const [search,setSearch]=useState("");

  const getStatusColor = (status) => {
    switch (status) {
      case "Pending":
        return "gold";

      case "Accepted":
        return "dodgerblue";

      case "Assigned":
        return "orange";

      case "Completed":
        return "green";

      case "Approved":
        return "green";

      case "Repairing":
    return "purple";  

      case "Rejected":
        return "red";

      default:
        return "gray";
    }
  };

  // ----------------------------
  // Load Customer Requests
  // ----------------------------

  const loadRequests = async () => {

    setLoading(true);
await new Promise(resolve => setTimeout(resolve, 1000));

    try {
      const response = await fetch(
        "http://localhost:5000/requests"
      );

      const data = await response.json();

      setRequests(data);

    } catch (error) {
      console.error(error);

      alert("Unable to load requests. ");
    }

    finally{
      setLoading(false);
    }
  };

  // ----------------------------
  // Load Mechanic Applications
  // ----------------------------

  const loadMechanics = async () => {

    setLoading(true);
    try {

      const response = await fetch(
        "http://localhost:5000/mechanic-applications"
      );

      const data = await response.json();

      setMechanics(data);

    } catch (error) {
      console.log(error);
    }
  };

  // ----------------------------
  // Update Request Status
  // ----------------------------

const updateStatus = async (id, status) => {

    try {

        const response = await fetch(

            `http://localhost:5000/update-status/${id}`,

            {

                method: "PUT",

                headers: {

                    "Content-Type":"application/json"

                },

                body: JSON.stringify({

                    status

                })

            }

        );

        if(response.ok){

            alert("Status Updated Successfully");

            loadRequests();

        }

        else{

            alert("Failed to Update Status");

        }

    }

    catch(error){

        console.log(error);

        alert("Server Error");

    }

};

  // ----------------------------
  // Delete Request
  // ----------------------------

const deleteRequest = async (id) => {

    const confirmDelete = window.confirm(
        "Are you sure you want to delete this request?"
    );

    if (!confirmDelete) {
        return;
    }

    try {

        await fetch(
            `http://localhost:5000/delete-request/${id}`,
            {
                method: "DELETE"
            }
        );

        alert("Request Deleted Successfully");

        loadRequests();

    }
    catch (error) {

        console.log(error);

        alert("Unable to delete request.");

    }

};

  // ----------------------------
  // Approve Mechanic
  // ----------------------------
const approveMechanic = async (id) => {

    try{

        const response = await fetch(

            `http://localhost:5000/approve-mechanic/${id}`,

            {

                method:"PUT"

            }

        );

        if(response.ok){

            alert("Mechanic Approved Successfully");

            loadMechanics();

        }

        else{

            alert("Approval Failed");

        }

    }

    catch(error){

        console.log(error);

        alert("Server Error");

    }

};

  // ----------------------------
  // Reject Mechanic
  // ----------------------------
const rejectMechanic = async (id) => {

    try{

        const response = await fetch(

            `http://localhost:5000/reject-mechanic/${id}`,

            {

                method:"PUT"

            }

        );

        if(response.ok){

            alert("Mechanic Rejected Successfully");

            loadMechanics();

        }

        else{

            alert("Unable to Reject");

        }

    }

    catch(error){

        console.log(error);

        alert("Server Error");

    }

};

const assignMechanic = async (requestId) => {

    const mechanicId = selectedMechanic[requestId];

    if (!mechanicId) {

        alert("Please select a mechanic first.");

        return;

    }

    const mechanic = mechanics.find(

        m => m.id === Number(mechanicId)

    );

    try {

        await fetch(

            `http://localhost:5000/update-status/${requestId}`,

            {

                method: "PUT",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify({

                    status: "Assigned",

                    assignedMechanicId: mechanic.id,

                    assignedMechanicName: mechanic.fullName

                })

            }

        );

        loadRequests();

    }

    catch (error) {

        console.log(error);

    }

};

  useEffect(() => {

    loadRequests();

    loadMechanics();

  }, []);

  if (loading) {
    return (
        <div className="admin-container">
            <h1>Loading Dashboard...</h1>
        </div>
    );
}

  return (

    <div className="admin-container">

      <h1>Admin Dashboard</h1>

      <hr />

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

      {requests

.filter((request)=>

request.customerName

.toLowerCase()

.includes(search.toLowerCase())

)

.map((request) => (

        <div
          className="admin-card"
          key={request.id}
        >

          <h3>{request.customerName}</h3>

          <p><strong>Phone:</strong> {request.phoneNumber}</p>

          <p><strong>Vehicle:</strong> {request.vehicleType}</p>

          <p><strong>Brand:</strong> {request.vehicleBrand}</p>

          <p><strong>Model:</strong> {request.vehicleModel}</p>

          <p><strong>Vehicle No:</strong> {request.vehicleNumber}</p>

          <p><strong>Problem:</strong> {request.problemType}</p>

          <p><strong>Description:</strong> {request.problemDescription}</p>

          <p><strong>Requested At:</strong>{" "}{new Date(request.createdAt).toLocaleString()}</p>

          <p><strong>Location:</strong> {request.location}</p>

          <p>

            <strong>Status : </strong>

            <span
              style={{
                backgroundColor:
                  getStatusColor(request.status),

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

          <select
            value={request.status}
            onChange={(e) =>
              updateStatus(
                request.id,
                e.target.value
              )

              
            }
            
          >
            alert("Status Updated");

            <option value="Pending">
              Pending
            </option>

            <option value="Accepted">
              Accepted
            </option>

            <option value="Assigned">
              Assigned
            </option>

            <option value="Repairing">Repairing</option>

            <option value="Completed">
              Completed
            </option>

          </select>

          <br />
<br />

<label>

Assign Mechanic

</label>

<br />

<select

value={

selectedMechanic[request.id] || ""

}

onChange={(e)=>

setSelectedMechanic({

...selectedMechanic,

[request.id]:e.target.value

})

}

>

<option value="">

Select Mechanic

</option>

{

mechanics

.filter(

mechanic=>

mechanic.status==="Approved"

)

.map(mechanic=>(<option key={mechanic.id}value={mechanic.id}>
{mechanic.fullName}
</option>
))
}
</select>
<br />
<br />

<button
    onClick={() =>
        assignMechanic(request.id)
    }
>
    Assign Mechanic
</button>

          <br /><br />

          <button
            onClick={() =>
              deleteRequest(request.id)
            }
          >
            Delete Request
          </button>

        </div>

      ))}

      <hr />

      <input

className="search-box"

type="text"

placeholder="Search Customer Name"

value={search}

onChange={(e)=>setSearch(e.target.value)}

/>

      <h1>Mechanic Applications</h1>

      <h2>Total Applications : {mechanics.length}</h2>

      {mechanics.map((mechanic) => (

        <div
          className="admin-card"
          key={mechanic.id}
        >

          <h3>{mechanic.fullName}</h3>

          <p>
            <strong>Phone:</strong>{" "}
            {mechanic.phoneNumber}
          </p>

          <p>
            <strong>Email:</strong>{" "}
            {mechanic.email}
          </p>

          <p>
            <strong>Workshop:</strong>{" "}
            {mechanic.workshopName}
          </p>

          <p>
            <strong>Experience:</strong>{" "}
            {mechanic.experience} Years
          </p>

          <p>
            <strong>Specialization:</strong>{" "}
            {mechanic.specialization}
          </p>

          <p>
            <strong>Address:</strong>{" "}
            {mechanic.address}
          </p>

          <p>

            <strong>Status : </strong>

            <span
              style={{
                backgroundColor:
                  getStatusColor(
                    mechanic.status
                  ),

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

              <button
                onClick={() =>
                  approveMechanic(
                    mechanic.id
                  )
                }
              >
                Approve
              </button>

              <button
                style={{
                  marginLeft: "10px"
                }}
                onClick={() =>
                  rejectMechanic(
                    mechanic.id
                  )
                }
              >
                Reject
              </button>

            </>

          )}

        </div>

      ))}

    </div>

  );

}

export default AdminDashboard;