import { Link } from "react-router-dom";
import { IconBrandMark } from "./Icons";

function Footer() {
  return (
    <footer className="ra-footer">
      <div className="ra-footer-inner">
        <div className="ra-footer-grid">
          <div>
            <Link to="/" className="ra-footer-brand">
              <IconBrandMark size={24} />
              <span>RoadAssist</span>
            </Link>
            <p className="ra-footer-desc">
              Connecting stranded car and bike owners with administrator-approved
              local mechanics for puncture repair, fuel delivery, battery support,
              EV charging, and towing.
            </p>
          </div>

          <div className="ra-footer-col">
            <h4>Services</h4>
            <ul>
              <li><Link to="/request">Request Assistance</Link></li>
              <li><Link to="/nearby">Nearby Service Directory</Link></li>
              <li><Link to="/become-mechanic">Become a Mechanic</Link></li>
            </ul>
          </div>

          <div className="ra-footer-col">
            <h4>Account</h4>
            <ul>
              <li><Link to="/customer">Customer Dashboard</Link></li>
              <li><Link to="/login">Sign In</Link></li>
              <li><Link to="/register">Create Account</Link></li>
            </ul>
          </div>
        </div>

        <div className="ra-footer-bottom">
          <span>© 2026 RoadAssist. All rights reserved.</span>
          <span>Public Beta — early release for feedback and testing. Some features and local listings may be limited.</span>
        </div>
      </div>
    </footer>
  );
}

export default Footer;