
const {
    findApprovedMechanicById,
    findApprovedMechanicByUserId
} = require("./mechanicController");
const { findUserById } = require("../data/users");

// Temporary in-memory request storage
let requests = [];
let requestCounter = 1;

const ACTIVE_JOB_STATUSES = new Set(["Assigned", "Accepted", "Repairing"]);

const parsePositiveInt = (value) => {
    const num = Number(value);
    return Number.isInteger(num) && num > 0 ? num : null;
};

const hasActiveJobForMechanic = (mechanicId) => {
    return requests.some(
        (item) =>
            item.assignedMechanicId === mechanicId &&
            ACTIVE_JOB_STATUSES.has(item.status)
    );
};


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
            return res.status(403).json({
                success: false,
                message: "Approved mechanic account required."
            });
        }

        result = requests.filter(
            request =>
                request.assignedMechanicId === mechanic.id
        );
    } else {
        return res.status(403).json({
            success: false,
            message: "Access denied. Insufficient permissions."
        });
    }

    return res.json(result);
};


// ADMIN: Assign an approved mechanic
const assignMechanic = (req, res) => {
    const requestId = parsePositiveInt(req.params.id);
    const mechanicId = parsePositiveInt(req.body?.mechanicId);

    if (!requestId) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID."
        });
    }

    if (!mechanicId) {
        return res.status(400).json({
            success: false,
            message: "Please select a valid mechanic."
        });
    }

    const request = requests.find(
        item => item.id === requestId
    );

    if (!request) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    if (request.status !== "Pending" || request.assignedMechanicId !== null) {
        return res.status(409).json({
            success: false,
            message: `Only pending unassigned requests can be assigned (current status: ${request.status}).`
        });
    }

    const mechanic = findApprovedMechanicById(mechanicId);

    if (!mechanic || mechanic.status !== "Approved") {
        return res.status(404).json({
            success: false,
            message: "Approved mechanic not found."
        });
    }

    const mechanicUser = findUserById(mechanic.userId);
    if (!mechanicUser || mechanicUser.role !== "mechanic") {
        return res.status(409).json({
            success: false,
            message: "Selected mechanic account is not active."
        });
    }

    if (mechanic.available === false || hasActiveJobForMechanic(mechanic.id)) {
        return res.status(409).json({
            success: false,
            message: "Selected mechanic is currently unavailable."
        });
    }

    request.status = "Assigned";
    request.assignedMechanicId = mechanic.id;
    request.assignedMechanicName = mechanic.fullName;
    request.assignedMechanicWorkshop = mechanic.workshopName || "";
    request.assignedMechanicSpecialization = mechanic.specialization || "";
    request.assignedMechanicPhone = mechanic.phoneNumber || "";
    request.assignedAt = new Date();
    mechanic.available = false;

    return res.json({
        success: true,
        message: `Assigned ${mechanic.fullName} to Request #${request.id}.`,
        request
    });
};


// MECHANIC: Accept assigned job
const acceptRequest = (req, res) => {
    const id = parsePositiveInt(req.params.id);

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID."
        });
    }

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
    const id = parsePositiveInt(req.params.id);
    const status = req.body?.status;

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID."
        });
    }

    if (typeof status !== "string") {
        return res.status(400).json({
            success: false,
            message: "A valid status value is required."
        });
    }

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
    const id = parsePositiveInt(req.params.id);

    if (!id) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID."
        });
    }

    const index = requests.findIndex(
        request => request.id === id
    );

    if (index === -1) {
        return res.status(404).json({
            success: false,
            message: "Request not found."
        });
    }

    const [removed] = requests.splice(index, 1);

    // Release mechanic availability if their active job was removed
    if (
        removed.assignedMechanicId &&
        ACTIVE_JOB_STATUSES.has(removed.status) &&
        !hasActiveJobForMechanic(removed.assignedMechanicId)
    ) {
        const mechanic = findApprovedMechanicById(removed.assignedMechanicId);
        if (mechanic) {
            mechanic.available = true;
        }
    }

    return res.json({
        success: true,
        message: `Request #${removed.id} deleted successfully.`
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
