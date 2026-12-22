import "../styles/howitworks.css";

function HowItWorks() {
  return (
    <section className="how-it-works">

      <h2>How It Works</h2>

      <div className="steps">

        <div className="step">
          <div className="step-number">1</div>

          <h3>Request Assistance</h3>

          <p>
            Submit your vehicle issue and
            current location.
          </p>
        </div>

        <div className="step">
          <div className="step-number">2</div>

          <h3>Mechanic Assigned</h3>

          <p>
            The nearest available mechanic
            is assigned to your request.
          </p>
        </div>

        <div className="step">
          <div className="step-number">3</div>

          <h3>Track Progress</h3>

          <p>
            Follow status updates as your mechanic accepts and completes the repair.
          </p>
        </div>

        <div className="step">
          <div className="step-number">4</div>

          <h3>Back On Road</h3>

          <p>
            Get assistance and continue
            your journey safely.
          </p>
        </div>

      </div>

    </section>
  );
}

export default HowItWorks;