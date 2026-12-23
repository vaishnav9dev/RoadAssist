const express = require("express");
const multer = require("multer");
const authenticateToken = require("../middleware/authMiddleware");
const {
  authorizeAdmin,
  authorizeCustomer,
  authorizeApprovedMechanic,
  authorizeCustomerOrAdmin,
  authorizeAnyRequestViewer
} = require("../middleware/roleMiddleware");
const { MAX_PHOTO_BYTES } = require("../services/storageService");
const {
  createRequest,
  getRequests,
  getRequestById,
  getRequestPhoto,
  assignMechanic,
  acceptRequest,
  declineRequest,
  updateStatus,
  cancelRequest,
  deleteRequest
} = require("../controllers/requestController");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1
  }
});

// Optional multipart photo upload middleware (keeps application/json requests working seamlessly)
const optionalPhotoUpload = (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    return next();
  }
  upload.single("photo")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        success: false,
        message: "Vehicle photo must be 5 MB or smaller."
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message || "Invalid file upload."
    });
  });
};

// Customer (including approved dual-capability mechanics) creates request
router.post(
  "/request-mechanic",
  authenticateToken,
  authorizeCustomer,
  optionalPhotoUpload,
  createRequest
);

// Admin, customer and approved mechanic see permitted requests (supports ?scope=customer|mechanic)
router.get(
  "/requests",
  authenticateToken,
  authorizeAnyRequestViewer,
  getRequests
);

// Single request detail (ownership/assignment checked)
router.get(
  "/requests/:id",
  authenticateToken,
  authorizeAnyRequestViewer,
  getRequestById
);

// Protected vehicle photo retrieval
router.get(
  "/requests/:id/photo",
  authenticateToken,
  authorizeAnyRequestViewer,
  getRequestPhoto
);

// Admin manually assigns approved available mechanic
router.put(
  "/assign-request/:id",
  authenticateToken,
  authorizeAdmin,
  assignMechanic
);

// Assigned approved mechanic accepts job
router.put(
  "/accept-request/:id",
  authenticateToken,
  authorizeApprovedMechanic,
  acceptRequest
);

// Assigned approved mechanic declines job (returns request to Pending)
router.put(
  "/decline-request/:id",
  authenticateToken,
  authorizeApprovedMechanic,
  declineRequest
);

// Assigned approved mechanic updates progress (Accepted -> Repairing -> Completed)
router.put(
  "/update-status/:id",
  authenticateToken,
  authorizeApprovedMechanic,
  updateStatus
);

// Customer (own Pending/Assigned, including approved mechanics) or Admin cancels request
router.put(
  "/cancel-request/:id",
  authenticateToken,
  authorizeCustomerOrAdmin,
  cancelRequest
);

// Only admin can delete
router.delete(
  "/delete-request/:id",
  authenticateToken,
  authorizeAdmin,
  deleteRequest
);

module.exports = router;
