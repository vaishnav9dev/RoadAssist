const express = require("express");

const {
    createRequest,
    getRequests,
    acceptRequest,
    updateStatus,
    deleteRequest
} = require("../controllers/requestController");

const router = express.Router();


// Create a new roadside assistance request
router.post(
    "/request-mechanic",
    createRequest
);


// Get all requests
router.get(
    "/requests",
    getRequests
);


// Accept a request
router.put(
    "/accept-request/:id",
    acceptRequest
);


// Update request status
router.put(
    "/update-status/:id",
    updateStatus
);


// Delete request
router.delete(
    "/delete-request/:id",
    deleteRequest
);


module.exports = router;