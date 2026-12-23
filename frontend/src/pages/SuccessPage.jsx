import { Link, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { IconCheckCircle } from "../components/Icons";
import "../styles/success.css";

function SuccessPage() {
  const location = useLocation();
  const requestId = location.state?.requestId || null;

  return (
    <div className="ra-page">
      <Navbar />
      <main className="ra-status-page">
        <div className="ra-status-card">
          <div className="ra-status-icon ra-status-icon-success" aria-hidden="true">
            <IconCheckCircle size={28} />
          </div>

          <h1>Request Submitted</h1>

          <div className="ra-status-ref">
            {requestId
              ? `Roadside assistance request #${requestId} has been received.`
              : "Your roadside assistance request has been received."}
          </div>

          <p>
            An administrator will review your request and assign an available
            approved mechanic. Track every status update from your dashboard.
          </p>

          <div className="ra-status-actions">
            <Link to="/customer" className="ra-btn ra-btn-primary">
              Track on Dashboard
            </Link>
            <Link to="/" className="ra-btn ra-btn-secondary">
              Back to Home
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default SuccessPage;