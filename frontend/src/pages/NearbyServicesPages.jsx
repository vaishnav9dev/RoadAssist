import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { apiRequest } from "../services/api";
import { buildOpenStreetMapUrl } from "../utils/maps";
import "../styles/nearby.css";

const CATEGORIES = [
  "All",
  "Mechanic Workshop",
  "Fuel Station",
  "EV Charging",
  "Towing Provider",
  "Battery Support"
];

function NearbyServicesPage() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedEntry, setSelectedEntry] = useState(null);

  useEffect(() => {
    let active = true;

    const loadDirectory = async () => {
      try {
        setLoading(true);
        const data = await apiRequest("/directory");
        if (!Array.isArray(data)) {
          throw new Error("Unexpected directory response from server.");
        }
        if (active) {
          setEntries(data);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load service directory.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadDirectory();

    return () => {
      active = false;
    };
  }, []);

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (category !== "All" && entry.category !== category) return false;
      if (!query) return true;
      return [entry.name, entry.category, entry.address, entry.description]
        .some((value) => String(value ?? "").toLowerCase().includes(query));
    });
  }, [entries, category, search]);

  return (
    <div className="nearby-page">
      <Navbar />

      <main className="nearby-container">
        <header className="nearby-header">
          <div>
            <h1>Nearby Service Directory</h1>
            <p className="nearby-subtitle">
              Browse administrator-maintained workshops, fuel points, EV charging hubs, and towing providers. Seeded sample entries are clearly labeled as demonstration data.
            </p>
          </div>
          <Link to="/request" className="nearby-cta-link">
            Request Assistance
          </Link>
        </header>

        <div className="nearby-toolbar">
          <input
            type="text"
            className="nearby-search"
            placeholder="Search by name, category, or address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="nearby-filters" aria-label="Filter by category">
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                className={`nearby-chip ${category === item ? "nearby-chip-active" : ""}`}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="nearby-alert nearby-alert-error" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="nearby-state-card">
            <p>Loading service directory...</p>
          </div>
        ) : !error && filteredEntries.length === 0 ? (
          <div className="nearby-state-card">
            <h3>No service listings found</h3>
            <p>
              {entries.length === 0
                ? "No directory entries have been published yet. Administrators can add verified local providers from the Admin Dashboard."
                : "Try selecting another category or clearing your search."}
            </p>
          </div>
        ) : !error ? (
          <div className="nearby-grid">
            {filteredEntries.map((item) => {
              const mapUrl = buildOpenStreetMapUrl({
                latitude: item.latitude,
                longitude: item.longitude,
                address: item.address
              });

              return (
                <article className="nearby-card" key={item.id}>
                  <div className="nearby-card-top">
                    <span className="nearby-category">{item.category}</span>
                    {item.isDemo && (
                      <span className="nearby-demo-badge">Demo Listing</span>
                    )}
                  </div>

                  <h2>{item.name}</h2>
                  <p className="nearby-address">{item.address}</p>
                  {item.hours && <p className="nearby-meta">{item.hours}</p>}
                  {item.phone && <p className="nearby-meta">Phone: {item.phone}</p>}

                  <div className="nearby-card-actions">
                    <button
                      type="button"
                      className="nearby-btn nearby-btn-primary"
                      onClick={() => setSelectedEntry(item)}
                    >
                      View Details
                    </button>
                    {mapUrl && (
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nearby-btn nearby-btn-secondary"
                      >
                        Open Map
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {selectedEntry && (
          <div
            className="nearby-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nearby-modal-title"
            onClick={() => setSelectedEntry(null)}
          >
            <div className="nearby-modal" onClick={(e) => e.stopPropagation()}>
              <div className="nearby-card-top">
                <span className="nearby-category">{selectedEntry.category}</span>
                {selectedEntry.isDemo && (
                  <span className="nearby-demo-badge">Demo Listing</span>
                )}
              </div>
              <h2 id="nearby-modal-title">{selectedEntry.name}</h2>
              <p className="nearby-modal-desc">
                {selectedEntry.description || "No additional description provided."}
              </p>
              <p className="nearby-modal-row">
                <strong>Address:</strong> {selectedEntry.address}
              </p>
              {selectedEntry.hours && (
                <p className="nearby-modal-row">
                  <strong>Hours:</strong> {selectedEntry.hours}
                </p>
              )}
              {selectedEntry.phone && (
                <p className="nearby-modal-row">
                  <strong>Phone:</strong>{" "}
                  <a href={`tel:${selectedEntry.phone}`}>{selectedEntry.phone}</a>
                </p>
              )}
              {selectedEntry.isDemo && (
                <p className="nearby-demo-note">
                  This is a seeded demonstration entry — not a verified live business.
                  Administrators can replace or remove demo listings in the Admin Dashboard.
                </p>
              )}

              <div className="nearby-card-actions" style={{ marginTop: "18px" }}>
                {buildOpenStreetMapUrl({
                  latitude: selectedEntry.latitude,
                  longitude: selectedEntry.longitude,
                  address: selectedEntry.address
                }) && (
                  <a
                    href={buildOpenStreetMapUrl({
                      latitude: selectedEntry.latitude,
                      longitude: selectedEntry.longitude,
                      address: selectedEntry.address
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nearby-btn nearby-btn-secondary"
                  >
                    Open in OpenStreetMap
                  </a>
                )}
                <button
                  type="button"
                  className="nearby-btn nearby-btn-primary"
                  onClick={() => setSelectedEntry(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default NearbyServicesPage;