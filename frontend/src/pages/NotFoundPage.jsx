import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import "../styles/success.css";

function NotFoundPage() {
  return (
    <>
      <Navbar />
      <div className="success-page">
        <div className="success-container">
          <h1>Page Not Found</h1>
          <p>
            The page you requested does not exist or may have moved.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", marginTop: "20px" }}>
            <Link to="/">
              <button type="button">Return Home</button>
            </Link>
            <Link to="/nearby">
              <button type="button">Nearby Services</button>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

export default NotFoundPage;
