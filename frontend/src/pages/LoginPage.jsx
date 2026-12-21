
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import "../styles/login.css";

function LoginPage() {
    const navigate = useNavigate();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleLogin = async () => {
        setError("");

        if (!email || !password) {
            setError("Please enter email and password.");
            return;
        }

        try {
            setLoading(true);

            const data = await apiRequest("/login", {
                method: "POST",
                body: JSON.stringify({
                    email,
                    password
                })
            });

            // Store authentication information
            localStorage.setItem(
                "roadassist_token",
                data.token
            );

            localStorage.setItem(
                "roadassist_role",
                data.role
            );

            localStorage.setItem(
                "roadassist_name",
                data.name
            );

            // Redirect according to role
            if (data.role === "admin") {
                navigate("/admin");
            } else if (data.role === "mechanic") {
                navigate("/mechanic");
            } else {
                navigate("/customer");
            }

        } catch (error) {
            setError(error.message);

        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page">
            <div className="login-card">

                <h1>RoadAssist</h1>
                <h2>Welcome Back</h2>

                <p>Login to access your account</p>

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

                <p className="forgot-password">
                    <Link to="/forgot-password">
                        Forgot Password?
                    </Link>
                </p>

                <button
                    onClick={handleLogin}
                    disabled={loading}
                >
                    {loading ? "Logging in..." : "Login"}
                </button>

                <p className="register-link">
                    Don't have an account?
                    <Link to="/register"> Register</Link>
                </p>

            </div>
        </div>
    );
}

export default LoginPage;
