const express = require("express");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");


const {
    applyMechanic,
    getMechanicApplications,
    getApprovedMechanics,
    approveMechanic,
    rejectMechanic
} = require("../controllers/mechanicController");

const router = express.Router();


// Apply to become a mechanic (authenticated customers only)
router.post(
    "/apply-mechanic",
    authenticateToken,
    authorizeRoles("customer"),
    applyMechanic
);


// Get all mechanic applications
router.get(
    "/mechanic-applications",
    authenticateToken,
    authorizeRoles("admin"),
    getMechanicApplications
);


// Get approved mechanics
router.get(
    "/approved-mechanics",
    authenticateToken,
    authorizeRoles("admin"),
    getApprovedMechanics
);


// Approve mechanic
router.put(

    "/approve-mechanic/:id",

    authenticateToken,

    authorizeRoles("admin"),

    approveMechanic

);


//reject mechanic
router.put(

    "/reject-mechanic/:id",

    authenticateToken,

    authorizeRoles("admin"),

    rejectMechanic

);


module.exports = router;