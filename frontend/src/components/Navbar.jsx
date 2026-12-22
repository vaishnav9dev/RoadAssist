import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../services/api";
import "../styles/navbar.css";

function Navbar() {
  const navigate = useNavigate();
  const { isAuthenticated, user, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const dashboardPath = getDashboardPathForRole(user?.role);

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">
        RoadAssist
      </Link>

      <div className="navbar-links">
        <Link to="/">Home</Link>

        {!isAuthenticated && (
          <>
            <Link to="/nearby">Nearby Services</Link>
            <Link to="/customer">Customer Dashboard</Link>
            <Link className="mechanic-btn" to="/become-mechanic">
              Become a Mechanic
            </Link>
            <Link to="/login">Login</Link>
            <Link to="/register" className="nav-primary-link">
              Register
            </Link>
          </>
        )}

        {isAuthenticated && user?.role === "customer" && (
          <>
            <Link to="/nearby">Nearby Services</Link>
            <Link to="/request">Request Assistance</Link>
            <Link className="mechanic-btn" to="/become-mechanic">
              Become a Mechanic
            </Link>
            <Link to="/customer" className="nav-primary-link">
              Customer Dashboard
            </Link>
            <button type="button" className="nav-logout-btn" onClick={handleLogout}>
              Logout
            </button>
          </>
        )}

        {isAuthenticated && user?.role === "mechanic" && (
          <>
            <Link to={dashboardPath} className="nav-primary-link">
              Mechanic Dashboard
            </Link>
            <button type="button" className="nav-logout-btn" onClick={handleLogout}>
              Logout
            </button>
          </>
        )}

        {isAuthenticated && user?.role === "admin" && (
          <>
            <Link to={dashboardPath} className="nav-primary-link">
              Admin Dashboard
            </Link>
            <button type="button" className="nav-logout-btn" onClick={handleLogout}>
              Logout
            </button>
          </>
        )}
      </div>
    </nav>
  );
}

export default Navbar;