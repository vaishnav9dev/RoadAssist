import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { IconShield } from "../components/Icons";
import "../styles/login.css";

function ForgotPasswordPage() {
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
          <h1>Password Recovery</h1>
          <p className="ra-auth-subtitle">
            Automated email password reset is not configured in this MVP release.
            Please contact your RoadAssist administrator if you need help
            regaining access to your account.
          </p>

          <Link to="/login" className="ra-btn ra-btn-primary ra-btn-full">
            Back to Sign in
          </Link>

          <div className="ra-auth-footer">
            <p>
              <Link to="/">Return to home</Link>
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default ForgotPasswordPage;