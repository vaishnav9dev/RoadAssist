import { Link } from "react-router-dom";
import "../styles/success.css";

function SuccessPage() {
  return (
    <div className="success-page">

      <div className="success-container">

        <div className="success-icon">
          ✅
        </div>

        <h1>
          Request Submitted Successfully
        </h1>

        <div className="success-message">
          Your roadside assistance request
          has been received.
        </div>

        <p>
          Our team is reviewing your request.
          You can track its progress from
          your dashboard.
        </p>

        <Link to="/">
          <button>
            Back To Home
          </button>
        </Link>

      </div>

    </div>
  );
}

export default SuccessPage;