// Temporary in-memory storage.
// We will replace this with PostgreSQL later.

let mechanicApplications = [];

let approvedMechanics = [];

let mechanicCounter = 1;


// Apply to become a mechanic
const applyMechanic = (req, res) => {

        const existingApplication = mechanicApplications.find(
            (application) => application.userId === req.user.id
        );

        if (!req.user || !req.user.id) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user information is missing."
            });
        }

        //Duplicate check
        if (existingApplication) {
            return res.status(409).json({
                success: false,
                message: "You have already submitted a mechanic application."
            });
        }

        //valid experince

        if (
            !Number.isInteger(Number(experience)) ||
            Number(experience) < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Experience must be a non-negative whole number."
            });
        }

        //Valid phone number

        if (!/^\d{10}$/.test(String(phoneNumber))) {
            return res.status(400).json({
                success: false,
                message: "Phone number must contain exactly 10 digits."
            });
        }

        //valid email

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address."
            });
        }

        const {
        fullName,
        phoneNumber,
        email,
        workshopName,
        experience,
        specialization,
        address
    } = req.body;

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
            message: "Please provide all required mechanic application fields."
        });
    }
    const mechanic = {

        id: mechanicCounter++,

        userId: req.user.id,

        fullName: req.body.fullName,

        phoneNumber: req.body.phoneNumber,

        email: req.body.email,

        workshopName: req.body.workshopName,

        experience: req.body.experience,

        specialization: req.body.specialization,

        address: req.body.address,

        latitude: req.body.latitude,

        longitude: req.body.longitude,

        status: "Pending",

        rating: 0,

        totalJobs: 0,

        available: true,

        joinedAt: new Date()

    };


    mechanicApplications.push(mechanic);


    res.status(201).json({

        success: true,

        message: "Application Submitted Successfully",

        mechanic

    });

};


// Get all mechanic applications
const getMechanicApplications = (req, res) => {

    res.json(mechanicApplications);

};


// Get approved mechanics
const getApprovedMechanics = (req, res) => {

    res.json(approvedMechanics);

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


    mechanic.status = "Approved";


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

        message: "Mechanic Approved Successfully",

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

    const approvedIndex = approvedMechanics.findIndex(
        m => m.id === mechanic.id
    );

    if (approvedIndex !== -1) {
        approvedMechanics.splice(approvedIndex, 1);
    }

    res.json({

        success: true,

        message: "Rejected Successfully",

        mechanic

    });

};


module.exports = {

    applyMechanic,

    getMechanicApplications,

    getApprovedMechanics,

    approveMechanic,

    rejectMechanic

};