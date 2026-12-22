const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { AppError } = require("../utils/validation");

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const LOCAL_UPLOAD_DIR = path.resolve(__dirname, "../uploads");

const ALLOWED_MIME_TYPES = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

const detectImageMimeFromMagicBytes = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
};

const getStorageProvider = () => {
  const raw = (process.env.STORAGE_PROVIDER || "local").trim().toLowerCase();
  return raw === "s3" ? "s3" : "local";
};

const resolveSafeLocalPath = (storageKey) => {
  if (typeof storageKey !== "string" || !storageKey || storageKey.includes("\0")) {
    throw new AppError(400, "Invalid photo storage key.");
  }
  const safeBase = path.basename(storageKey);
  if (safeBase !== storageKey) {
    throw new AppError(400, "Invalid photo storage key.");
  }
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, safeBase);
  if (!resolved.startsWith(LOCAL_UPLOAD_DIR + path.sep)) {
    throw new AppError(400, "Invalid photo storage path.");
  }
  return resolved;
};

const validatePhotoFile = (file) => {
  if (!file) return null;

  if (!file.buffer || file.buffer.length === 0) {
    throw new AppError(400, "Uploaded image file is empty.");
  }

  if (file.buffer.length > MAX_PHOTO_BYTES) {
    throw new AppError(400, "Vehicle photo must be 5 MB or smaller.");
  }

  const declaredMime = String(file.mimetype || "").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(declaredMime)) {
    throw new AppError(
      400,
      "Only JPEG, PNG, and WebP vehicle photographs are supported."
    );
  }

  const detectedMime = detectImageMimeFromMagicBytes(file.buffer);
  if (!detectedMime || detectedMime !== declaredMime) {
    throw new AppError(
      400,
      "Uploaded file content does not match a valid JPEG, PNG, or WebP image."
    );
  }

  const safeOriginal = path
    .basename(String(file.originalname || "vehicle-photo"))
    .replace(/[^\w.\- ]/g, "_")
    .slice(0, 120);

  return {
    buffer: file.buffer,
    mimeType: detectedMime,
    extension: ALLOWED_MIME_TYPES.get(detectedMime),
    sizeBytes: file.buffer.length,
    originalName: safeOriginal || "vehicle-photo"
  };
};

const assertS3Configured = () => {
  const required = ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missing = required.filter((key) => !(process.env[key] || "").trim());
  if (missing.length > 0) {
    throw new AppError(
      503,
      "Cloud photo storage is selected but not configured on this server."
    );
  }
};

const saveVehiclePhoto = async (validatedFile) => {
  const provider = getStorageProvider();
  const storageKey = `${crypto.randomUUID()}${validatedFile.extension}`;

  if (provider === "s3") {
    assertS3Configured();
    // Placeholder guard so production never silently pretends S3 upload succeeded
    // without an installed object-storage SDK adapter.
    throw new AppError(
      503,
      "S3 object storage credentials detected, but the S3 SDK upload adapter is not yet enabled in this build. Set STORAGE_PROVIDER=local for local development or attach an S3 client adapter."
    );
  }

  await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
  const targetPath = resolveSafeLocalPath(storageKey);
  await fs.writeFile(targetPath, validatedFile.buffer, { flag: "wx" });

  return {
    storageProvider: "local",
    storageKey,
    mimeType: validatedFile.mimeType,
    sizeBytes: validatedFile.sizeBytes,
    originalName: validatedFile.originalName
  };
};

const readVehiclePhoto = async (photoRecord) => {
  if (!photoRecord) {
    throw new AppError(404, "Vehicle photo not found.");
  }

  if (photoRecord.storageProvider === "s3") {
    assertS3Configured();
    throw new AppError(
      503,
      "S3 photo retrieval adapter is not enabled in this build."
    );
  }

  const filePath = resolveSafeLocalPath(photoRecord.storageKey);
  try {
    const buffer = await fs.readFile(filePath);
    return {
      buffer,
      mimeType: ALLOWED_MIME_TYPES.has(photoRecord.mimeType)
        ? photoRecord.mimeType
        : "application/octet-stream"
    };
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new AppError(404, "Vehicle photo file is unavailable.");
    }
    throw err;
  }
};

const deleteVehiclePhoto = async (photoRecord) => {
  if (!photoRecord) return;
  if (photoRecord.storageProvider === "local") {
    try {
      const filePath = resolveSafeLocalPath(photoRecord.storageKey);
      await fs.unlink(filePath);
    } catch {
      // Ignore missing file on cleanup.
    }
  }
};

const isLocalStorageAllowedInEnv = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const provider = getStorageProvider();
  return {
    provider,
    persistentNotice:
      isProduction && provider === "local"
        ? "Local photo storage is ephemeral on most cloud platforms; configure object storage for durable production uploads."
        : null
  };
};

module.exports = {
  MAX_PHOTO_BYTES,
  validatePhotoFile,
  saveVehiclePhoto,
  readVehiclePhoto,
  deleteVehiclePhoto,
  getStorageProvider,
  isLocalStorageAllowedInEnv
};
