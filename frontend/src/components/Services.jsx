import { Link } from "react-router-dom";
import {
  IconBattery,
  IconFuel,
  IconTire,
  IconTruck,
  IconWrench,
  IconZap
} from "./Icons";
import "../styles/services.css";

const SERVICES = [
  {
    number: "01",
    Icon: IconTire,
    title: "Puncture Repair",
    desc: "On-spot tyre repair, tube patching, and wheel replacement for bikes, scooters, and cars."
  },
  {
    number: "02",
    Icon: IconFuel,
    title: "Fuel Delivery",
    desc: "Emergency fuel drop when you run dry between stations so you can reach the next pump safely."
  },
  {
    number: "03",
    Icon: IconBattery,
    title: "Battery Support",
    desc: "Jump-start assistance and electrical checks for dead or weak vehicle batteries."
  },
  {
    number: "04",
    Icon: IconZap,
    title: "EV Charging",
    desc: "Charging hub guidance and roadside support for electric bikes, scooters, and cars."
  },
  {
    number: "05",
    Icon: IconTruck,
    title: "Towing Service",
    desc: "Safe vehicle recovery and towing to an authorized workshop or preferred service center."
  },
  {
    number: "06",
    Icon: IconWrench,
    title: "On-Site Diagnostics",
    desc: "Practical mechanical inspection for engine trouble, belt issues, and roadside breakdowns."
  }
];

function Services() {
  return (
    <section className="ra-section ra-services-section">
      <div className="ra-section-inner">
        <div className="ra-section-heading">
          <div>
            <h2>Core Roadside Services</h2>
            <p>
              Practical breakdown support organized around the five core service
              categories drivers need most, backed by verified local workshops.
            </p>
          </div>
          <Link to="/request" className="ra-link-inline">
            Start a service request
          </Link>
        </div>

        <div className="ra-services-grid">
          {SERVICES.map((service) => {
            const ServiceIcon = service.Icon;
            return (
              <article className="ra-service-card" key={service.title}>
                <div className="ra-service-card-top">
                  <div className="ra-service-icon-box">
                    <ServiceIcon size={20} />
                  </div>
                  <span className="ra-service-num ra-mono">{service.number}</span>
                </div>
                <h3>{service.title}</h3>
                <p>{service.desc}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Services;