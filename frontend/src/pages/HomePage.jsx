import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Hero from "../components/Hero";
import Services from "../components/Services";
import HowItWorks from "../components/HowItWorks";
import Footer from "../components/Footer";
import { IconArrowRight, IconWrench } from "../components/Icons";
import "../styles/home.css";

function HomePage() {
  const [workshopImgError, setWorkshopImgError] = useState(false);

  return (
    <div className="ra-page">
      <Navbar />
      <main>
        <Hero />
        <Services />

        <section className="ra-section ra-partner-section">
          <div className="ra-section-inner ra-partner-grid">
            <div className="ra-partner-media">
              {!workshopImgError ? (
                <img
                  src="/images/workshop-support.jpg"
                  alt="Technician running a diagnostic check on an electric vehicle inside a clean modern workshop"
                  referrerPolicy="no-referrer"
                  onError={() => setWorkshopImgError(true)}
                />
              ) : (
                <div className="ra-media-fallback">
                  <IconWrench size={36} />
                  <span>Verified Partner Network</span>
                </div>
              )}
            </div>

            <div className="ra-partner-copy">
              <p className="ra-section-kicker">Partner With RoadAssist</p>
              <h2>Built for independent mechanics and local workshops.</h2>
              <p>
                Every mechanic account is reviewed and approved by an
                administrator before receiving jobs. Once verified, manage your
                availability, review customer vehicle details and maps, and
                update repair progress from one clean dashboard.
              </p>

              <ul className="ra-partner-list">
                <li>Clear job cards with customer contact and OpenStreetMap links</li>
                <li>Accept or decline newly assigned requests with optional reasons</li>
                <li>Live availability updates preventing conflicting double-assignments</li>
              </ul>

              <div className="ra-partner-actions">
                <Link to="/become-mechanic" className="ra-btn ra-btn-primary">
                  Become a Mechanic
                  <IconArrowRight size={16} />
                </Link>
                <Link to="/nearby" className="ra-btn ra-btn-secondary">
                  View Service Directory
                </Link>
              </div>
            </div>
          </div>
        </section>

        <HowItWorks />

        <section className="ra-section ra-cta-section">
          <div className="ra-section-inner">
            <div className="ra-cta-band">
              <div>
                <h2>Need roadside assistance right now?</h2>
                <p>
                  Create an account or sign in to submit a request and track
                  your assigned mechanic from one place.
                </p>
              </div>
              <div className="ra-cta-band-actions">
                <Link to="/request" className="ra-btn ra-btn-success ra-btn-lg">
                  Request Assistance
                </Link>
                <Link to="/register" className="ra-btn ra-btn-secondary ra-btn-lg ra-cta-ghost-btn">
                  Create Account
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

export default HomePage;