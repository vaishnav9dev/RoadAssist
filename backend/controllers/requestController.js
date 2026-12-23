const { getStore } = require("../db");
const {
  ALLOWED_VEHICLE_TYPES,
  ALLOWED_PROBLEM_TYPES,
  ALLOWED_PRIORITIES,
  ALLOWED_SERVICE_TIMES
} = require("../db/constants");
const {
  validatePhotoFile,
  saveVehiclePhoto,
  readVehiclePhoto,
  deleteVehiclePhoto,
  assertPhotoUploadEnabled
} = require("../services/storageService");
const {
  cleanString,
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

// CUSTOMER: Create a roadside assistance request (JSON or multipart/form-data with optional photo)
const createRequest = async (req, res) => {
  let savedPhotoMeta = null;
  try {
    const customerName = cleanString(req.body?.customerName, 120);
    const phoneNumber = cleanString(req.body?.phoneNumber, 20);
    const vehicleTypeRaw = cleanString(req.body?.vehicleType, 40) || "Car";
    const vehicleBrand = cleanString(req.body?.vehicleBrand, 80);
    const vehicleModel = cleanString(req.body?.vehicleModel, 80);
    const vehicleNumber = cleanString(req.body?.vehicleNumber, 40).toUpperCase();
    const problemTypeRaw = cleanString(req.body?.problemType, 80) || "Puncture Repair";
    const problemDescription = cleanString(req.body?.problemDescription, 1500);
    const serviceTimeRaw = cleanString(req.body?.serviceTime, 40) || "Immediately";
    const priorityRaw = cleanString(req.body?.priority, 30) || "Normal";
    const location = cleanString(req.body?.location, 400);

    if (!customerName || !phoneNumber || !vehicleNumber || !problemDescription) {
      throw new AppError(400, "Please fill all required fields.");
    }

    if (!isValidPhone(phoneNumber)) {
      throw new AppError(400, "Phone number must contain 10 digits.");
    }

    if (!ALLOWED_VEHICLE_TYPES.has(vehicleTypeRaw)) {
      throw new AppError(400, "Please select a valid vehicle type.");
    }

    if (!ALLOWED_PROBLEM_TYPES.has(problemTypeRaw)) {
      throw new AppError(400, "Please select a valid problem category.");
    }

    if (!ALLOWED_PRIORITIES.has(priorityRaw)) {
      throw new AppError(400, "Please select a valid priority level.");
    }

    if (!ALLOWED_SERVICE_TIMES.has(serviceTimeRaw)) {
      throw new AppError(400, "Please select a valid service time.");
    }

    const latCheck = parseOptionalCoordinate(req.body?.latitude, -90, 90);
    const lngCheck = parseOptionalCoordinate(req.body?.longitude, -180, 180);
    if (!latCheck.valid || !lngCheck.valid) {
      throw new AppError(400, "Invalid location coordinates.");
    }

    if (!location && (latCheck.value === null || lngCheck.value === null)) {
      throw new AppError(400, "Please provide a service location or use current location.");
    }

    if (req.file) {
      assertPhotoUploadEnabled();
      const validated = validatePhotoFile(req.file);
      savedPhotoMeta = await saveVehiclePhoto(validated);
    }

    const request = await getStore().createRequest(
      req.user,
      {
        customerName,
        phoneNumber,
        vehicleType: vehicleTypeRaw,
        vehicleBrand,
        vehicleModel,
        vehicleNumber,
        problemType: problemTypeRaw,
        problemDescription,
        serviceTime: serviceTimeRaw,
        priority: priorityRaw,
        location:
          location ||
          `Lat: ${latCheck.value.toFixed(5)}, Lng: ${lngCheck.value.toFixed(5)}`,
        latitude: latCheck.value,
        longitude: lngCheck.value
      },
      savedPhotoMeta
    );

    return res.status(201).json({
      success: true,
      message: "Request submitted successfully.",
      request
    });
  } catch (error) {
    if (savedPhotoMeta) {
      await deleteVehiclePhoto(savedPhotoMeta);
    }
    return handleError(res, error, "Unable to create request.");
  }
};

// CUSTOMER / ADMIN / MECHANIC: List permitted requests
const getRequests = async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    const status = cleanString(req.query?.status, 30);
    const rawScope = cleanString(req.query?.scope, 20).toLowerCase();
    if (rawScope && !["customer", "mechanic", "all"].includes(rawScope)) {
      throw new AppError(400, "Invalid request scope. Use customer, mechanic, or all.");
    }
    const result = await getStore().listRequests(req.user, {
      ...pagination,
      status,
      scope: rawScope || undefined
    });
    return res.json(result);
  } catch (error) {
    return handleError(res, error, "Unable to load requests.");
  }
};

// CUSTOMER / ADMIN / MECHANIC: Get single permitted request
const getRequestById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const request = await getStore().getRequestByIdForUser(req.user, id);
    return res.json({ success: true, request });
  } catch (error) {
    return handleError(res, error, "Unable to load request.");
  }
};

// CUSTOMER / ADMIN / MECHANIC: Serve protected vehicle photograph
const getRequestPhoto = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const photoRecord = await getStore().getRequestPhotoRecord(req.user, id);
    const { buffer, mimeType } = await readVehiclePhoto(photoRecord);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");
    return res.send(buffer);
  } catch (error) {
    return handleError(res, error, "Unable to load vehicle photo.");
  }
};

// ADMIN: Assign approved available mechanic (transactional)
const assignMechanic = async (req, res) => {
  try {
    const requestId = parsePositiveInt(req.params.id);
    const mechanicId = parsePositiveInt(req.body?.mechanicId);

    if (!requestId) {
      throw new AppError(400, "Invalid request ID.");
    }
    if (!mechanicId) {
      throw new AppError(400, "Please select a valid mechanic.");
    }

    const request = await getStore().assignMechanic(requestId, mechanicId, req.user.id);
    return res.json({
      success: true,
      message: `Assigned ${request.assignedMechanicName} to Request #${request.id}.`,
      request
    });
  } catch (error) {
    return handleError(res, error, "Unable to assign mechanic.");
  }
};

// MECHANIC: Accept assigned job
const acceptRequest = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const request = await getStore().acceptRequest(id, req.user);
    return res.json({
      success: true,
      message: "Job accepted successfully.",
      request
    });
  } catch (error) {
    return handleError(res, error, "Unable to accept request.");
  }
};

// MECHANIC: Decline assigned job (returns to Pending for admin reassignment)
const declineRequest = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const reason = cleanString(req.body?.reason, 300) || null;
    const request = await getStore().declineRequest(id, req.user, reason);
    return res.json({
      success: true,
      message: `Request #${request.id} declined and returned for admin reassignment.`,
      request
    });
  } catch (error) {
    return handleError(res, error, "Unable to decline request.");
  }
};

// MECHANIC: Update job status (Accepted -> Repairing -> Completed)
const updateStatus = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const status = cleanString(req.body?.status, 30);
    if (!status) throw new AppError(400, "A valid status value is required.");

    const request = await getStore().updateRequestStatus(id, req.user, status);
    return res.json({
      success: true,
      message: `Request #${request.id} updated to ${status}.`,
      request
    });
  } catch (error) {
    return handleError(res, error, "Unable to update request status.");
  }
};

// CUSTOMER / ADMIN: Cancel a request
const cancelRequest = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const reason = cleanString(req.body?.reason, 300) || null;
    const request = await getStore().cancelRequest(id, req.user, reason);
    return res.json({
      success: true,
      message: `Request #${request.id} cancelled.`,
      request
    });
  } catch (error) {
    return handleError(res, error, "Unable to cancel request.");
  }
};

// ADMIN: Delete a request
const deleteRequest = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid request ID.");
    const { deleted, photo } = await getStore().deleteRequest(id, req.user.id);
    if (photo) {
      await deleteVehiclePhoto(photo);
    }
    return res.json({
      success: true,
      message: `Request #${deleted.id} deleted successfully.`
    });
  } catch (error) {
    return handleError(res, error, "Unable to delete request.");
  }
};

module.exports = {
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
};
