// Temporary in-memory storage.
// We will replace this with a persistent database later.

const { findUserById } = require("../data/users");

let mechanicApplications = [];

let approvedMechanics = [];

let mechanicCounter = 1;


// Apply to become a mechanic

const applyMechanic = (req, res) => {
    try {
        // 1. Get authenticated user information
        const userId = req.user?.id;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required."
            });
        }

        if (req.user.role !== "customer") {
            return res.status(403).json({
                success: false,
                message: "Only customer accounts can apply to become a mechanic."
            });
        }

        // 2. Get application details
        const {
            fullName,
            phoneNumber,
            email,
            workshopName,
            experience,
            specialization,
            address,
            latitude,
            longitude
        } = req.body;

        // 3. Check required fields
        if (
            !fullName ||
            !phoneNumber ||
            !email ||
            !workshopName ||
            experience === undefined ||
            experience === null ||
            !specialization ||
            !address
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required fields."
            });
        }

        // 4. Prevent duplicate applications
        const existingApplication = mechanicApplications.find(
            application => application.userId === userId
        );

        if (existingApplication) {
            return res.status(409).json({
                success: false,
                message: `You have already submitted an application (current status: ${existingApplication.status}).`
            });
        }

        // 5. Validate experience
        const experienceValue = Number(experience);

        if (
            !Number.isInteger(experienceValue) ||
            experienceValue < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Experience must be a non-negative whole number."
            });
        }

        // 6. Validate phone
        const normalizedPhone = String(phoneNumber).trim();
        if (!/^\d{10}$/.test(normalizedPhone)) {
            return res.status(400).json({
                success: false,
                message: "Phone number must contain 10 digits."
            });
        }

        // 7. Validate email
        const normalizedEmail = String(email).trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address."
            });
        }

        // 8. Create mechanic application
        const mechanic = {
            id: mechanicCounter++,
            userId,

            fullName: String(fullName).trim(),
            phoneNumber: normalizedPhone,
            email: normalizedEmail,
            workshopName: String(workshopName).trim(),
            experience: experienceValue,
            specialization: String(specialization).trim(),
            address: String(address).trim(),

            latitude: latitude ?? null,
            longitude: longitude ?? null,

            status: "Pending",
            rating: 0,
            totalJobs: 0,
            available: true,
            joinedAt: new Date()
        };

        // 9. Store application
        mechanicApplications.push(mechanic);

        // 10. Send response
        return res.status(201).json({
            success: true,
            message: "Application submitted successfully.",
            mechanic
        });

    } catch (error) {
        console.error("Mechanic application error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to submit application."
        });
    }
};



// Get all mechanic applications
const getMechanicApplications = (req, res) => {
  res.status(200).json(mechanicApplications);
};


// Get approved mechanics
const getApprovedMechanics = (req, res) => {
    const activeApproved = approvedMechanics.filter((mechanic) => {
        if (mechanic.status !== "Approved") return false;
        const user = findUserById(mechanic.userId);
        return Boolean(user && user.role === "mechanic");
    });

    res.json(activeApproved);
};


// Approve a mechanic
const approveMechanic = (req, res) => {

    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid mechanic application ID."
        });
    }


    const mechanic =
        mechanicApplications.find(
            m => m.id === id
        );


    if (!mechanic) {

        return res.status(404).json({

            success: false,

            message: "Mechanic not found"

        });

    }

    if (mechanic.status !== "Pending") {
        return res.status(409).json({
            success: false,
            message: `Cannot approve this application because its status is ${mechanic.status}.`
        });
    }


    const user = findUserById(mechanic.userId);

    if (!user) {
        return res.status(404).json({
            success: false,
            message: "Associated user account not found."
        });
    }

    if (user.role === "admin") {
        return res.status(409).json({
            success: false,
            message: "Cannot change an admin account role to mechanic."
        });
    }

    mechanic.status = "Approved";
    mechanic.reviewedAt = new Date();
    mechanic.reviewedBy = req.user.id;

    // Promote the linked user account to mechanic
    user.role = "mechanic";

    // Prevent duplicate entries
    const alreadyApproved =
        approvedMechanics.some(
            m => m.id === mechanic.id
        );

    if (!alreadyApproved) {
        approvedMechanics.push(mechanic);
    }

    res.json({
        success: true,
        message: "Mechanic approved successfully. Account role updated to mechanic.",
        mechanic
    });

};


// Reject a mechanic
const rejectMechanic = (req, res) => {

    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid mechanic application ID."
        });
    }


    const mechanic =
        mechanicApplications.find(
            m => m.id === id
        );


    if (!mechanic) {

        return res.status(404).json({

            success: false,

            message: "Mechanic Not Found"

        });

    }

    if (mechanic.status !== "Pending") {
        return res.status(409).json({
            success: false,
            message: `Cannot reject this application because its status is ${mechanic.status}.`
        });
    }


    mechanic.status = "Rejected";
    mechanic.reviewedAt = new Date();
    mechanic.reviewedBy = req.user.id;

    const approvedIndex = approvedMechanics.findIndex(
        m => m.id === mechanic.id
    );

    if (approvedIndex !== -1) {
        approvedMechanics.splice(approvedIndex, 1);
    }

    // Ensure rejected mechanic does not retain mechanic role
    const user = findUserById(mechanic.userId);
    if (user && user.role === "mechanic") {
        user.role = "customer";
    }

    res.json({
        success: true,
        message: "Mechanic application rejected.",
        mechanic
    });

};

// Find an approved mechanic using mechanic ID
const findApprovedMechanicById = (id) => {
    return approvedMechanics.find(
        mechanic =>
            mechanic.id === Number(id) &&
            mechanic.status === "Approved"
    );
};

// Find the approved mechanic account belonging to a user
const findApprovedMechanicByUserId = (userId) => {
    return approvedMechanics.find(
        mechanic =>
            mechanic.userId === Number(userId) &&
            mechanic.status === "Approved"
    );
};

// Find the mechanic application belonging to a user (any status)
const findMechanicApplicationByUserId = (userId) => {
    return mechanicApplications.find(
        mechanic => mechanic.userId === Number(userId)
    ) || null;
};


module.exports = {
    applyMechanic,
    getMechanicApplications,
    getApprovedMechanics,
    approveMechanic,
    rejectMechanic,
    findApprovedMechanicById,
    findApprovedMechanicByUserId,
    findMechanicApplicationByUserId
};