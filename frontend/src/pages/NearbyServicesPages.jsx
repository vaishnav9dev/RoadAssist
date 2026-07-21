function NearbyServicesPage() {
  const mechanics = [
    {
      name: "Ravi Auto Works",
      service: "Mechanic",
      distance: "1.2 km"
    },
    {
      name: "Kumar Garage",
      service: "Workshop",
      distance: "2.5 km"
    },
    {
      name: "Indian Oil Station",
      service: "Petrol Station",
      distance: "0.8 km"
    },
    {
      name: "EV Fast Charge Hub",
      service: "EV Charging",
      distance: "3.1 km"
    }
  ];

  return (
    <div className="nearby-container">
      <h1>Nearby Services</h1>

      <div className="nearby-grid">
        {mechanics.map((item, index) => (
          <div
            className="nearby-card"
            key={index}
          >
            <h2>{item.name}</h2>

            <p>{item.service}</p>

            <p>{item.distance}</p>

            <button>
              View Details
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default NearbyServicesPage;