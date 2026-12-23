import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import { IconShield } from "../components/Icons";
import { apiRequest } from "../services/api";
import "../styles/login.css";

function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    if (!token) {
      setError("This password reset link is missing a valid token. Please request a new link.");
      return;
    }

    if (!password || !confirmPassword) {
      setError("Please enter and confirm your new password.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const data = await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          token,
          password
        })
      });

      setPassword("");
      setConfirmPassword("");
      setSuccessMessage(
        data.message ||
          "Your password has been reset successfully. Please sign in with your new password."
      );
    } catch (err) {
      setError(
        err.message ||
          "This password reset link is invalid or has expired. Please request a new one."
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
          <h1>Choose a new password</h1>
          <p className="ra-auth-subtitle">
            {token
              ? "Enter a strong new password (at least 8 characters). All existing sessions will be signed out."
              : "No reset token was found in this link."}
          </p>

          <Alert variant="error">
            {!token && !error
              ? "This password reset link is missing a valid token. Please request a new reset email."
              : error}
          </Alert>
          <Alert variant="success">{successMessage}</Alert>

          {successMessage ? (
            <Link
              to="/login"
              state={{ infoMessage: successMessage }}
              className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
            >
              Sign in with new password
            </Link>
          ) : token ? (
            <form className="ra-auth-form" onSubmit={handleSubmit} noValidate>
              <div className="ra-field">
                <label className="ra-label" htmlFor="reset-password">
                  New password
                </label>
                <input
                  id="reset-password"
                  className="ra-input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                />
              </div>

              <div className="ra-field">
                <label className="ra-label" htmlFor="reset-password-confirm">
                  Confirm new password
                </label>
                <input
                  id="reset-password-confirm"
                  className="ra-input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={loading}
                />
              </div>

              <button
                type="submit"
                className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
                disabled={loading}
              >
                {loading ? "Updating password..." : "Reset password"}
              </button>
            </form>
          ) : (
            <Link
              to="/forgot-password"
              className="ra-btn ra-btn-primary ra-btn-lg ra-btn-full"
            >
              Request a new reset link
            </Link>
          )}

          <div className="ra-auth-footer">
            <p>
              {token && !successMessage ? (
                <>
                  Link expired? <Link to="/forgot-password">Request a new one</Link>
                  {" · "}
                </>
              ) : null}
              <Link to="/login">Back to Sign in</Link>
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default ResetPasswordPage;
