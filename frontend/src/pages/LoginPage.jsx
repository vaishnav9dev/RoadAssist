import { useEffect, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { apiRequest, getDashboardPathForRole } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Alert from "../components/Alert";
import { IconBrandMark } from "../components/Icons";
import "../styles/login.css";

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, authMessage, clearAuthMessage, isAuthenticated, user } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    location.state?.authError || authMessage || ""
  );
  const [info, setInfo] = useState(location.state?.infoMessage || "");

  const [canSetupAdmin, setCanSetupAdmin] = useState(false);
  const [showSetupAdmin, setShowSetupAdmin] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPhone, setAdminPhone] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [setupLoading, setSetupLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user?.role) {
      navigate(getDashboardPathForRole(user.role), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    let cancelled = false;

    const checkSetupStatus = async () => {
      try {
        const data = await apiRequest("/auth/setup-status");
        if (!cancelled && data.canSetupAdmin) {
          setCanSetupAdmin(true);
        }
      } catch {
        // Ignore setup status failures on login screen.
      }
    };

    checkSetupStatus();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setInfo("");
    clearAuthMessage();

    if (!email.trim() || !password) {
      setError("Please enter email and password.");
      return;
    }

    try {
      setLoading(true);

      const data = await apiRequest("/login", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password
        })
      });

      const loggedInUser = login(data);
      navigate(getDashboardPathForRole(loggedInUser.role), { replace: true });
    } catch (err) {
      setError(err.message || "Unable to log in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setInfo("");

    if (!adminName.trim() || !adminEmail.trim() || !adminPhone.trim() || !adminPassword) {
      setError("Please fill in all admin setup fields.");
      return;
    }

    if (!/^\d{10}$/.test(adminPhone.trim())) {
      setError("Enter a valid 10-digit phone number.");
      return;
    }

    if (adminPassword.length < 8) {
      setError("Admin password must contain at least 8 characters.");
      return;
    }

    try {
      setSetupLoading(true);

      const data = await apiRequest("/auth/setup-admin", {
        method: "POST",
        body: JSON.stringify({
          name: adminName.trim(),
          email: adminEmail.trim(),
          phone: adminPhone.trim(),
          password: adminPassword
        })
      });

      setInfo(data.message || "Development admin account created. You can now log in.");
      setEmail(adminEmail.trim());
      setPassword("");
      setCanSetupAdmin(false);
      setShowSetupAdmin(false);
      setAdminName("");
      setAdminEmail("");
      setAdminPhone("");
      setAdminPassword("");
    } catch (err) {
      setError(err.message || "Unable to create admin account.");
    } finally {
      setSetupLoading(false);
    }
  };

  return (
    <div className="ra-auth-page">
      <aside className="ra-auth-visual">
        <img
          src="/images/auth-roadside.jpg"
          alt="Modern sedan on a quiet elevated city roadway at twilight"
          referrerPolicy="no-referrer"
        />
        <div className="ra-auth-visual-scrim" />
        <div className="ra-auth-visual-content">
          <Link to="/" className="ra-auth-visual-brand">
            <IconBrandMark size={28} />
            <span>RoadAssist</span>
          </Link>
          <h2>Dependable roadside coordination when plans stall.</h2>
          <p>
            Track service requests, contact assigned mechanics, or manage active
            dispatches from one unified platform.
          </p>
        </div>
      </aside>

      <main className="ra-auth-panel">
        <div className="ra-auth-card">
          <Link to="/" className="ra-auth-mobile-brand">
            <IconBrandMark size={24} />
            <span>RoadAssist</span>
          </Link>

          <h1>{showSetupAdmin ? "First-Run Admin Setup" : "Sign in"}</h1>
          <p className="ra-auth-subtitle">
            {showSetupAdmin
              ? "Create the initial development administrator account."
              : "Access your RoadAssist customer, mechanic, or admin dashboard."}
          </p>

          <Alert variant="error">{error}</Alert>
          <Alert variant="success">{info}</Alert>

          {!showSetupAdmin ? (
            <form className="ra-auth-form" onSubmit={handleLogin}>
              <div className="ra-field">
                <label className="ra-label" htmlFor="login-email">
                  Email address
                </label>
                <input
                  id="login-email"
                  className="ra-input"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="ra-field">
                <label className="ra-label" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  className="ra-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="ra-auth-row">
                <Link to="/forgot-password">Forgot password?</Link>
              </div>

              <button
                type="submit"
                className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
                disabled={loading}
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>
          ) : (
            <form className="ra-auth-form" onSubmit={handleSetupAdmin}>
              <div className="ra-field">
                <label className="ra-label" htmlFor="setup-name">
                  Admin name
                </label>
                <input
                  id="setup-name"
                  className="ra-input"
                  type="text"
                  placeholder="Full name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                />
              </div>

              <div className="ra-field">
                <label className="ra-label" htmlFor="setup-email">
                  Admin email address
                </label>
                <input
                  id="setup-email"
                  className="ra-input"
                  type="email"
                  placeholder="admin@yourdomain.com"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                />
              </div>

              <div className="ra-field">
                <label className="ra-label" htmlFor="setup-phone">
                  Phone number (10 digits)
                </label>
                <input
                  id="setup-phone"
                  className="ra-input"
                  type="tel"
                  maxLength={10}
                  placeholder="9000000000"
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                />
              </div>

              <div className="ra-field">
                <label className="ra-label" htmlFor="setup-password">
                  Admin password
                </label>
                <input
                  id="setup-password"
                  className="ra-input"
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
                disabled={setupLoading}
              >
                {setupLoading ? "Creating Admin..." : "Create Admin Account"}
              </button>
            </form>
          )}

          <div className="ra-auth-footer">
            {canSetupAdmin && (
              <button
                type="button"
                className="ra-btn ra-btn-secondary ra-btn-sm ra-btn-full"
                onClick={() => {
                  setError("");
                  setInfo("");
                  setShowSetupAdmin((prev) => !prev);
                }}
              >
                {showSetupAdmin ? "Back to Sign in" : "Initialize Dev Admin Account"}
              </button>
            )}

            <p>
              Don&apos;t have an account? <Link to="/register">Create account</Link>
            </p>
            <p>
              <Link to="/">Back to home</Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

export default LoginPage;
