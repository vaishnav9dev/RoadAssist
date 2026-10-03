// Temporary in-memory storage.
// We will replace this with PostgreSQL later.

let mechanicApplications = [];

let approvedMechanics = [];

let mechanicCounter = 1;


// Apply to become a mechanic
const applyMechanic = (req, res) => {

    const mechanic = {

        id: mechanicCounter++,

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

    const id =
        Number(req.params.id);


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

    const id =
        Number(req.params.id);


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


    mechanic.status = "Rejected";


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