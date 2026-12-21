
const express = require("express");

const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const {
    createRequest,
    getRequests,
    assignMechanic,
    acceptRequest,
    updateStatus,
    deleteRequest
} = require("../controllers/requestController");

const router = express.Router();


// Customer creates request
router.post(
    "/request-mechanic",
    authenticateToken,
    authorizeRoles("customer"),
    createRequest
);


// Admin, customer and mechanic see permitted requests
router.get(
    "/requests",
    authenticateToken,
    authorizeRoles("admin", "customer", "mechanic"),
    getRequests
);


// Admin manually assigns approved mechanic
router.put(
    "/assign-request/:id",
    authenticateToken,
    authorizeRoles("admin"),
    assignMechanic
);


// Assigned mechanic accepts job
router.put(
    "/accept-request/:id",
    authenticateToken,
    authorizeRoles("mechanic"),
    acceptRequest
);


// Assigned mechanic updates progress
router.put(
    "/update-status/:id",
    authenticateToken,
    authorizeRoles("mechanic"),
    updateStatus
);


// Only admin can delete
router.delete(
    "/delete-request/:id",
    authenticateToken,
    authorizeRoles("admin"),
    deleteRequest
);

module.exports = router;
