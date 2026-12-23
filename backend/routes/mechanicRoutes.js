const express = require("express");
const authenticateToken = require("../middleware/authMiddleware");
const {
  authorizeCustomer,
  authorizeAdmin
} = require("../middleware/roleMiddleware");


const {
    applyMechanic,
    getMechanicApplications,
    getApprovedMechanics,
    approveMechanic,
    rejectMechanic
} = require("../controllers/mechanicController");

const router = express.Router();


// Apply to become a mechanic (authenticated non-admin customer accounts only)
router.post(
    "/apply-mechanic",
    authenticateToken,
    authorizeCustomer,
    applyMechanic
);


// Get all mechanic applications
router.get(
    "/mechanic-applications",
    authenticateToken,
    authorizeAdmin,
    getMechanicApplications
);


// Get approved mechanics
router.get(
    "/approved-mechanics",
    authenticateToken,
    authorizeAdmin,
    getApprovedMechanics
);


// Approve mechanic
router.put(

    "/approve-mechanic/:id",

    authenticateToken,

    authorizeAdmin,

    approveMechanic

);


//reject mechanic
router.put(

    "/reject-mechanic/:id",

    authenticateToken,

    authorizeAdmin,

    rejectMechanic

);


module.exports = router;