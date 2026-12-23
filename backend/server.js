require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { rateLimit } = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const crypto = require("crypto");

const { getStore } = require("./db");
const authenticateToken = require("./middleware/authMiddleware");
const {
  setSessionCookie,
  clearSessionCookie,
  verifyCsrfForCookieAuth,
  isCrossSiteEmbedEnabled
} = require("./middleware/authMiddleware");
const {
  isLocalStorageAllowedInEnv,
  isPhotoUploadEnabled
} = require("./services/storageService");
const {
  sendPasswordResetEmail,
  getEmailConfig
} = require("./services/emailService");
const { logServerError, createSafeStartupError } = require("./utils/logger");
const {
  cleanString,
  normalizeEmail,
  isValidEmail,
  isValidPhone,
  AppError
} = require("./utils/validation");
const requestRoutes = require("./routes/requestRoutes");
const mechanicRoutes = require("./routes/mechanicRoutes");
const directoryRoutes = require("./routes/directoryRoutes");

const configureJwtSecret = (isProduction) => {
  const configured =
    typeof process.env.JWT_SECRET === "string"
      ? process.env.JWT_SECRET.trim()
      : "";

  if (!configured) {
    if (isProduction) {
      throw createSafeStartupError(
        "JWT_SECRET environment variable is required in production."
      );
    }
    process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
    console.warn(
      "[DEV ONLY] JWT_SECRET is not set. Generated an ephemeral secret for this process; " +
        "existing sessions will be invalidated on restart. Configure JWT_SECRET in .env for persistent sessions."
    );
  } else if (isProduction && Buffer.byteLength(configured, "utf8") < 32) {
    throw createSafeStartupError(
      "JWT_SECRET must be at least 32 bytes long in production."
    );
  } else {
    process.env.JWT_SECRET = configured;
  }
};

const isValidPostgresUrl = (rawValue) => {
  if (typeof rawValue !== "string") {
    return false;
  }
  const trimmed = rawValue.trim();
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
};

const parseAndValidateCorsOrigins = (rawValue, isProduction) => {
  if (typeof rawValue !== "string" || !rawValue.trim()) {
    return [];
  }

  const origins = new Set();
  const entries = rawValue
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  for (const entry of entries) {
    if (entry === "*") {
      if (isProduction) {
        throw createSafeStartupError(
          "CORS_ORIGINS cannot include wildcard '*' in production."
        );
      }
      continue;
    }

    let parsed;
    try {
      parsed = new URL(entry);
    } catch {
      throw createSafeStartupError(
        "CORS_ORIGINS contains an invalid origin URL. Provide comma-separated http(s) origins."
      );
    }

    if (parsed.username || parsed.password) {
      throw createSafeStartupError(
        "CORS_ORIGINS entries must not contain embedded credentials."
      );
    }

    if (isProduction && parsed.protocol !== "https:") {
      throw createSafeStartupError(
        "CORS_ORIGINS entries must use https:// in production."
      );
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw createSafeStartupError(
        "CORS_ORIGINS entries must use http:// or https://."
      );
    }

    origins.add(parsed.origin);
  }

  return Array.from(origins);
};

const getEnvAdminConfig = () => {
  const email =
    typeof process.env.ADMIN_EMAIL === "string"
      ? process.env.ADMIN_EMAIL.trim().toLowerCase()
      : "";
  const password =
    typeof process.env.ADMIN_PASSWORD === "string"
      ? process.env.ADMIN_PASSWORD
      : "";
  const name =
    typeof process.env.ADMIN_NAME === "string" && process.env.ADMIN_NAME.trim()
      ? process.env.ADMIN_NAME.trim()
      : "Admin";
  const phone =
    typeof process.env.ADMIN_PHONE === "string" &&
    /^\d{10}$/.test(process.env.ADMIN_PHONE.trim())
      ? process.env.ADMIN_PHONE.trim()
      : "0000000000";

  return {
    email,
    password,
    name,
    phone,
    configured: Boolean(email && password)
  };
};

const API_PATH_PREFIXES = [
  "/auth/",
  "/register",
  "/login",
  "/me",
  "/logout",
  "/services",
  "/request-mechanic",
  "/requests",
  "/assign-request",
  "/accept-request",
  "/decline-request",
  "/update-status",
  "/cancel-request",
  "/delete-request",
  "/apply-mechanic",
  "/mechanic-applications",
  "/approved-mechanics",
  "/approve-mechanic",
  "/reject-mechanic",
  "/directory",
  "/admin/directory"
];

const SAFE_PRISMA_DIAGNOSTICS = {
  P1000: "Authentication failed against the PostgreSQL server.",
  P1001: "Database server could not be reached.",
  P1002: "Database connection timed out.",
  P1003: "Specified database does not exist.",
  P1012: "Invalid database configuration or missing DATABASE_URL.",
  P1013: "Provided DATABASE_URL connection string is invalid.",
  P1017: "Database server closed the connection.",
  P2021: "Required database table does not exist (run database migrations)."
};

const getSafeDevDbDiagnostic = (error) => {
  const candidates = [error?.errorCode, error?.code];
  const matched = candidates.find(
    (code) => typeof code === "string" && /^P\d{4}$/.test(code)
  );
  const rawMessage = String(error?.message || "");
  let errorCode = matched || "UNKNOWN";

  if (errorCode === "UNKNOWN") {
    const codeInMessage = rawMessage.match(/\b(P\d{4})\b/);
    if (codeInMessage && SAFE_PRISMA_DIAGNOSTICS[codeInMessage[1]]) {
      errorCode = codeInMessage[1];
    } else if (/authentication failed/i.test(rawMessage)) {
      errorCode = "P1000";
    } else if (/can't reach database server/i.test(rawMessage)) {
      errorCode = "P1001";
    } else if (/table .* does not exist/i.test(rawMessage)) {
      errorCode = "P2021";
    }
  }

  const message =
    SAFE_PRISMA_DIAGNOSTICS[errorCode] ||
    (errorCode !== "UNKNOWN"
      ? "Prisma initialization or query error occurred."
      : "Unclassified database initialization error.");

  return { errorCode, message };
};

const createApp = ({ disableRateLimit = false, dbStartupError = null } = {}) => {
  const app = express();
  const isProduction = process.env.NODE_ENV === "production";

  app.set("trust proxy", 1);
  app.disable("etag");
  app.disable("x-powered-by");

  const allowedOrigins = parseAndValidateCorsOrigins(
    process.env.CORS_ORIGINS,
    isProduction
  );

  // Enforce strict CSP and clickjacking protection for standalone production deployments.
  // Dev preview and explicit cross-site embed mode (ALLOW_CROSS_SITE_EMBED=true) relax framing.
  const enableStrictHeaders = isProduction && !isCrossSiteEmbedEnabled();
  app.use(
    helmet({
      contentSecurityPolicy: enableStrictHeaders
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
              fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
              imgSrc: ["'self'", "data:", "blob:"],
              connectSrc: ["'self'", ...allowedOrigins],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: ["'none'"]
            }
          }
        : false,
      frameguard: enableStrictHeaders ? { action: "deny" } : false,
      crossOriginResourcePolicy: { policy: "same-origin" }
    })
  );

  app.use((req, res, next) => {
    if (req.path.startsWith("/assets/")) {
      return next();
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    return next();
  });

  if (allowedOrigins.length > 0) {
    app.use(cors({ origin: allowedOrigins, credentials: true }));
  } else if (!isProduction) {
    app.use(cors({ origin: true, credentials: true }));
  }

  app.use(cookieParser());
  app.use(express.json({ limit: "256kb" }));
  app.use(verifyCsrfForCookieAuth(allowedOrigins));

  const noopLimiter = (_req, _res, next) => next();

  // Note: express-rate-limit uses an in-memory store suitable for single-instance deployments.
  const authLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 40,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: "Too many authentication attempts. Please try again shortly."
        }
      });

  const loginLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 15,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: "Too many login attempts. Please try again shortly."
        }
      });

  const registerLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: "Too many registration attempts. Please try again shortly."
        }
      });

  const apiLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 60 * 1000,
        max: 240,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: "Too many requests. Please slow down and try again."
        }
      });

  const passwordResetLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: "Too many password reset requests. Please try again shortly."
        }
      });

  // Apply general limiter to API write endpoints
  app.use(
    [
      "/request-mechanic",
      "/apply-mechanic",
      "/assign-request",
      "/accept-request",
      "/decline-request",
      "/update-status",
      "/cancel-request",
      "/delete-request",
      "/approve-mechanic",
      "/reject-mechanic",
      "/admin/directory"
    ],
    apiLimiter
  );

  // If a dev-only startup DB failure occurred, keep static UI/pre-warming alive
  // while refusing to fall back silently to in-memory storage.
  if (dbStartupError) {
    app.use((req, res, next) => {
      const isApiPath = API_PATH_PREFIXES.some(
        (prefix) => req.path === prefix || req.path.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`)
      );
      if (!isApiPath) {
        return next();
      }
      return res.status(503).json({
        success: false,
        database: "unavailable",
        message:
          "Database connection failed. Update DATABASE_URL in Secrets (check password and URL-encoding) and restart the server."
      });
    });
  }

  // First-run development admin setup status (never exposes credentials)
  app.get("/auth/setup-status", async (_req, res) => {
    try {
      const store = getStore();
      const adminConfigured = await store.hasAdmin();
      const envAdmin = getEnvAdminConfig();
      const canSetupAdmin = !isProduction && !adminConfigured && !envAdmin.configured;

      return res.json({
        success: true,
        adminConfigured,
        canSetupAdmin
      });
    } catch (error) {
      logServerError("Setup status error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to check setup status."
      });
    }
  });

  // One-time development admin setup (disabled in production or once any admin exists)
  app.post("/auth/setup-admin", authLimiter, async (req, res) => {
    try {
      if (isProduction) {
        return res.status(403).json({
          success: false,
          message: "First-run admin setup is disabled in production."
        });
      }

      const store = getStore();
      const envAdmin = getEnvAdminConfig();
      if (envAdmin.configured || (await store.hasAdmin())) {
        return res.status(409).json({
          success: false,
          message: "An admin account is already configured."
        });
      }

      const name = cleanString(req.body?.name, 120);
      const email = normalizeEmail(req.body?.email);
      const phone = cleanString(req.body?.phone, 20);
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      if (!name || !email || !phone || !password) {
        return res.status(400).json({
          success: false,
          message: "All fields are required."
        });
      }

      if (!isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid email address."
        });
      }

      if (!isValidPhone(phone)) {
        return res.status(400).json({
          success: false,
          message: "Phone number must contain 10 digits."
        });
      }

      if (password.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters."
        });
      }

      if (await store.findUserByEmail(email)) {
        return res.status(409).json({
          success: false,
          message: "Email already registered."
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      if (await store.hasAdmin()) {
        return res.status(409).json({
          success: false,
          message: "An admin account is already configured."
        });
      }

      await store.createUser({
        name,
        email,
        phone,
        passwordHash,
        role: "admin"
      });

      return res.status(201).json({
        success: true,
        message: "Development admin account created. You can now log in."
      });
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.status).json({
          success: false,
          message: error.message
        });
      }
      logServerError("Admin setup error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error."
      });
    }
  });

  // Customer registration (role is always forced to "customer" — prevents mass assignment)
  app.post("/register", registerLimiter, async (req, res) => {
    try {
      const name = cleanString(req.body?.name, 120);
      const email = normalizeEmail(req.body?.email);
      const phone = cleanString(req.body?.phone, 20);
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      if (!name || !email || !phone || !password) {
        return res.status(400).json({
          success: false,
          message: "All fields are required."
        });
      }

      if (!isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid email address."
        });
      }

      if (!isValidPhone(phone)) {
        return res.status(400).json({
          success: false,
          message: "Phone number must contain 10 digits."
        });
      }

      if (password.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters."
        });
      }

      const store = getStore();
      const existing = await store.findUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          success: false,
          message: "Email already registered."
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      await store.createUser({
        name,
        email,
        phone,
        passwordHash,
        role: "customer"
      });

      return res.status(201).json({
        success: true,
        message: "Registration successful."
      });
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.status).json({
          success: false,
          message: error.message
        });
      }
      logServerError("Registration error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error."
      });
    }
  });

  // Login (sets HttpOnly session cookie + returns Bearer token for API clients)
  app.post("/login", loginLimiter, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      if (!email || !password) {
        return res.status(400).json({
          success: false,
          message: "Email and password are required."
        });
      }

      const store = getStore();
      const user = await store.findUserByEmail(email);
      if (!user) {
        return res.status(401).json({
          success: false,
          message: "Invalid email or password."
        });
      }

      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        return res.status(401).json({
          success: false,
          message: "Invalid email or password."
        });
      }

      const jti = crypto.randomUUID();
      const token = jwt.sign(
        {
          id: user.id,
          role: user.role,
          email: user.email,
          jti,
          tv: typeof user.tokenVersion === "number" ? user.tokenVersion : 0
        },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: "7d" }
      );

      setSessionCookie(req, res, token);

      const payload = await store.buildAuthUserPayload(user);
      return res.json({
        success: true,
        token,
        role: payload.role,
        name: payload.name,
        id: payload.id,
        email: payload.email,
        phone: payload.phone,
        isCustomer: payload.isCustomer,
        isMechanic: payload.isMechanic,
        isAdmin: payload.isAdmin,
        capabilities: payload.capabilities,
        mechanicId: payload.mechanicId,
        mechanicStatus: payload.mechanicStatus,
        mechanicProfile: payload.mechanicProfile
      });
    } catch (error) {
      logServerError("Login error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error."
      });
    }
  });

  // Get current authenticated user profile & live role
  app.get("/me", authenticateToken, async (req, res) => {
    try {
      const store = getStore();
      const user = await store.findUserById(req.user.id);
      if (!user) {
        clearSessionCookie(req, res);
        return res.status(401).json({
          success: false,
          message: "User account no longer exists."
        });
      }

      const payload = await store.buildAuthUserPayload(user);
      return res.json({
        success: true,
        user: payload
      });
    } catch (error) {
      logServerError("Profile fetch error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to load profile."
      });
    }
  });

  // Logout (revokes current token and clears HttpOnly session cookie)
  app.post("/logout", authenticateToken, async (req, res) => {
    try {
      const store = getStore();
      await store.revokeToken(req.auth?.jti, req.auth?.exp);
      clearSessionCookie(req, res);
      return res.json({
        success: true,
        message: "Logged out successfully."
      });
    } catch (error) {
      logServerError("Logout error:", error);
      clearSessionCookie(req, res);
      return res.status(500).json({
        success: false,
        message: "Unable to complete logout."
      });
    }
  });

  // Non-sensitive runtime capability flags for the UI (booleans only, never exposes secrets)
  app.get("/public-config", (_req, res) => {
    return res.json({
      success: true,
      photoUploadsEnabled: isPhotoUploadEnabled().enabled,
      passwordResetEnabled: getEmailConfig().configured,
      publicBeta: true
    });
  });

  // Password recovery: request reset link (always returns identical generic response)
  app.post("/auth/forgot-password", passwordResetLimiter, async (req, res) => {
    const genericSentResponse = {
      success: true,
      emailDeliveryAvailable: true,
      message: "If an account exists for that email address, a password reset link has been sent."
    };
    const genericUnavailableResponse = {
      success: true,
      emailDeliveryAvailable: false,
      message:
        "Email-based password recovery is temporarily unavailable during the beta. Please contact the beta administrator if you need help accessing your account."
    };

    try {
      const email = normalizeEmail(req.body?.email);
      if (!email || !isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid email address."
        });
      }

      const emailConfig = getEmailConfig();
      if (!emailConfig.configured) {
        console.warn("Password reset email skipped:", {
          provider: "resend",
          reason: emailConfig.reason
        });
        return res.status(200).json(genericUnavailableResponse);
      }

      const store = getStore();
      const user = await store.findUserByEmail(email);
      if (!user) {
        return res.status(200).json(genericSentResponse);
      }

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await store.createPasswordResetToken(user.id, tokenHash, expiresAt);

      const delivery = await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token: rawToken
      });

      if (!delivery.sent) {
        // Do not leave an undelivered reset token active in the database
        await store.invalidatePasswordResetToken(tokenHash);
      }

      return res.status(200).json(genericSentResponse);
    } catch (error) {
      logServerError("Forgot password error:", error);
      return res.status(200).json(genericSentResponse);
    }
  });

  // Password recovery: reset password using single-use hashed token and revoke all sessions
  app.post("/auth/reset-password", passwordResetLimiter, async (req, res) => {
    try {
      const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";
      const newPassword = typeof req.body?.password === "string" ? req.body.password : "";

      if (!rawToken || rawToken.length < 32 || rawToken.length > 256) {
        return res.status(400).json({
          success: false,
          message: "This password reset link is invalid or has expired."
        });
      }

      if (newPassword.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters."
        });
      }

      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const passwordHash = await bcrypt.hash(newPassword, 10);

      await getStore().consumePasswordResetTokenAndResetPassword(tokenHash, passwordHash);
      clearSessionCookie(req, res);

      return res.status(200).json({
        success: true,
        message: "Your password has been reset successfully. Please sign in with your new password."
      });
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.status).json({
          success: false,
          message: error.message
        });
      }
      logServerError("Reset password error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to reset password."
      });
    }
  });

  // Available services (array of strings by default for backwards compatibility)
  app.get("/services", async (req, res) => {
    try {
      const categories = await getStore().listServices();
      if (req.query?.details === "true") {
        return res.json(categories);
      }
      return res.json(categories.map((cat) => cat.name));
    } catch (error) {
      logServerError("Services error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to load services."
      });
    }
  });

  // API routes
  app.use(requestRoutes);
  app.use("/", mechanicRoutes);
  app.use("/", directoryRoutes);

  // Health check (never exposes connection strings or credentials)
  app.get("/health", async (req, res) => {
    const wantsDetails = req.query?.details === "true";

    if (dbStartupError) {
      if (wantsDetails) {
        if (!isProduction) {
          const diagnostic = getSafeDevDbDiagnostic(dbStartupError);
          return res.status(503).json({
            status: "error",
            service: "RoadAssist",
            database: "unavailable",
            errorCode: diagnostic.errorCode,
            message: diagnostic.message
          });
        }
        return res.status(503).json({
          status: "error",
          service: "RoadAssist",
          database: "unavailable"
        });
      }
      if (!isProduction) {
        return res
          .status(200)
          .send("RoadAssist Backend Running (Database Unavailable)");
      }
      return res.status(503).json({
        status: "error",
        service: "RoadAssist",
        database: "unavailable"
      });
    }

    try {
      const dbStatus = await getStore().healthCheck();
      if (wantsDetails) {
        return res.json({
          status: "ok",
          service: "RoadAssist",
          ...dbStatus
        });
      }
      return res.status(200).send("RoadAssist Backend Running");
    } catch (error) {
      logServerError("Health check error:", error);
      if (!wantsDetails && !isProduction) {
        return res
          .status(200)
          .send("RoadAssist Backend Running (Database Unavailable)");
      }
      if (wantsDetails && !isProduction) {
        const diagnostic = getSafeDevDbDiagnostic(error);
        return res.status(503).json({
          status: "error",
          service: "RoadAssist",
          database: "unavailable",
          errorCode: diagnostic.errorCode,
          message: diagnostic.message
        });
      }
      return res.status(503).json({
        status: "error",
        service: "RoadAssist",
        database: "unavailable"
      });
    }
  });

  // Serve built frontend static assets
  const frontendDist = path.join(__dirname, "../frontend/dist");
  app.use(express.static(frontendDist));

  // SPA fallback for client-side routes
  app.use((req, res, next) => {
    if (req.method === "GET" && req.accepts("html")) {
      return res.sendFile(path.join(frontendDist, "index.html"));
    }
    return next();
  });

  // Safe JSON error handler
  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON request body."
      });
    }
    logServerError("Unhandled server error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error."
    });
  });

  return app;
};

const initializeApplication = async ({ allowDegradedDev = false } = {}) => {
  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) {
    const missing = [];
    const jwtSecret =
      typeof process.env.JWT_SECRET === "string"
        ? process.env.JWT_SECRET.trim()
        : "";
    const databaseUrl =
      typeof process.env.DATABASE_URL === "string"
        ? process.env.DATABASE_URL.trim()
        : "";

    if (!jwtSecret) {
      missing.push("JWT_SECRET (minimum 32 bytes)");
    } else if (Buffer.byteLength(jwtSecret, "utf8") < 32) {
      missing.push("JWT_SECRET (must be at least 32 bytes long)");
    }
    if (!databaseUrl) {
      missing.push("DATABASE_URL (PostgreSQL connection string)");
    } else if (!isValidPostgresUrl(databaseUrl)) {
      missing.push("DATABASE_URL (must be a valid postgres:// or postgresql:// URL)");
    }
    if (missing.length > 0) {
      throw createSafeStartupError(
        `Missing or invalid required production environment variable(s): ${missing.join(", ")}. ` +
          "Configure these secrets on the deployment service and redeploy. " +
          "Refusing to fall back to ephemeral secrets or in-memory storage."
      );
    }

    parseAndValidateCorsOrigins(process.env.CORS_ORIGINS, true);
  }

  configureJwtSecret(isProduction);

  const store = getStore();
  let dbStartupError = null;
  try {
    await store.init();
  } catch (error) {
    if (!allowDegradedDev || isProduction) {
      throw error;
    }
    dbStartupError = error;
    const diagnostic = getSafeDevDbDiagnostic(error);
    console.error(
      "[DEV ONLY] PostgreSQL connection failed during startup. Keeping preview server alive in degraded mode (API returns 503; NOT falling back to in-memory storage):",
      diagnostic
    );
  }

  if (dbStartupError) {
    store.dbStartupError = dbStartupError;
    return store;
  }

  store.dbStartupError = null;
  const storageInfo = isLocalStorageAllowedInEnv();
  if (storageInfo.persistentNotice) {
    console.warn(`[STORAGE] ${storageInfo.persistentNotice}`);
  }

  const envAdmin = getEnvAdminConfig();
  if (envAdmin.configured) {
    if (envAdmin.password.length < 8) {
      console.warn(
        "ADMIN_PASSWORD is shorter than 8 characters; skipping environment admin initialization."
      );
    } else if (!isValidEmail(envAdmin.email)) {
      console.warn(
        "ADMIN_EMAIL is invalid; skipping environment admin initialization."
      );
    } else {
      const passwordHash = await bcrypt.hash(envAdmin.password, 10);
      await store.ensureEnvAdmin({
        name: envAdmin.name,
        email: envAdmin.email,
        phone: envAdmin.phone,
        passwordHash
      });
      console.log("Admin account verified from environment.");
    }
  } else if (isProduction) {
    console.warn(
      "No ADMIN_EMAIL / ADMIN_PASSWORD configured. Admin initialization is skipped in production."
    );
  } else {
    console.warn(
      "[DEV ONLY] No admin account configured yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env " +
        "or use the one-time first-run admin setup form on /login."
    );
  }

  return store;
};

const startServer = async () => {
  const isProduction = process.env.NODE_ENV === "production";
  const store = await initializeApplication({ allowDegradedDev: !isProduction });
  const app = createApp({ dbStartupError: store.dbStartupError || null });
  const PORT = Number(process.env.PORT) || 3000;

  const server = app.listen(PORT, "0.0.0.0", () => {
    const storageLabel = store.dbStartupError
      ? `${store.mode} — UNAVAILABLE (degraded dev mode)`
      : store.mode;
    console.log(
      `RoadAssist running on http://0.0.0.0:${PORT} (storage: ${storageLabel})`
    );
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    const forceTimer = setTimeout(() => {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      process.exit(1);
    }, 10_000);
    if (typeof forceTimer.unref === "function") {
      forceTimer.unref();
    }

    server.close(async () => {
      try {
        await store.close();
        clearTimeout(forceTimer);
        process.exit(0);
      } catch (error) {
        logServerError("Shutdown cleanup error:", error);
        clearTimeout(forceTimer);
        process.exit(1);
      }
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  return server;
};

if (require.main === module) {
  startServer().catch((error) => {
    logServerError("Failed to start RoadAssist server:", error);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  initializeApplication,
  startServer,
  configureJwtSecret,
  parseAndValidateCorsOrigins,
  isValidPostgresUrl,
  getSafeDevDbDiagnostic
};
