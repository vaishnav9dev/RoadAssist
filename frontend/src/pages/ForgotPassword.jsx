import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import "../styles/login.css";

function ForgotPasswordPage() {
  return (
    <>
      <Navbar />
      <div className="login-page">
        <div className="login-card">
          <h1>RoadAssist</h1>
          <h2>Password Recovery</h2>
          <p>
            Automated email password reset is not configured in this MVP release.
            Please contact your RoadAssist administrator if you need help regaining
            access to your account.
          </p>
          <p className="register-link">
            <Link to="/login">Back to Login</Link>
          </p>
        </div>
      </div>
    </>
  );
}

export default ForgotPasswordPage;