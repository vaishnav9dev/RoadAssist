import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { IconCompass } from "../components/Icons";
import "../styles/success.css";

function NotFoundPage() {
  return (
    <div className="ra-page">
      <Navbar />
      <main className="ra-status-page">
        <div className="ra-status-card">
          <div className="ra-status-icon ra-status-icon-navy" aria-hidden="true">
            <IconCompass size={28} />
          </div>

          <span className="ra-mono" style={{ fontSize: "13px", color: "var(--ra-text-muted)" }}>
            Error 404
          </span>

          <h1>Page Not Found</h1>

          <p>
            The page you requested does not exist or may have been moved. Use
            the links below to get back on track.
          </p>

          <div className="ra-status-actions">
            <Link to="/" className="ra-btn ra-btn-primary">
              Return Home
            </Link>
            <Link to="/nearby" className="ra-btn ra-btn-secondary">
              Nearby Services
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default NotFoundPage;
