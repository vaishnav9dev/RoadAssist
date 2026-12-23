import { useEffect, useState } from "react";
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
  const [configLoading, setConfigLoading] = useState(true);
  const [resetAvailable, setResetAvailable] = useState(false);
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [submittedVariant, setSubmittedVariant] = useState("success");

  useEffect(() => {
    let active = true;
    const loadConfig = async () => {
      try {
        const config = await apiRequest("/public-config");
        if (active) {
          setResetAvailable(Boolean(config?.passwordResetEnabled));
        }
      } catch {
        if (active) {
          setResetAvailable(false);
        }
      } finally {
        if (active) {
          setConfigLoading(false);
        }
      }
    };
    loadConfig();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmittedMessage("");

    if (!resetAvailable) {
      return;
    }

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
      const available = data.emailDeliveryAvailable !== false;
      setSubmittedVariant(available ? "success" : "warning");
      setSubmittedMessage(
        data.message ||
          (available
            ? "If an account exists for that email address, a password reset link has been sent."
            : "Email-based password recovery is temporarily unavailable during the beta. Please contact the beta administrator if you need help accessing your account.")
      );
      if (!available) {
        setResetAvailable(false);
      }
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
            {!configLoading && !resetAvailable
              ? "Email-based password recovery is temporarily unavailable during the RoadAssist public beta."
              : "Enter the email address linked to your RoadAssist account and we will send a single-use reset link valid for 30 minutes."}
          </p>

          {!configLoading && !resetAvailable && !submittedMessage && (
            <Alert variant="warning">
              Password reset emails are not currently enabled during the beta.
              If you cannot access your account, please contact the beta
              administrator for assistance.
            </Alert>
          )}

          <Alert variant="error">{error}</Alert>
          <Alert variant={submittedVariant}>{submittedMessage}</Alert>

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
                  disabled={loading || configLoading || !resetAvailable}
                />
              </div>

              <button
                type="submit"
                className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
                disabled={loading || configLoading || !resetAvailable}
              >
                {configLoading
                  ? "Checking availability..."
                  : !resetAvailable
                    ? "Password reset unavailable during beta"
                    : loading
                      ? "Sending link..."
                      : "Send reset link"}
              </button>
            </form>
          ) : resetAvailable ? (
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
          ) : null}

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