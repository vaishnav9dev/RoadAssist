const express = require("express");
const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const {
  getDirectory,
  getAdminDirectory,
  createDirectoryEntry,
  updateDirectoryEntry,
  deleteDirectoryEntry
} = require("../controllers/directoryController");

const router = express.Router();

// Public nearby service directory
router.get("/directory", getDirectory);

// Admin directory management
router.get("/admin/directory", authenticateToken, authorizeRoles("admin"), getAdminDirectory);
router.post("/admin/directory", authenticateToken, authorizeRoles("admin"), createDirectoryEntry);
router.put("/admin/directory/:id", authenticateToken, authorizeRoles("admin"), updateDirectoryEntry);
router.delete("/admin/directory/:id", authenticateToken, authorizeRoles("admin"), deleteDirectoryEntry);

module.exports = router;
