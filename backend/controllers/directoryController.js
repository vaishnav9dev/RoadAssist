const { getStore } = require("../db");
const { ALLOWED_DIRECTORY_CATEGORIES } = require("../db/constants");
const {
  cleanString,
  parsePositiveInt,
  parseOptionalCoordinate,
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

const parseDirectoryPayload = (body = {}) => {
  const name = cleanString(body.name, 140);
  const category = cleanString(body.category, 60);
  const address = cleanString(body.address, 400);
  const phone = cleanString(body.phone, 30);
  const hours = cleanString(body.hours, 120);
  const description = cleanString(body.description, 600);
  const isDemo = Boolean(body.isDemo);
  const active = body.active !== false;

  if (!name || !category || !address) {
    throw new AppError(400, "Name, category, and address are required.");
  }

  if (!ALLOWED_DIRECTORY_CATEGORIES.has(category)) {
    throw new AppError(400, "Please select a valid directory category.");
  }

  const latCheck = parseOptionalCoordinate(body.latitude, -90, 90);
  const lngCheck = parseOptionalCoordinate(body.longitude, -180, 180);
  if (!latCheck.valid || !lngCheck.valid) {
    throw new AppError(400, "Invalid latitude or longitude values.");
  }

  return {
    name,
    category,
    address,
    phone,
    hours,
    description,
    latitude: latCheck.value,
    longitude: lngCheck.value,
    isDemo,
    active
  };
};

// PUBLIC: Active nearby service directory entries
const getDirectory = async (req, res) => {
  try {
    const category = cleanString(req.query?.category, 60);
    const entries = await getStore().listDirectoryEntries({
      includeInactive: false,
      category: category || "All"
    });
    return res.json(entries);
  } catch (error) {
    return handleError(res, error, "Unable to load service directory.");
  }
};

// ADMIN: All directory entries (including inactive)
const getAdminDirectory = async (req, res) => {
  try {
    const entries = await getStore().listDirectoryEntries({
      includeInactive: true,
      category: "All"
    });
    return res.json(entries);
  } catch (error) {
    return handleError(res, error, "Unable to load service directory.");
  }
};

// ADMIN: Create directory entry
const createDirectoryEntry = async (req, res) => {
  try {
    const payload = parseDirectoryPayload(req.body);
    const entry = await getStore().createDirectoryEntry(payload, req.user.id);
    return res.status(201).json({
      success: true,
      message: "Directory entry created.",
      entry
    });
  } catch (error) {
    return handleError(res, error, "Unable to create directory entry.");
  }
};

// ADMIN: Update directory entry
const updateDirectoryEntry = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid directory entry ID.");
    const payload = parseDirectoryPayload(req.body);
    const entry = await getStore().updateDirectoryEntry(id, payload);
    return res.json({
      success: true,
      message: "Directory entry updated.",
      entry
    });
  } catch (error) {
    return handleError(res, error, "Unable to update directory entry.");
  }
};

// ADMIN: Delete directory entry
const deleteDirectoryEntry = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new AppError(400, "Invalid directory entry ID.");
    await getStore().deleteDirectoryEntry(id);
    return res.json({
      success: true,
      message: "Directory entry deleted."
    });
  } catch (error) {
    return handleError(res, error, "Unable to delete directory entry.");
  }
};

module.exports = {
  getDirectory,
  getAdminDirectory,
  createDirectoryEntry,
  updateDirectoryEntry,
  deleteDirectoryEntry
};
