const jwt = require("jsonwebtoken");
const { findUserById, isTokenRevoked } = require("../data/users");

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Authentication required. Please log in."
        });
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication required. Please log in."
        });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (isTokenRevoked(decoded.jti)) {
            return res.status(401).json({
                success: false,
                message: "Session has been logged out. Please log in again."
            });
        }

        const user = findUserById(decoded.id);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User account no longer exists. Please log in again."
            });
        }

        // Use the authoritative role and identity from the server user store
        // so role promotions/revocations take effect immediately.
        req.user = {
            id: user.id,
            role: user.role,
            email: user.email,
            name: user.name
        };
        req.auth = {
            jti: decoded.jti,
            exp: decoded.exp
        };

        next();
    } catch (error) {
        const message =
            error.name === "TokenExpiredError"
                ? "Your session has expired. Please log in again."
                : "Invalid authentication token. Please log in again.";

        return res.status(401).json({
            success: false,
            message
        });
    }
};

module.exports = authenticateToken;
