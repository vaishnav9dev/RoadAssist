import { Link } from "react-router-dom";
import "../styles/home.css";

function Hero() {
  return (
    <section className="hero">

      <div className="hero-content">

        <h1>
          24/7 Roadside Assistance
        </h1>

        <p>
          Stuck on the road? Get instant help from
          verified mechanics near your location.
          Fast, reliable, and available anytime.
        </p>

        <div className="hero-buttons">

          <Link to="/request">
            <button className="primary-btn">
              Request Assistance
            </button>
          </Link>

          <Link to="/become-mechanic">
            <button className="secondary-btn">
              Become A Partner
            </button>
          </Link>

        </div>

      </div>

      <div className="hero-image">
        <img
          src="https://cdn-icons-png.flaticon.com/512/744/744465.png"
          alt="RoadAssist"
        />
      </div>

      <div className="hero-circle hero-circle-1"></div>
      <div className="hero-circle hero-circle-2"></div>

    </section>
  );
}

export default Hero;