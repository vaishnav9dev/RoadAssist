import { useEffect, useState } from "react";
import "../styles/mechanic.css";

function MechanicDashboard() {

  const [requests, setRequests] = useState([]);
  const [loading,setLoading]=useState(true);

const loadRequests = async () => {

    try{

        const response = await fetch(
            "http://localhost:5000/requests"
        );

        const data = await response.json();

        setRequests(data);

        setLoading(false);

    }

    catch(error){

        console.log(error);

        setLoading(false);

    }

};

const mechanic = {

    id: 1,

    name: "Vaishnav Mechanic"

};

const acceptJob = async(id)=>{

await fetch(
  `http://localhost:5000/accept-request/${id}`,

{

method:"PUT",

headers:{

"Content-Type":"application/json"

},

body:JSON.stringify({

mechanicId:mechanic.id,

mechanicName:mechanic.name

})

}

);

loadRequests();

}

const updateStatus = async (id, status) => {

    try {

        await fetch(

            `http://localhost:5000/update-status/${id}`,

            {

                method: "PUT",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify({

                    status

                })

            }

        );

        loadRequests();

    }

    catch (error) {

        console.log(error);

    }

};



useEffect(()=>{

loadRequests();

const interval=setInterval(loadRequests,3000);

return()=>clearInterval(interval);

},[]);

  if(loading){
      return(
      <h2>
        Loading Jobs...
      </h2>
);

}
  return (
    <div style={{ padding: "20px" }}>
      <h1>Mechanic Dashboard</h1>

      {requests
        .filter(
    request =>
        request.assignedMechanicId === mechanic.id &&
        request.status !== "Completed"
)
        .map((request) => (

          <div
            key={request.id}
            style={{
              border: "1px solid gray",
              padding: "15px",
              marginBottom: "15px"
            }}
          >
            <h3>
              {request.customerName}
            </h3>

            <p>
              Vehicle:
              {" "}
              {request.vehicleType}
            </p>

            <p>
              Problem:
              {" "}
              {request.problemType}
            </p>

            <p>
              <strong>
                Phone Number:
              </strong>
              {request.phoneNumber}
              </p>
            <p>
              <strong>
                Vehicle Number:
                </strong>
                {request.vehicleNumber}
                </p>

            <p>
              <strong>Priority</strong>
              {" "}
              {request.priority}
              </p>  

              <p>
              <strong>Description</strong>
              {request.problemDescription}
              </p>
            <p>
              <strong>Requested At</strong>
            {
              new Date(request.createdAt).toLocaleString()
            }
            </p>

            <p>
              Location:
              {" "}
              {request.location}
            </p>

            <p>
              Status:{request.status}
            </p>  
            <br/>
            <button>Accept</button>

        {request.status === "Assigned" && (

<button
onClick={() =>
acceptJob(request.id)
}
>

Accept Job

</button>

)}

        {request.status === "Accepted" && (

<button
onClick={() =>
updateStatus(
request.id,
"Repairing"
)
}
>

Start Repair

</button>

)}

        {request.status === "Repairing" && (

<button
onClick={() =>
updateStatus(
request.id,
"Completed"
)
}
>

Complete Job

</button>

)}

          </div>

        ))}
    </div>
  );
}

export default MechanicDashboard;