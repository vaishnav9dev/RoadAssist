import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../services/api";

const hasCapability = (user, capability) => {
  if (!user) return false;
  if (capability === "admin") {
    return typeof user.isAdmin === "boolean" ? user.isAdmin : user.role === "admin";
  }
  if (capability === "mechanic") {
    return Boolean(user.isMechanic);
  }
  if (capability === "customer") {
    return typeof user.isCustomer === "boolean" ? user.isCustomer : user.role !== "admin";
  }
  return false;
};

function ProtectedRoute({ allowedRoles, requireCapability, children }) {
  const { isAuthenticated, authLoading, user, authMessage, intentionalLogout } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="ra-page">
        <div className="ra-loading" style={{ minHeight: "100vh" }}>
          <div className="ra-spinner" aria-hidden="true" />
          <p>Checking your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const message =
      authMessage || (intentionalLogout ? "" : "Please log in to access this page.");
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location.pathname,
          ...(message ? { authError: message } : {})
        }}
      />
    );
  }

  const deniedByCapability =
    Boolean(requireCapability) && !hasCapability(user, requireCapability);
  const deniedByRole =
    !requireCapability &&
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(user?.role);

  if (deniedByCapability || deniedByRole) {
    return (
      <Navigate
        to={getDashboardPathForRole(user?.role)}
        replace
        state={{
          authError: "Access denied. You do not have permission to view that page."
        }}
      />
    );
  }

  return children;
}

export default ProtectedRoute;
