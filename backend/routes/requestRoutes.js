const express = require("express");
const multer = require("multer");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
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

// Customer creates request
router.post(
  "/request-mechanic",
  authenticateToken,
  authorizeRoles("customer"),
  optionalPhotoUpload,
  createRequest
);

// Admin, customer and mechanic see permitted requests
router.get(
  "/requests",
  authenticateToken,
  authorizeRoles("admin", "customer", "mechanic"),
  getRequests
);

// Single request detail (ownership/assignment checked)
router.get(
  "/requests/:id",
  authenticateToken,
  authorizeRoles("admin", "customer", "mechanic"),
  getRequestById
);

// Protected vehicle photo retrieval
router.get(
  "/requests/:id/photo",
  authenticateToken,
  authorizeRoles("admin", "customer", "mechanic"),
  getRequestPhoto
);

// Admin manually assigns approved available mechanic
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

// Assigned mechanic declines job (returns request to Pending)
router.put(
  "/decline-request/:id",
  authenticateToken,
  authorizeRoles("mechanic"),
  declineRequest
);

// Assigned mechanic updates progress (Accepted -> Repairing -> Completed)
router.put(
  "/update-status/:id",
  authenticateToken,
  authorizeRoles("mechanic"),
  updateStatus
);

// Customer (own Pending/Assigned) or Admin cancels request
router.put(
  "/cancel-request/:id",
  authenticateToken,
  authorizeRoles("customer", "admin"),
  cancelRequest
);

// Only admin can delete
router.delete(
  "/delete-request/:id",
  authenticateToken,
  authorizeRoles("admin"),
  deleteRequest
);

module.exports = router;
