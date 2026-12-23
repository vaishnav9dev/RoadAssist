const { getStore } = require("../db");
const {
  ALLOWED_SPECIALIZATIONS
} = require("../db/constants");
const {
  cleanString,
  normalizeEmail,
  isValidEmail,
  isValidPhone,
  parsePositiveInt,
  parseOptionalCoordinate,
  parsePagination,
  AppError
} = require("../utils/validation");
const { logServerError } = require("../utils/logger");

const handleError = (res, error, fallbackMessage) => {
  if (error instanceof AppError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }
  logServerError(fallbackMessage, error);
  return res.status(500).json({
    success: false,
    message: fallbackMessage
  });
};

// CUSTOMER: Apply to become a mechanic
const applyMechanic = async (req, res) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Authentication required.");
    }
    const isCustomer =
      typeof req.user.isCustomer === "boolean"
        ? req.user.isCustomer
        : req.user.role !== "admin";
    if (!isCustomer) {
      throw new AppError(403, "Only customer accounts can apply to become a mechanic.");
    }

    const fullName = cleanString(req.body?.fullName, 120);
    const phoneNumber = cleanString(req.body?.phoneNumber, 20);
    const email = normalizeEmail(req.body?.email);
    const workshopName = cleanString(req.body?.workshopName, 160);
    const specialization = cleanString(req.body?.specialization, 80);
    const address = cleanString(req.body?.address, 400);
    const rawExperience = req.body?.experience;

    if (
      !fullName ||
      !phoneNumber ||
      !email ||
      !workshopName ||
      rawExperience === undefined ||
      rawExperience === null ||
      rawExperience === "" ||
      !specialization ||
      !address
    ) {
      throw new AppError(400, "Please provide all required fields.");
    }

    if (!isValidPhone(phoneNumber)) {
      throw new AppError(400, "Phone number must contain 10 digits.");
    }

    if (!isValidEmail(email)) {
      throw new AppError(400, "Please provide a valid email address.");
    }

    const experienceValue = Number(rawExperience);
    if (!Number.isInteger(experienceValue) || experienceValue < 0 || experienceValue > 70) {
      throw new AppError(400, "Experience must be a whole number between 0 and 70.");
    }

    if (!ALLOWED_SPECIALIZATIONS.has(specialization)) {
      throw new AppError(400, "Please select a valid specialization.");
    }

    const latCheck = parseOptionalCoordinate(req.body?.latitude, -90, 90);
    const lngCheck = parseOptionalCoordinate(req.body?.longitude, -180, 180);
    if (!latCheck.valid || !lngCheck.valid) {
      throw new AppError(400, "Invalid workshop coordinates.");
    }

    const mechanic = await getStore().applyMechanic(req.user, {
      fullName,
      phoneNumber,
      email,
      workshopName,
      experience: experienceValue,
      specialization,
      address,
      latitude: latCheck.value,
      longitude: lngCheck.value
    });

    return res.status(201).json({
      success: true,
      message: "Application submitted successfully.",
      mechanic
    });
  } catch (error) {
    return handleError(res, error, "Unable to submit application.");
  }
};

// ADMIN: Get mechanic applications
const getMechanicApplications = async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    const status = cleanString(req.query?.status, 30);
    const result = await getStore().listMechanicApplications({
      ...pagination,
      status
    });
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, "Unable to load mechanic applications.");
  }
};

// ADMIN: Get approved mechanics with live availability
const getApprovedMechanics = async (req, res) => {
  try {
    const mechanics = await getStore().listApprovedMechanics();
    return res.status(200).json(mechanics);
  } catch (error) {
    return handleError(res, error, "Unable to load approved mechanics.");
  }
};

// ADMIN: Approve mechanic application
const approveMechanic = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      throw new AppError(400, "Invalid mechanic application ID.");
    }
    const mechanic = await getStore().approveMechanic(id, req.user.id);
    return res.json({
      success: true,
      message: "Mechanic approved successfully. Customer access is retained and mechanic capabilities are now active.",
      mechanic
    });
  } catch (error) {
    return handleError(res, error, "Unable to approve mechanic application.");
  }
};

// ADMIN: Reject mechanic application
const rejectMechanic = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      throw new AppError(400, "Invalid mechanic application ID.");
    }
    const reason = cleanString(req.body?.reason, 300) || null;
    const mechanic = await getStore().rejectMechanic(id, req.user.id, reason);
    return res.json({
      success: true,
      message: "Mechanic application rejected.",
      mechanic
    });
  } catch (error) {
    return handleError(res, error, "Unable to reject mechanic application.");
  }
};

module.exports = {
  applyMechanic,
  getMechanicApplications,
  getApprovedMechanics,
  approveMechanic,
  rejectMechanic
};