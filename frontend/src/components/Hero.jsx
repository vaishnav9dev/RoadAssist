import { useState } from "react";
import { Link } from "react-router-dom";
import { IconArrowRight, IconShield } from "./Icons";
import "../styles/home.css";

function Hero() {
  const [imgError, setImgError] = useState(false);

  return (
    <section className="ra-hero">
      <div className="ra-hero-inner">
        <div className="ra-hero-copy">
          <p className="ra-hero-kicker">Roadside Vehicle Assistance</p>
          <h1>Fast roadside help from verified local mechanics.</h1>
          <p className="ra-hero-lead">
            Flat tire, dead battery, empty tank, or breakdown on the road?
            Submit your vehicle details and location so an administrator can
            dispatch an approved mechanic nearby.
          </p>

          <div className="ra-hero-actions">
            <Link to="/request" className="ra-btn ra-btn-success ra-btn-lg">
              Request Assistance
              <IconArrowRight size={16} />
            </Link>
            <Link to="/nearby" className="ra-btn ra-btn-secondary ra-btn-lg ra-hero-secondary-btn">
              Browse Nearby Services
            </Link>
          </div>

          <div className="ra-hero-notes">
            <span>Verified mechanic review</span>
            <span className="ra-hero-sep" aria-hidden="true">·</span>
            <span>Cars, bikes &amp; EVs</span>
            <span className="ra-hero-sep" aria-hidden="true">·</span>
            <span>Step-by-step job tracking</span>
          </div>
        </div>

        <div className="ra-hero-media">
          {!imgError ? (
            <img
              src="/images/hero-roadassist.jpg"
              alt="Certified roadside mechanic inspecting a sedan wheel beside a service van at dusk"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="ra-media-fallback">
              <IconShield size={40} />
              <span>Verified Roadside Dispatch</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Hero;