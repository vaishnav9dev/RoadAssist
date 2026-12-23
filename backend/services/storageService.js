const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { AppError } = require("../utils/validation");

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const LOCAL_UPLOAD_DIR = path.resolve(__dirname, "../uploads");
const DEFAULT_SUPABASE_BUCKET = "vehicle-photos";
const SUPPORTED_PROVIDERS = new Set(["local", "supabase", "s3"]);

const ALLOWED_MIME_TYPES = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

let cachedSupabaseClient = null;
let cachedSupabaseKey = "";
let supabaseClientFactoryForTests = null;

const setSupabaseClientFactoryForTests = (factory = null) => {
  supabaseClientFactoryForTests = typeof factory === "function" ? factory : null;
  cachedSupabaseClient = null;
  cachedSupabaseKey = "";
};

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
  if (!SUPPORTED_PROVIDERS.has(raw)) {
    throw new AppError(
      503,
      "Unsupported photo storage provider configured on this server."
    );
  }
  return raw;
};

const assertSafeStorageKey = (storageKey) => {
  if (
    typeof storageKey !== "string" ||
    !storageKey ||
    storageKey.includes("\0") ||
    storageKey.includes("/") ||
    storageKey.includes("\\") ||
    storageKey.includes("..")
  ) {
    throw new AppError(400, "Invalid photo storage key.");
  }
  const safeBase = path.basename(storageKey);
  if (safeBase !== storageKey || safeBase === "." || safeBase === "..") {
    throw new AppError(400, "Invalid photo storage key.");
  }
  return safeBase;
};

const resolveSafeLocalPath = (storageKey) => {
  const safeBase = assertSafeStorageKey(storageKey);
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, safeBase);
  if (!resolved.startsWith(LOCAL_UPLOAD_DIR + path.sep)) {
    throw new AppError(400, "Invalid photo storage path.");
  }
  return resolved;
};

const formatSafeStorageError = (error) => {
  const statusCode =
    error?.statusCode ?? error?.status ?? error?.originalError?.status ?? null;
  const code = typeof error?.code === "string" ? error.code : null;
  const name = typeof error?.name === "string" ? error.name : "StorageError";
  return {
    name,
    ...(statusCode !== null && statusCode !== undefined ? { statusCode } : {}),
    ...(code ? { code } : {})
  };
};

const getSupabaseStorageConfig = () => {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_SUPABASE_BUCKET).trim();

  if (!url || !serviceRoleKey) {
    throw new AppError(
      503,
      "Supabase vehicle photo storage is selected but not configured on this server."
    );
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError(
      503,
      "Supabase storage URL configuration is invalid."
    );
  }

  const isLocalhost =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  const allowHttpLocal =
    process.env.NODE_ENV !== "production" && isLocalhost && parsed.protocol === "http:";

  if ((parsed.protocol !== "https:" && !allowHttpLocal) || parsed.username || parsed.password) {
    throw new AppError(
      503,
      "Supabase storage URL configuration is invalid."
    );
  }

  if (!bucket || !/^[a-z0-9][a-z0-9._-]{1,62}$/i.test(bucket)) {
    throw new AppError(
      503,
      "Supabase storage bucket configuration is invalid."
    );
  }

  return { url, serviceRoleKey, bucket };
};

const getSupabaseStorageClient = () => {
  const config = getSupabaseStorageConfig();

  if (supabaseClientFactoryForTests) {
    return {
      client: supabaseClientFactoryForTests(config),
      bucket: config.bucket
    };
  }

  const cacheKey = `${config.url}|${crypto
    .createHash("sha256")
    .update(config.serviceRoleKey)
    .digest("hex")}`;

  if (!cachedSupabaseClient || cachedSupabaseKey !== cacheKey) {
    cachedSupabaseClient = createClient(config.url, config.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
    cachedSupabaseKey = cacheKey;
  }

  return {
    client: cachedSupabaseClient,
    bucket: config.bucket
  };
};

const isNotFoundStorageError = (error) => {
  const status = Number(error?.statusCode ?? error?.status ?? 0);
  if (status === 404 || status === 400) {
    const msg = String(error?.message || "").toLowerCase();
    return status === 404 || msg.includes("not found") || msg.includes("object not found");
  }
  return false;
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

const isPhotoUploadEnabled = () => {
  const isProduction = process.env.NODE_ENV === "production";
  let provider;
  try {
    provider = getStorageProvider();
  } catch {
    return { enabled: false, reason: "unsupported_provider" };
  }

  if (provider === "supabase") {
    try {
      getSupabaseStorageConfig();
      return { enabled: true, reason: null };
    } catch {
      return { enabled: false, reason: "supabase_not_configured" };
    }
  }

  if (provider === "s3") {
    return { enabled: false, reason: "s3_not_enabled" };
  }

  if (provider === "local") {
    if (isProduction) {
      return { enabled: false, reason: "local_disabled_in_production" };
    }
    return { enabled: true, reason: null };
  }

  return { enabled: false, reason: "unsupported_provider" };
};

const assertPhotoUploadEnabled = () => {
  const status = isPhotoUploadEnabled();
  if (!status.enabled) {
    throw new AppError(
      503,
      "Vehicle photo uploads are temporarily unavailable during beta."
    );
  }
  return status;
};

const saveVehiclePhoto = async (validatedFile) => {
  assertPhotoUploadEnabled();
  const provider = getStorageProvider();
  const storageKey = assertSafeStorageKey(`${crypto.randomUUID()}${validatedFile.extension}`);

  if (provider === "supabase") {
    const { client, bucket } = getSupabaseStorageClient();
    const { error } = await client.storage
      .from(bucket)
      .upload(storageKey, validatedFile.buffer, {
        contentType: validatedFile.mimeType,
        upsert: false
      });

    if (error) {
      console.error("Vehicle photo upload failed:", {
        provider: "supabase",
        bucket,
        storageKey,
        ...formatSafeStorageError(error)
      });
      throw new AppError(
        502,
        "Unable to store vehicle photograph in cloud storage."
      );
    }

    return {
      storageProvider: "supabase",
      storageKey,
      mimeType: validatedFile.mimeType,
      sizeBytes: validatedFile.sizeBytes,
      originalName: validatedFile.originalName
    };
  }

  if (provider === "s3") {
    assertS3Configured();
    // Placeholder guard so production never silently pretends S3 upload succeeded
    // without an installed object-storage SDK adapter.
    throw new AppError(
      503,
      "S3 object storage credentials detected, but the S3 SDK upload adapter is not yet enabled in this build. Set STORAGE_PROVIDER=local for local development or STORAGE_PROVIDER=supabase for Supabase Storage."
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

  const safeKey = assertSafeStorageKey(photoRecord.storageKey);
  const safeMime = ALLOWED_MIME_TYPES.has(photoRecord.mimeType)
    ? photoRecord.mimeType
    : "application/octet-stream";

  if (photoRecord.storageProvider === "supabase") {
    const { client, bucket } = getSupabaseStorageClient();
    const { data, error } = await client.storage.from(bucket).download(safeKey);

    if (error) {
      if (isNotFoundStorageError(error)) {
        throw new AppError(404, "Vehicle photo file is unavailable.");
      }
      console.error("Vehicle photo download failed:", {
        provider: "supabase",
        bucket,
        storageKey: safeKey,
        ...formatSafeStorageError(error)
      });
      throw new AppError(
        502,
        "Unable to retrieve vehicle photograph from cloud storage."
      );
    }

    if (!data) {
      throw new AppError(404, "Vehicle photo file is unavailable.");
    }

    const buffer = Buffer.isBuffer(data)
      ? data
      : data instanceof Uint8Array
        ? Buffer.from(data)
        : Buffer.from(await data.arrayBuffer());

    return {
      buffer,
      mimeType: safeMime
    };
  }

  if (photoRecord.storageProvider === "s3") {
    assertS3Configured();
    throw new AppError(
      503,
      "S3 photo retrieval adapter is not enabled in this build."
    );
  }

  if (photoRecord.storageProvider !== "local") {
    throw new AppError(
      502,
      "Unsupported photo storage provider for this record."
    );
  }

  const filePath = resolveSafeLocalPath(safeKey);
  try {
    const buffer = await fs.readFile(filePath);
    return {
      buffer,
      mimeType: safeMime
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

  if (photoRecord.storageProvider === "supabase") {
    try {
      const safeKey = assertSafeStorageKey(photoRecord.storageKey);
      const { client, bucket } = getSupabaseStorageClient();
      const { error } = await client.storage.from(bucket).remove([safeKey]);
      if (error) {
        console.error("Vehicle photo deletion failed:", {
          provider: "supabase",
          bucket,
          storageKey: safeKey,
          ...formatSafeStorageError(error)
        });
      }
    } catch (error) {
      console.error("Vehicle photo deletion failed:", {
        provider: "supabase",
        storageKey: typeof photoRecord.storageKey === "string" ? path.basename(photoRecord.storageKey) : "invalid",
        ...formatSafeStorageError(error)
      });
    }
    return;
  }

  if (photoRecord.storageProvider === "local") {
    try {
      const filePath = resolveSafeLocalPath(photoRecord.storageKey);
      await fs.unlink(filePath);
    } catch (err) {
      if (err?.code !== "ENOENT") {
        console.error("Vehicle photo deletion failed:", {
          provider: "local",
          storageKey: typeof photoRecord.storageKey === "string" ? path.basename(photoRecord.storageKey) : "invalid",
          ...formatSafeStorageError(err)
        });
      }
    }
  }
};

const isLocalStorageAllowedInEnv = () => {
  const isProduction = process.env.NODE_ENV === "production";
  let provider = "local";
  try {
    provider = getStorageProvider();
  } catch {
    return {
      provider: "invalid",
      persistentNotice:
        "Unsupported STORAGE_PROVIDER configured; set STORAGE_PROVIDER to local or supabase."
    };
  }
  return {
    provider,
    persistentNotice:
      isProduction && provider === "local"
        ? "Vehicle photo uploads are disabled in production because STORAGE_PROVIDER is set to local. Configure Supabase Storage (STORAGE_PROVIDER=supabase) to enable durable uploads."
        : isProduction && provider === "supabase" && !isPhotoUploadEnabled().enabled
          ? "Vehicle photo uploads are disabled in production until Supabase Storage credentials are configured."
          : null
  };
};

module.exports = {
  MAX_PHOTO_BYTES,
  DEFAULT_SUPABASE_BUCKET,
  validatePhotoFile,
  saveVehiclePhoto,
  readVehiclePhoto,
  deleteVehiclePhoto,
  getStorageProvider,
  getSupabaseStorageConfig,
  isPhotoUploadEnabled,
  assertPhotoUploadEnabled,
  isLocalStorageAllowedInEnv,
  setSupabaseClientFactoryForTests
};
