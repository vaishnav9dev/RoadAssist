const jwt = require("jsonwebtoken");

const SECRET_KEY = "roadassist_secret_key";

const authenticateToken = (req, res, next) => {

    const authHeader = req.headers.authorization;

    if (!authHeader) {

        return res.status(401).json({
            success: false,
            message: "Access Denied. No Token Provided."
        });

    }

    const token = authHeader.split(" ")[1];

    if (!token) {

        return res.status(401).json({
            success: false,
            message: "Invalid Token"
        });

    }

    try {

        const decoded = jwt.verify(
            token,
            SECRET_KEY
        );

        req.user = decoded;

        next();

    }

    catch (err) {

        return res.status(401).json({

            success: false,

            message: "Token Expired or Invalid"

        });

    }

};

module.exports = authenticateToken;