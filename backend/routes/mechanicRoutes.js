const express = require("express");

const {
    applyMechanic,
    getMechanicApplications,
    getApprovedMechanics,
    approveMechanic,
    rejectMechanic
} = require("../controllers/mechanicController");

const router = express.Router();


// Apply to become a mechanic
router.post(
    "/apply-mechanic",
    applyMechanic
);


// Get all mechanic applications
router.get(
    "/mechanic-applications",
    getMechanicApplications
);


// Get approved mechanics
router.get(
    "/approved-mechanics",
    getApprovedMechanics
);


// Approve mechanic
router.put(
    "/approve-mechanic/:id",
    approveMechanic
);


// Reject mechanic
router.put(
    "/reject-mechanic/:id",
    rejectMechanic
);


module.exports = router;