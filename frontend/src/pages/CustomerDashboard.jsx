import { useEffect, useState } from "react";
import "../styles/customer.css";

function CustomerDashboard() {

  const [requests, setRequests] = useState([]);
  const [loading,setLoading]=useState(true);

  useEffect(() => {

    const loadRequests = () => {

      fetch("http://localhost:5000/requests")
        .then((response) => response.json())
        .then((data) => {

          setRequests(data);
          setLoading(false);
        });

    };

    loadRequests();

    const interval = setInterval(
      loadRequests,
      3000
    );

    return () =>
      clearInterval(interval);

  }, []);


  if(loading){

return(

<h2>

Loading Requests...

</h2>

);

}
  return (

    <div className="customer-container">

      <h1>
        Customer Dashboard
      </h1>

      <h2>
        Total Requests: {requests.length}
      </h2>

      {requests.map((request, index) => (

        <div
          className="customer-card"
          key={request.id}
        >

          <div className="request-header">

            <h3>
              {request.customerName}
            </h3>

            <span className="request-id">
              Request #{index + 1}
            </span>

          </div>

          <p>
            <strong>Vehicle:</strong>{" "}
            {request.vehicleType}
          </p>

          <p>
            <strong>Brand:</strong>{" "}
            {request.vehicleBrand}
          </p>

          <p>
            <strong>Model:</strong>{" "}
            {request.vehicleModel}
          </p>

          <p>
            <strong>Vehicle No:</strong>{" "}
            {request.vehicleNumber}
          </p>

          <p>
            <strong>Problem:</strong>{" "}
            {request.problemType}
          </p>

          <p>
            <strong>Description:</strong>{" "}
            {request.problemDescription}
          </p>

          <p>
            <strong>Location:</strong>{" "}
            {request.location}
          </p>

          <p>
            <strong>Priority:</strong>{" "}
            {request.priority}
          </p>

          <p>
            <strong>Requested At:</strong>{" "}
            { 
            new Date(request.createdAt)
            .toLocaleString()
            }

            {

            request.completedAt &&(
            <p> 
              <strong>
                Completed At:
                </strong>{" "}{
                new Date(
                  request.completedAt
                ).toLocaleString()
                }
                </p>
                )
                }
            </p>

          <div
            className={
              request.status === "Pending"
                ? "status-badge pending-bg"

                : request.status === "Accepted"
                ? "status-badge accepted-bg"

                : request.status === "Assigned"
                ? "status-badge assigned-bg"

                : "status-badge completed-bg"
            }
          >
            {request.status}
          </div>

          <div className="progress-container">

            <div
              className={
                ["Pending","Accepted","Assigned","Completed"]
                .includes(request.status)
                  ? "progress completed-step"
                  : "progress"
              }
            >
              Pending
            </div>

            <div
              className={
                ["Accepted","Assigned","Completed"]
                .includes(request.status)
                  ? "progress completed-step"
                  : "progress"
              }
            >
              Accepted
            </div>

            <div
              className={
                ["Assigned","Completed"]
                .includes(request.status)
                  ? "progress completed-step"
                  : "progress"
              }
            >
              Assigned
            </div>

            <div
              className={
                request.status === "Completed"
                  ? "progress completed-step"
                  : "progress"
              }
            >
              Completed
            </div>
            <p>

<strong>

Assigned Mechanic:

</strong>

{

request.assignedMechanicName ||

"Searching..."

}

</p>

          </div>

        </div>

      ))}

    </div>

  );

}

export default CustomerDashboard;