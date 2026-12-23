import "../styles/howitworks.css";

const STEPS = [
  {
    number: "01",
    title: "Submit Your Request",
    desc: "Share your vehicle type, issue category, optional photo, and address or browser coordinates."
  },
  {
    number: "02",
    title: "Mechanic Assigned",
    desc: "An administrator reviews the queue and dispatches an available, verified local mechanic."
  },
  {
    number: "03",
    title: "Track Every Status",
    desc: "Follow clear progress from Pending and Assigned through Accepted, Repairing, and Completed."
  },
  {
    number: "04",
    title: "Back on the Road",
    desc: "Review mechanic contact details directly on your dashboard and confirm completion safely."
  }
];

function HowItWorks() {
  return (
    <section className="ra-section ra-how-section">
      <div className="ra-section-inner">
        <div className="ra-section-heading">
          <div>
            <h2>How RoadAssist Works</h2>
            <p>
              A transparent, administrator-coordinated workflow so you always
              know who is assigned and what stage your request is in.
            </p>
          </div>
        </div>

        <div className="ra-steps-grid">
          {STEPS.map((step) => (
            <article className="ra-step-card" key={step.number}>
              <span className="ra-step-num ra-mono">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default HowItWorks;