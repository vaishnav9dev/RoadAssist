import { useEffect, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { apiRequest, getDashboardPathForRole } from "../services/api";
import { useAuth } from "../context/AuthContext";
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
        <div className="login-page">
            <div className="login-card">
                <h1>RoadAssist</h1>
                <h2>{showSetupAdmin ? "First-Run Admin Setup" : "Welcome Back"}</h2>

                <p>
                    {showSetupAdmin
                        ? "Create the initial development admin account."
                        : "Login to access your account"}
                </p>

                {!showSetupAdmin ? (
                    <form onSubmit={handleLogin}>
                        <input
                            type="email"
                            placeholder="Email Address"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />

                        <input
                            type="password"
                            placeholder="Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />

                        {error && (
                            <p style={{ color: "red" }}>
                                {error}
                            </p>
                        )}

                        {info && (
                            <p style={{ color: "green" }}>
                                {info}
                            </p>
                        )}

                        <p className="forgot-password">
                            <Link to="/forgot-password">
                                Forgot Password?
                            </Link>
                        </p>

                        <button type="submit" disabled={loading}>
                            {loading ? "Logging in..." : "Login"}
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handleSetupAdmin}>
                        <input
                            type="text"
                            placeholder="Admin Name"
                            value={adminName}
                            onChange={(e) => setAdminName(e.target.value)}
                        />

                        <input
                            type="email"
                            placeholder="Admin Email Address"
                            value={adminEmail}
                            onChange={(e) => setAdminEmail(e.target.value)}
                        />

                        <input
                            type="text"
                            placeholder="Phone Number (10 digits)"
                            value={adminPhone}
                            onChange={(e) => setAdminPhone(e.target.value)}
                        />

                        <input
                            type="password"
                            placeholder="Admin Password (min 8 characters)"
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                        />

                        {error && (
                            <p style={{ color: "red" }}>
                                {error}
                            </p>
                        )}

                        <button type="submit" disabled={setupLoading}>
                            {setupLoading ? "Creating Admin..." : "Create Admin Account"}
                        </button>
                    </form>
                )}

                {canSetupAdmin && (
                    <p className="register-link">
                        <button
                            type="button"
                            onClick={() => {
                                setError("");
                                setInfo("");
                                setShowSetupAdmin((prev) => !prev);
                            }}
                        >
                            {showSetupAdmin ? "Back to Login" : "Initialize Dev Admin Account"}
                        </button>
                    </p>
                )}

                <p className="register-link">
                    Don't have an account?
                    <Link to="/register"> Register</Link>
                </p>
            </div>
        </div>
    );
}

export default LoginPage;
