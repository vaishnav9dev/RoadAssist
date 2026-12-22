import { Link, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar";
import "../styles/success.css";

function SuccessPage() {
  const location = useLocation();
  const requestId = location.state?.requestId || null;

  return (
    <>
      <Navbar />
      <div className="success-page">
        <div className="success-container">
          <div className="success-icon" aria-hidden="true">
            &#10003;
          </div>

          <h1>Request Submitted Successfully</h1>

          <div className="success-message">
            {requestId
              ? `Your roadside assistance request (#${requestId}) has been received.`
              : "Your roadside assistance request has been received."}
          </div>

          <p>
            An administrator will review your request and assign an available
            approved mechanic. Track every status update from your dashboard.
          </p>

          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", marginTop: "20px" }}>
            <Link to="/customer">
              <button type="button">Track on Dashboard</button>
            </Link>
            <Link to="/">
              <button type="button">Back to Home</button>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

export default SuccessPage;