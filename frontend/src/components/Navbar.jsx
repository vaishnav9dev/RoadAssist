import { Link } from "react-router-dom";
import "../styles/navbar.css";

function Navbar() {
  return (
    <nav>
      <h2>RoadAssist</h2>

      <div>
        <Link to="/">Home</Link>

        <Link to="/nearby">
          Nearby Services
        </Link>

        <Link to="/customer">
          Customer Dashboard
        </Link>

        <Link
  className="mechanic-btn"
  to="/become-mechanic"
>
  Become Mechanic
</Link>

        <Link to="/login">
          Login
        </Link>

        <Link to="/register">
          Register
        </Link>
      </div>
    </nav>
  );
}

export default Navbar;