import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import Alert from "../components/Alert";
import { IconBrandMark } from "../components/Icons";
import "../styles/register.css";

function RegisterPage() {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPhone || !password) {
      setError("Please fill in all fields.");
      return;
    }

    if (!/^\d{10}$/.test(trimmedPhone)) {
      setError("Enter a valid 10-digit phone number.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    try {
      setLoading(true);

      const data = await apiRequest("/register", {
        method: "POST",
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          password
        })
      });

      navigate("/login", {
        replace: true,
        state: {
          infoMessage:
            data.message || "Registration successful! You can now log in."
        }
      });
    } catch (err) {
      setError(err.message || "Unable to complete registration.");
    } finally {
      setLoading(false);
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
          <h2>Create your customer account in under a minute.</h2>
          <p>
            Submit roadside assistance requests, save your request history, or
            apply later to join as a verified local mechanic.
          </p>
        </div>
      </aside>

      <main className="ra-auth-panel">
        <div className="ra-auth-card">
          <Link to="/" className="ra-auth-mobile-brand">
            <IconBrandMark size={24} />
            <span>RoadAssist</span>
          </Link>

          <h1>Create account</h1>
          <p className="ra-auth-subtitle">
            Join RoadAssist to request roadside help or apply as a mechanic partner.
          </p>

          <Alert variant="error">{error}</Alert>

          <form className="ra-auth-form" onSubmit={handleRegister}>
            <div className="ra-field">
              <label className="ra-label" htmlFor="reg-name">
                Full name
              </label>
              <input
                id="reg-name"
                className="ra-input"
                type="text"
                placeholder="Your full name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="ra-field">
              <label className="ra-label" htmlFor="reg-email">
                Email address
              </label>
              <input
                id="reg-email"
                className="ra-input"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="ra-field">
              <label className="ra-label" htmlFor="reg-phone">
                Phone number (10 digits)
              </label>
              <input
                id="reg-phone"
                className="ra-input"
                type="tel"
                placeholder="10-digit mobile number"
                autoComplete="tel"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>

            <div className="ra-field">
              <label className="ra-label" htmlFor="reg-password">
                Password
              </label>
              <input
                id="reg-password"
                className="ra-input"
                type="password"
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
              disabled={loading}
            >
              {loading ? "Creating account..." : "Create account"}
            </button>
          </form>

          <div className="ra-auth-footer">
            <p>
              Already have an account? <Link to="/login">Sign in</Link>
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

export default RegisterPage;
