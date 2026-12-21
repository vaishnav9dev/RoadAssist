
const {
    findApprovedMechanicById,
    findApprovedMechanicByUserId
} = require("./mechanicController");

// Temporary in-memory request storage
let requests = [];
let requestCounter = 1;


// CUSTOMER: Create a request
const createRequest = (req, res) => {
    try {
        const {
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
        } = req.body;

        if (
            !customerName ||
            !phoneNumber ||
            !vehicleNumber ||
            !problemDescription
        ) {
            return res.status(400).json({
                success: false,
                message: "Please fill all required fields."
            });
        }

        if (!/^\d{10}$/.test(String(phoneNumber))) {
            return res.status(400).json({
                success: false,
                message: "Invalid phone number."
            });
        }

        const request = {
            id: requestCounter++,

            customerId: req.user.id,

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
            longitude,

            status: "Pending",

            assignedMechanicId: null,
            assignedMechanicName: null,

            createdAt: new Date(),
            acceptedAt: null,
            completedAt: null
        };

        requests.push(request);

        return res.status(201).json({
            success: true,
            message: "Request submitted successfully.",
            request
        });

    } catch (error) {
        console.error("Create request error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create request."
        });
    }
};


// CUSTOMER / ADMIN / MECHANIC: Get permitted requests
const getRequests = (req, res) => {
    let result = [];

    if (req.user.role === "admin") {
        result = requests;
    }

    else if (req.user.role === "customer") {
        result = requests.filter(
            request => request.customerId === req.user.id
        );
    }

    else if (req.user.role === "mechanic") {
        const mechanic = findApprovedMechanicByUserId(req.user.id);

        if (!mechanic) {
            return res.json([]);
        }

        result = requests.filter(
            request =>
                request.assignedMechanicId === mechanic.id
        );
    }

    return res.json(result);
};


// ADMIN: Assign an approved mechanic
const assignMechanic = (req, res) => {
    const requestId = Number(req.params.id);
    const mechanicId = Number(req.body.mechanicId);

    const request = requests.find(
        item => item.id === requestId
    );

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    if (request.status !== "Pending") {
        return res.status(409).json({
            success: false,
            message: "Only pending requests can be assigned."
        });
    }

    const mechanic = findApprovedMechanicById(mechanicId);

    if (!mechanic || mechanic.status !== "Approved") {
        return res.status(404).json({
            success: false,
            message: "Approved mechanic not found."
        });
    }

    if (mechanic.available === false) {
        return res.status(409).json({
            success: false,
            message: "Mechanic is currently unavailable."
        });
    }

    request.status = "Assigned";
    request.assignedMechanicId = mechanic.id;
    request.assignedMechanicName = mechanic.fullName;
    request.assignedAt = new Date();

    return res.json({
        success: true,
        message: "Mechanic assigned successfully.",
        request
    });
};


// MECHANIC: Accept assigned job
const acceptRequest = (req, res) => {
    const id = Number(req.params.id);

    const mechanic = findApprovedMechanicByUserId(req.user.id);

    if (!mechanic) {
        return res.status(403).json({
            success: false,
            message: "Approved mechanic account required."
        });
    }

    const request = requests.find(
        item => item.id === id
    );

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    if (request.assignedMechanicId !== mechanic.id) {
        return res.status(403).json({
            success: false,
            message: "This request is not assigned to you."
        });
    }

    if (request.status !== "Assigned") {
        return res.status(409).json({
            success: false,
            message: "This request cannot be accepted."
        });
    }

    request.status = "Accepted";
    request.acceptedAt = new Date();

    return res.json({
        success: true,
        message: "Job accepted successfully.",
        request
    });
};


// MECHANIC: Update job progress
const updateStatus = (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body;

    const mechanic = findApprovedMechanicByUserId(req.user.id);

    if (!mechanic) {
        return res.status(403).json({
            success: false,
            message: "Approved mechanic account required."
        });
    }

    const request = requests.find(
        item => item.id === id
    );

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    if (request.assignedMechanicId !== mechanic.id) {
        return res.status(403).json({
            success: false,
            message: "This request is not assigned to you."
        });
    }

    const allowedTransitions = {
        Accepted: ["Repairing"],
        Repairing: ["Completed"]
    };

    if (
        !allowedTransitions[request.status] ||
        !allowedTransitions[request.status].includes(status)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid request status transition."
        });
    }

    request.status = status;

    if (status === "Completed") {
        request.completedAt = new Date();
        mechanic.totalJobs = (mechanic.totalJobs || 0) + 1;
        mechanic.available = true;
    }

    if (status === "Repairing") {
        mechanic.available = false;
    }

    return res.json({
        success: true,
        message: "Request status updated.",
        request
    });
};


// ADMIN: Delete a request
const deleteRequest = (req, res) => {
    const id = Number(req.params.id);

    const index = requests.findIndex(
        request => request.id === id
    );

    if (index === -1) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    requests.splice(index, 1);

    return res.json({
        success: true,
        message: "Request deleted successfully."
    });
};


module.exports = {
    createRequest,
    getRequests,
    assignMechanic,
    acceptRequest,
    updateStatus,
    deleteRequest
};
