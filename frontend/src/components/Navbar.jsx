import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../services/api";
import { IconBrandMark, IconClose, IconMenu } from "./Icons";
import "../styles/navbar.css";

function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user, logout } = useAuth();
  const [openForPath, setOpenForPath] = useState(null);
  const menuOpen = openForPath === location.pathname;

  const closeMenu = () => setOpenForPath(null);

  const handleLogout = async () => {
    closeMenu();
    await logout();
    navigate("/login", { replace: true });
  };

  const dashboardPath = getDashboardPathForRole(user?.role);

  const linkClass = (path) =>
    `ra-nav-link ${location.pathname === path ? "ra-nav-link-active" : ""}`;

  const renderLinks = () => (
    <>
      <Link to="/" className={linkClass("/")}>
        Home
      </Link>

      {!isAuthenticated && (
        <>
          <Link to="/nearby" className={linkClass("/nearby")}>
            Nearby Services
          </Link>
          <Link to="/become-mechanic" className={linkClass("/become-mechanic")}>
            Become a Mechanic
          </Link>
          <Link to="/customer" className={linkClass("/customer")}>
            Customer Dashboard
          </Link>
        </>
      )}

      {isAuthenticated && user?.role === "customer" && (
        <>
          <Link to="/nearby" className={linkClass("/nearby")}>
            Nearby Services
          </Link>
          <Link to="/request" className={linkClass("/request")}>
            Request Assistance
          </Link>
          <Link to="/become-mechanic" className={linkClass("/become-mechanic")}>
            Become a Mechanic
          </Link>
          <Link to="/customer" className={linkClass("/customer")}>
            Customer Dashboard
          </Link>
        </>
      )}

      {isAuthenticated && user?.role === "mechanic" && (
        <>
          <Link to="/nearby" className={linkClass("/nearby")}>
            Nearby Services
          </Link>
          <Link to={dashboardPath} className={linkClass(dashboardPath)}>
            Mechanic Dashboard
          </Link>
        </>
      )}

      {isAuthenticated && user?.role === "admin" && (
        <>
          <Link to="/nearby" className={linkClass("/nearby")}>
            Nearby Services
          </Link>
          <Link to={dashboardPath} className={linkClass(dashboardPath)}>
            Admin Dashboard
          </Link>
        </>
      )}
    </>
  );

  const renderActions = () => (
    <>
      {!isAuthenticated ? (
        <>
          <Link to="/login" className="ra-nav-text-action">
            Login
          </Link>
          <Link to="/register" className="ra-btn ra-btn-primary ra-btn-sm">
            Register
          </Link>
        </>
      ) : (
        <button
          type="button"
          className="ra-btn ra-btn-secondary ra-btn-sm"
          onClick={handleLogout}
        >
          Logout
        </button>
      )}
    </>
  );

  return (
    <header className="ra-navbar">
      <div className="ra-navbar-inner">
        <Link to="/" className="ra-brand">
          <IconBrandMark size={28} className="ra-brand-mark" />
          <span>RoadAssist</span>
        </Link>

        <nav className="ra-nav-links" aria-label="Primary navigation">
          {renderLinks()}
        </nav>

        <div className="ra-nav-actions">
          {renderActions()}
        </div>

        <button
          type="button"
          className="ra-nav-toggle"
          onClick={() =>
            setOpenForPath((prev) => (prev === location.pathname ? null : location.pathname))
          }
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {menuOpen ? <IconClose size={22} /> : <IconMenu size={22} />}
        </button>
      </div>

      {menuOpen && (
        <div className="ra-nav-mobile" role="navigation" aria-label="Mobile navigation">
          <div className="ra-nav-mobile-links" onClick={closeMenu}>
            {renderLinks()}
          </div>
          <div className="ra-nav-mobile-actions" onClick={closeMenu}>
            {renderActions()}
          </div>
        </div>
      )}
    </header>
  );
}

export default Navbar;