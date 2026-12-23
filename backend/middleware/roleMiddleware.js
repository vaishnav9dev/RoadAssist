const requireAuth = (req, res) => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: "Authentication required"
    });
    return false;
  }
  return true;
};

const deny = (res, message = "Access denied. Insufficient permissions.") =>
  res.status(403).json({
    success: false,
    message
  });

const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!requireAuth(req, res)) return;
    if (!allowedRoles.includes(req.user.role)) {
      return deny(res);
    }
    return next();
  };
};

const authorizeCustomer = (req, res, next) => {
  if (!requireAuth(req, res)) return;
  const isCustomer =
    typeof req.user.isCustomer === "boolean"
      ? req.user.isCustomer
      : req.user.role !== "admin";
  if (!isCustomer) {
    return deny(res, "Customer account access required.");
  }
  return next();
};

const authorizeApprovedMechanic = (req, res, next) => {
  if (!requireAuth(req, res)) return;
  if (!req.user.isMechanic || !req.user.mechanicId) {
    return deny(res, "Approved mechanic account required.");
  }
  return next();
};

const authorizeAdmin = (req, res, next) => {
  if (!requireAuth(req, res)) return;
  if (req.user.role !== "admin") {
    return deny(res);
  }
  return next();
};

const authorizeCustomerOrAdmin = (req, res, next) => {
  if (!requireAuth(req, res)) return;
  const isAdmin = req.user.role === "admin";
  const isCustomer =
    typeof req.user.isCustomer === "boolean"
      ? req.user.isCustomer
      : !isAdmin;
  if (!isAdmin && !isCustomer) {
    return deny(res, "Only customers or administrators can perform this action.");
  }
  return next();
};

const authorizeAnyRequestViewer = (req, res, next) => {
  if (!requireAuth(req, res)) return;
  const allowed =
    req.user.role === "admin" ||
    Boolean(req.user.isCustomer) ||
    Boolean(req.user.isMechanic);
  if (!allowed) {
    return deny(res);
  }
  return next();
};

module.exports = authorizeRoles;
module.exports.authorizeRoles = authorizeRoles;
module.exports.authorizeCustomer = authorizeCustomer;
module.exports.authorizeApprovedMechanic = authorizeApprovedMechanic;
module.exports.authorizeAdmin = authorizeAdmin;
module.exports.authorizeCustomerOrAdmin = authorizeCustomerOrAdmin;
module.exports.authorizeAnyRequestViewer = authorizeAnyRequestViewer;