require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const crypto = require("crypto");

const { getStore } = require("./db");
const authenticateToken = require("./middleware/authMiddleware");
const {
  setSessionCookie,
  clearSessionCookie,
  verifyCsrfForCookieAuth
} = require("./middleware/authMiddleware");
const { isLocalStorageAllowedInEnv } = require("./services/storageService");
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
      throw new Error(
        "JWT_SECRET environment variable is required in production."
      );
    }
    process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
    console.warn(
      "[DEV ONLY] JWT_SECRET is not set. Generated an ephemeral secret for this process; " +
        "existing sessions will be invalidated on restart. Configure JWT_SECRET in .env for persistent sessions."
    );
  } else if (isProduction && configured.length < 16) {
    throw new Error(
      "JWT_SECRET must be at least 16 characters long in production."
    );
  } else {
    process.env.JWT_SECRET = configured;
  }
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

const createApp = ({ disableRateLimit = false } = {}) => {
  const app = express();
  const isProduction = process.env.NODE_ENV === "production";

  app.set("trust proxy", 1);
  app.disable("etag");
  app.disable("x-powered-by");

  app.use(
    helmet({
      // Disabled so preview/embedding iframes and local dev assets render cleanly
      contentSecurityPolicy: false,
      frameguard: false,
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

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    : [];

  if (allowedOrigins.length > 0) {
    app.use(cors({ origin: allowedOrigins, credentials: true }));
  } else if (!isProduction) {
    app.use(cors({ origin: true, credentials: true }));
  }

  app.use(cookieParser());
  app.use(express.json({ limit: "256kb" }));
  app.use(verifyCsrfForCookieAuth(allowedOrigins));

  const noopLimiter = (_req, _res, next) => next();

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
      console.error("Setup status error:", error);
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
      console.error("Admin setup error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error."
      });
    }
  });

  // Customer registration (role is always forced to "customer" — prevents mass assignment)
  app.post("/register", authLimiter, async (req, res) => {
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
      console.error("Registration error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error."
      });
    }
  });

  // Login (sets HttpOnly session cookie + returns Bearer token for API clients)
  app.post("/login", authLimiter, async (req, res) => {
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
          jti
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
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
      console.error("Login error:", error);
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
      console.error("Profile fetch error:", error);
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
      console.error("Logout error:", error);
      clearSessionCookie(req, res);
      return res.status(500).json({
        success: false,
        message: "Unable to complete logout."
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
      console.error("Services error:", error);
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
    try {
      const dbStatus = await getStore().healthCheck();
      if (req.query?.details === "true") {
        return res.json({
          status: "ok",
          service: "RoadAssist",
          ...dbStatus
        });
      }
      return res.status(200).send("RoadAssist Backend Running");
    } catch (error) {
      console.error("Health check error:", error);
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
    console.error("Unhandled server error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error."
    });
  });

  return app;
};

const initializeApplication = async () => {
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
      missing.push("JWT_SECRET (minimum 16 characters)");
    } else if (jwtSecret.length < 16) {
      missing.push("JWT_SECRET (must be at least 16 characters long)");
    }
    if (!databaseUrl) {
      missing.push("DATABASE_URL (PostgreSQL connection string)");
    }
    if (missing.length > 0) {
      throw new Error(
        `Missing or invalid required production environment variable(s): ${missing.join(", ")}. ` +
          "Configure these secrets on the deployment service and redeploy. " +
          "Refusing to fall back to ephemeral secrets or in-memory storage."
      );
    }
  }

  configureJwtSecret(isProduction);

  const store = getStore();
  await store.init();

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
      console.log(`Admin account verified from environment for ${envAdmin.email}.`);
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
  const store = await initializeApplication();
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `RoadAssist running on http://0.0.0.0:${PORT} (storage: ${store.mode})`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await store.close();
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  return server;
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Failed to start RoadAssist server:", error.message || error);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  initializeApplication,
  startServer,
  configureJwtSecret
};
