require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const crypto = require("crypto");

const requestRoutes = require("./routes/requestRoutes");
const mechanicRoutes = require("./routes/mechanicRoutes");

const app = express();

app.disable("etag");

app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    next();
});

if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
    console.warn("JWT_SECRET not set — using ephemeral session secret.");
}

app.use(cors());
app.use(express.json());

const users = [];

let nextUserId = 1;

// Temporary development admin account
users.push({
    id: nextUserId++,
    name: "Admin",
    email: "admin@roadassist.com",
    password: bcrypt.hashSync("admin123", 10),
    phone: "9999999999",
    role: "admin"
});

// Customer registration
app.post("/register", async (req, res) => {
    try {
        const { name, email, phone, password } = req.body;

        if (!name || !email || !phone || !password) {
            return res.status(400).json({
                success: false,
                message: "All fields are required."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const existingUser = users.find(
            user => user.email === normalizedEmail
        );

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

        const user = {
            id: nextUserId++,
            name,
            email: normalizedEmail,
            phone,
            password: hashedPassword,
            role: "customer"
        };

        users.push(user);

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
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = users.find(
            u => u.email === normalizedEmail
        );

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

        const token = jwt.sign(
            {
                id: user.id,
                role: user.role,
                email: user.email
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.json({
            success: true,
            token,
            role: user.role,
            name: user.name
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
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
