// Temporary in-memory storage.
// We will replace this with PostgreSQL later.

let requests = [];

let requestCounter = 1;


// Create a new roadside assistance request
const createRequest = (req, res) => {

    const request = {

        id: requestCounter++,

        ...req.body,

        status: "Pending",

        acceptedBy: null,

        assignedMechanicId: null,

        currentStage: "Waiting",

        createdAt: new Date(),

        completedAt: null,

        completedTime: null,

        rating: null,

        feedback: "",

        bookingType:
            req.body.bookingType || "Emergency"
    };


    requests.push(request);


    console.log("New request:", request);


    res.status(201).json({

        success: true,

        message: "Request Submitted",

        request

    });

};


// Get all requests
const getRequests = (req, res) => {

    res.json(requests);

};


// Accept a request
const acceptRequest = (req, res) => {

    const id = Number(req.params.id);

    const {
        mechanicId,
        mechanicName
    } = req.body;


    const request =
        requests.find(
            r => r.id === id
        );


    if (!request) {

        return res.status(404).json({

            message: "Request not found"

        });

    }


    if (request.status !== "Pending") {

        return res.status(400).json({

            message: "Already accepted"

        });

    }


    request.status = "Accepted";

    request.assignedMechanicId =
        mechanicId;

    request.assignedMechanicName =
        mechanicName;

    request.acceptedTime =
        new Date();

    request.currentStage =
        "Accepted";


    res.json({

        message: "Job Accepted",

        request

    });

};


// Update request status
const updateStatus = (req, res) => {

    const id =
        Number(req.params.id);


    const request =
        requests.find(
            r => r.id === id
        );


    if (!request) {

        return res.status(404).json({

            message: "Request Not Found"

        });

    }


    request.status =
        req.body.status;


    if (req.body.assignedMechanicId) {

        request.assignedMechanicId =
            req.body.assignedMechanicId;

    }


    if (req.body.assignedMechanicName) {

        request.assignedMechanicName =
            req.body.assignedMechanicName;

    }


    if (req.body.status === "Completed") {

        request.completedAt =
            new Date();

    }


    res.json({

        success: true,

        message: "Status Updated",

        request

    });

};


// Delete request
const deleteRequest = (req, res) => {

    const id =
        Number(req.params.id);


    requests =
        requests.filter(
            r => r.id !== id
        );


    res.json({

        success: true,

        message: "Deleted"

    });

};


module.exports = {

    createRequest,

    getRequests,

    acceptRequest,

    updateStatus,

    deleteRequest

};