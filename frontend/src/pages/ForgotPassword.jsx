import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import { IconShield } from "../components/Icons";
import { apiRequest } from "../services/api";
import "../styles/login.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmittedMessage("");

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Please enter your email address.");
      return;
    }

    if (!EMAIL_PATTERN.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      const data = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: trimmed })
      });
      setSubmittedMessage(
        data.message ||
          "If an account exists for that email address, a password reset link has been sent."
      );
      setEmail("");
    } catch (err) {
      setError(
        err.message || "Unable to process your request right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ra-page">
      <Navbar />
      <main className="ra-auth-single">
        <div className="ra-auth-card">
          <div
            className="ra-empty-icon"
            style={{ marginBottom: "16px" }}
            aria-hidden="true"
          >
            <IconShield size={22} />
          </div>
          <h1>Reset your password</h1>
          <p className="ra-auth-subtitle">
            Enter the email address linked to your RoadAssist account and we will
            send a single-use reset link valid for 30 minutes.
          </p>

          <Alert variant="error">{error}</Alert>
          <Alert variant="success">{submittedMessage}</Alert>

          {!submittedMessage ? (
            <form className="ra-auth-form" onSubmit={handleSubmit} noValidate>
              <div className="ra-field">
                <label className="ra-label" htmlFor="forgot-email">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  className="ra-input"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                />
              </div>

              <button
                type="submit"
                className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
                disabled={loading}
              >
                {loading ? "Sending link..." : "Send reset link"}
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="ra-btn ra-btn-secondary ra-btn-full"
              onClick={() => {
                setSubmittedMessage("");
                setError("");
              }}
            >
              Send another request
            </button>
          )}

          <div className="ra-auth-footer">
            <p>
              Remembered your password? <Link to="/login">Back to Sign in</Link>
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default ForgotPasswordPage;