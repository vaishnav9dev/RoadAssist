import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../services/api";

function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, authLoading, user, authMessage, intentionalLogout } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="customer-page" style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <div className="customer-loading">
          <div className="customer-spinner" aria-hidden="true" />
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

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(user?.role)
  ) {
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
