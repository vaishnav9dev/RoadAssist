require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const crypto = require("crypto");

const {
    findUserByEmail,
    createUser,
    hasAdmin,
    getSafeUser,
    revokeToken
} = require("./data/users");
const authenticateToken = require("./middleware/authMiddleware");
const requestRoutes = require("./routes/requestRoutes");
const mechanicRoutes = require("./routes/mechanicRoutes");
const {
    findMechanicApplicationByUserId
} = require("./controllers/mechanicController");

const app = express();

app.disable("etag");

app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    next();
});

const isProduction = process.env.NODE_ENV === "production";
const configuredJwtSecret =
    typeof process.env.JWT_SECRET === "string"
        ? process.env.JWT_SECRET.trim()
        : "";

if (!configuredJwtSecret) {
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
} else if (isProduction && configuredJwtSecret.length < 16) {
    throw new Error(
        "JWT_SECRET must be at least 16 characters long in production."
    );
} else {
    process.env.JWT_SECRET = configuredJwtSecret;
}

const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
    : [];

if (allowedOrigins.length > 0) {
    app.use(cors({ origin: allowedOrigins }));
} else if (!isProduction) {
    app.use(cors({ origin: true }));
}

app.use(express.json());

// Safe environment-driven admin initialization (no hardcoded credentials in source code)
const envAdminEmail =
    typeof process.env.ADMIN_EMAIL === "string"
        ? process.env.ADMIN_EMAIL.trim().toLowerCase()
        : "";
const envAdminPassword =
    typeof process.env.ADMIN_PASSWORD === "string"
        ? process.env.ADMIN_PASSWORD
        : "";
const envAdminName =
    typeof process.env.ADMIN_NAME === "string" && process.env.ADMIN_NAME.trim()
        ? process.env.ADMIN_NAME.trim()
        : "Admin";
const envAdminPhone =
    typeof process.env.ADMIN_PHONE === "string" && /^\d{10}$/.test(process.env.ADMIN_PHONE.trim())
        ? process.env.ADMIN_PHONE.trim()
        : "0000000000";

const hasEnvAdminConfig = Boolean(envAdminEmail && envAdminPassword);

if (hasEnvAdminConfig) {
    if (envAdminPassword.length < 8) {
        console.warn(
            "ADMIN_PASSWORD is shorter than 8 characters; skipping environment admin initialization."
        );
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(envAdminEmail)) {
        console.warn(
            "ADMIN_EMAIL is invalid; skipping environment admin initialization."
        );
    } else {
        createUser({
            name: envAdminName,
            email: envAdminEmail,
            phone: envAdminPhone,
            password: bcrypt.hashSync(envAdminPassword, 10),
            role: "admin"
        });
        console.log(`Admin account initialized from environment for ${envAdminEmail}.`);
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

const buildAuthUserPayload = (user) => {
    const application = findMechanicApplicationByUserId(user.id);
    return {
        ...getSafeUser(user),
        mechanicId: application && application.status === "Approved" ? application.id : null,
        mechanicStatus: application ? application.status : null
    };
};

// First-run development admin setup status (never exposes credentials)
app.get("/auth/setup-status", (req, res) => {
    const adminConfigured = hasAdmin();
    const canSetupAdmin = !isProduction && !adminConfigured && !hasEnvAdminConfig;

    res.json({
        success: true,
        adminConfigured,
        canSetupAdmin
    });
});

// One-time development admin setup (disabled in production or once any admin exists)
app.post("/auth/setup-admin", async (req, res) => {
    try {
        if (isProduction) {
            return res.status(403).json({
                success: false,
                message: "First-run admin setup is disabled in production."
            });
        }

        if (hasEnvAdminConfig || hasAdmin()) {
            return res.status(409).json({
                success: false,
                message: "An admin account is already configured."
            });
        }

        const { name, email, phone, password } = req.body || {};

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof phone !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "All fields are required."
            });
        }

        const trimmedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();
        const trimmedPhone = phone.trim();

        if (!trimmedName || !normalizedEmail || !trimmedPhone || !password) {
            return res.status(400).json({
                success: false,
                message: "All fields are required."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address."
            });
        }

        if (!/^\d{10}$/.test(trimmedPhone)) {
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

        if (findUserByEmail(normalizedEmail)) {
            return res.status(409).json({
                success: false,
                message: "Email already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        // Re-check right before creating to prevent concurrent double-claim
        if (hasAdmin()) {
            return res.status(409).json({
                success: false,
                message: "An admin account is already configured."
            });
        }

        createUser({
            name: trimmedName,
            email: normalizedEmail,
            phone: trimmedPhone,
            password: hashedPassword,
            role: "admin"
        });

        return res.status(201).json({
            success: true,
            message: "Development admin account created. You can now log in."
        });
    } catch (error) {
        console.error("Admin setup error:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
});

// Customer registration
app.post("/register", async (req, res) => {
    try {
        const { name, email, phone, password } = req.body || {};

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof phone !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "All fields are required."
            });
        }

        const trimmedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();
        const trimmedPhone = phone.trim();

        if (!trimmedName || !normalizedEmail || !trimmedPhone || !password) {
            return res.status(400).json({
                success: false,
                message: "All fields are required."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address."
            });
        }

        if (!/^\d{10}$/.test(trimmedPhone)) {
            return res.status(400).json({
                success: false,
                message: "Phone number must contain 10 digits."
            });
        }

        const existingUser = findUserByEmail(normalizedEmail);

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        createUser({
            name: trimmedName,
            email: normalizedEmail,
            phone: trimmedPhone,
            password: hashedPassword,
            role: "customer"
        });

        res.status(201).json({
            success: true,
            message: "Registration successful."
        });
    } catch (error) {
        console.error("Registration error:", error);

        res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
});

// Login
app.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body || {};

        if (typeof email !== "string" || typeof password !== "string") {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        if (!email.trim() || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        const user = findUserByEmail(email);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const validPassword = await bcrypt.compare(
            password,
            user.password
        );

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

        const payload = buildAuthUserPayload(user);

        res.json({
            success: true,
            token,
            role: payload.role,
            name: payload.name,
            id: payload.id,
            email: payload.email,
            mechanicId: payload.mechanicId,
            mechanicStatus: payload.mechanicStatus
        });
    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
});

// Get current authenticated user profile & live role
app.get("/me", authenticateToken, (req, res) => {
    const user = findUserByEmail(req.user.email);
    if (!user) {
        return res.status(401).json({
            success: false,
            message: "User account no longer exists."
        });
    }

    res.json({
        success: true,
        user: buildAuthUserPayload(user)
    });
});

// Logout (revokes the current JWT token on the server)
app.post("/logout", authenticateToken, (req, res) => {
    revokeToken(req.auth?.jti, req.auth?.exp);
    res.json({
        success: true,
        message: "Logged out successfully."
    });
});

// Available services
app.get("/services", (req, res) => {
    res.json([
        "Puncture Repair",
        "Fuel Delivery",
        "Battery Support",
        "EV Charging",
        "Towing Service"
    ]);
});

// Existing API routes
app.use(requestRoutes);
app.use("/", mechanicRoutes);

// Health check
app.get("/health", (req, res) => {
    res.send("RoadAssist Backend Running");
});

// Serve built frontend static assets
const frontendDist = path.join(__dirname, "../frontend/dist");
app.use(express.static(frontendDist));

// SPA fallback for client-side routes
app.use((req, res, next) => {
    if (req.method === "GET" && req.accepts("html")) {
        return res.sendFile(path.join(frontendDist, "index.html"));
    }
    next();
});

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`RoadAssist running on http://0.0.0.0:${PORT}`);
});
