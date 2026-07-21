import "../styles/services.css";
function Services() {
  const services = [
    {
      icon: "🛞",
      title: "Puncture Repair",
      desc: "Quick tyre repair and replacement at your location."
    },
    {
      icon: "⛽",
      title: "Fuel Delivery",
      desc: "Emergency fuel delivery when you're stranded."
    },
    {
      icon: "🔋",
      title: "Battery Support",
      desc: "Jump start and battery replacement services."
    },
    {
      icon: "🚚",
      title: "Towing Service",
      desc: "Safe towing to nearby workshops and service centers."
    },
    {
      icon: "⚡",
      title: "EV Charging",
      desc: "Nearby charging support for electric vehicles."
    },
    {
      icon: "🧰",
      title: "Mechanic On Demand",
      desc: "Professional mechanics available 24/7."
    }
  ];

  return (
    <section className="services">
      <h2>Our Services</h2>

      <div className="service-container">
        {services.map((service, index) => (
          <div
            className="service-card"
            key={index}
          >
            <div className="service-icon">
              {service.icon}
            </div>

            <h3>{service.title}</h3>

            <p>{service.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export default Services;