const express = require("express");

const router = express.Router();

const {
  createRequest,
  getRequests
} = require("../controllers/requestController");

router.post("/request-mechanic", createRequest);

router.get("/requests", getRequests);

module.exports = router;