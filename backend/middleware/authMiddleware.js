const jwt = require("jsonwebtoken");
const { getStore } = require("../db");

const SESSION_COOKIE_NAME = "roadassist_session";

const extractTokenFromRequest = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return { token, source: "bearer" };
    }
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return { token: cookieToken.trim(), source: "cookie" };
  }

  return { token: null, source: null };
};

const isCrossSiteEmbedEnabled = () =>
  String(process.env.ALLOW_CROSS_SITE_EMBED || "").trim().toLowerCase() === "true";

const getSessionCookieOptions = (req) => {
  const isProduction = process.env.NODE_ENV === "production";
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const isHttps = req.secure || forwardedProto === "https";
  // Standalone same-origin production deployments default to SameSite=Lax for stronger CSRF protection.
  // Cross-site iframe previews (e.g. dev preview HTTPS proxy or explicit ALLOW_CROSS_SITE_EMBED=true)
  // intentionally opt into SameSite=None; Secure; Partitioned.
  const useCrossSiteCookie = isCrossSiteEmbedEnabled() || (!isProduction && isHttps);

  return {
    httpOnly: true,
    secure: isProduction || isHttps || useCrossSiteCookie,
    sameSite: useCrossSiteCookie ? "none" : "lax",
    ...(useCrossSiteCookie ? { partitioned: true } : {}),
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
};

const setSessionCookie = (req, res, token) => {
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));
};

const clearSessionCookie = (req, res) => {
  const opts = getSessionCookieOptions(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    ...(opts.partitioned ? { partitioned: true } : {}),
    path: "/"
  });
};

const verifyCsrfForCookieAuth = (allowedOrigins = []) => {
  const stateChanging = new Set(["POST", "PUT", "PATCH", "DELETE"]);

  return (req, res, next) => {
    if (!stateChanging.has(req.method)) {
      return next();
    }

    const { source } = extractTokenFromRequest(req);
    if (source !== "cookie") {
      return next();
    }

    const customHeader = req.headers["x-requested-with"];
    const originHeader = req.headers.origin;
    const hostHeader = req.headers["x-forwarded-host"] || req.headers.host || "";
    const normalizedHost = String(hostHeader).split(",")[0].trim().toLowerCase();

    let originAllowed = !originHeader;
    if (originHeader) {
      try {
        const originUrl = new URL(originHeader);
        const originHost = originUrl.host.toLowerCase();
        originAllowed =
          originHost === normalizedHost ||
          allowedOrigins.includes(originHeader.replace(/\/+$/, ""));
      } catch {
        originAllowed = false;
      }
    }

    if (!originAllowed || customHeader !== "RoadAssist") {
      return res.status(403).json({
        success: false,
        message: "CSRF verification failed. Please refresh and try again."
      });
    }

    return next();
  };
};

const authenticateToken = async (req, res, next) => {
  const { token, source } = extractTokenFromRequest(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in."
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"]
    });
    const store = getStore();

    if (await store.isTokenRevoked(decoded.jti)) {
      return res.status(401).json({
        success: false,
        message: "Session has been logged out. Please log in again."
      });
    }

    const user = await store.findUserById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User account no longer exists. Please log in again."
      });
    }

    // Invalidate sessions issued before the user's latest password reset (tokenVersion bump).
    // Pre-migration JWTs without `tv` are treated as version 0 for seamless rollout.
    const tokenVersion = typeof decoded.tv === "number" ? decoded.tv : 0;
    const currentTokenVersion = typeof user.tokenVersion === "number" ? user.tokenVersion : 0;
    if (tokenVersion !== currentTokenVersion) {
      return res.status(401).json({
        success: false,
        message: "Your session has been invalidated. Please log in again."
      });
    }

    // Always derive live role and capabilities from DB so promotions/revocations take effect immediately.
    const isAdmin = user.role === "admin";
    const isCustomer = !isAdmin;
    const approvedMechanic = isAdmin
      ? null
      : await store.findApprovedMechanicByUserId(user.id);
    const isMechanic = Boolean(approvedMechanic);

    req.user = {
      id: user.id,
      role: user.role,
      email: user.email,
      name: user.name,
      isCustomer,
      isMechanic,
      isAdmin,
      mechanicId: approvedMechanic ? approvedMechanic.id : null,
      capabilities: {
        customer: isCustomer,
        mechanic: isMechanic,
        admin: isAdmin
      }
    };
    req.auth = {
      jti: decoded.jti,
      exp: decoded.exp,
      source
    };

    return next();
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
module.exports.SESSION_COOKIE_NAME = SESSION_COOKIE_NAME;
module.exports.getSessionCookieOptions = getSessionCookieOptions;
module.exports.isCrossSiteEmbedEnabled = isCrossSiteEmbedEnabled;
module.exports.setSessionCookie = setSessionCookie;
module.exports.clearSessionCookie = clearSessionCookie;
module.exports.verifyCsrfForCookieAuth = verifyCsrfForCookieAuth;
module.exports.extractTokenFromRequest = extractTokenFromRequest;
