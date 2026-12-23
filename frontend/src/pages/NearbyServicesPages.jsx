import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Alert from "../components/Alert";
import StatusBadge from "../components/StatusBadge";
import ConfirmModal from "../components/ConfirmModal";
import {
  IconClock,
  IconExternalLink,
  IconMapPin,
  IconPhone,
  IconSearch
} from "../components/Icons";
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

  const selectedMapUrl = selectedEntry
    ? buildOpenStreetMapUrl({
        latitude: selectedEntry.latitude,
        longitude: selectedEntry.longitude,
        address: selectedEntry.address
      })
    : null;

  return (
    <div className="ra-page">
      <Navbar />

      <main className="ra-main">
        <header className="ra-page-header">
          <div>
            <h1>Nearby Service Directory</h1>
            <p className="ra-page-subtitle">
              Browse administrator-maintained workshops, fuel points, EV
              charging hubs, and towing providers. Seeded sample entries are
              clearly labeled as demonstration listings.
            </p>
          </div>
          <Link to="/request" className="ra-btn ra-btn-primary">
            Request Assistance
          </Link>
        </header>

        <div className="ra-nearby-toolbar">
          <div className="ra-search-wrap">
            <span className="ra-search-icon">
              <IconSearch size={16} />
            </span>
            <input
              type="text"
              className="ra-input ra-search-input"
              placeholder="Search by name, category, or address..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="ra-tabs" role="tablist" aria-label="Filter by category">
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={category === item}
                className={`ra-tab ${category === item ? "ra-tab-active" : ""}`}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <Alert variant="error">{error}</Alert>

        {loading ? (
          <div className="ra-loading">
            <div className="ra-spinner" aria-hidden="true" />
            <p>Loading service directory...</p>
          </div>
        ) : !error && filteredEntries.length === 0 ? (
          <div className="ra-empty">
            <div className="ra-empty-icon">
              <IconMapPin size={20} />
            </div>
            <h3>No service listings found</h3>
            <p>
              {entries.length === 0
                ? "No directory entries have been published yet. Administrators can add verified local providers from the Admin Dashboard."
                : "Try selecting another category or clearing your search."}
            </p>
          </div>
        ) : !error ? (
          <div className="ra-nearby-grid">
            {filteredEntries.map((item) => {
              const mapUrl = buildOpenStreetMapUrl({
                latitude: item.latitude,
                longitude: item.longitude,
                address: item.address
              });

              return (
                <article className="ra-nearby-card" key={item.id}>
                  <div className="ra-nearby-card-top">
                    <span className="ra-nearby-cat">{item.category}</span>
                    {item.isDemo && <StatusBadge label="Demo Listing" />}
                  </div>

                  <h2>{item.name}</h2>
                  <p className="ra-nearby-addr">{item.address}</p>

                  {(item.hours || item.phone) && (
                    <div className="ra-nearby-meta">
                      {item.hours && (
                        <span className="ra-nearby-meta-row">
                          <IconClock size={14} />
                          {item.hours}
                        </span>
                      )}
                      {item.phone && (
                        <span className="ra-nearby-meta-row">
                          <IconPhone size={14} />
                          {item.phone}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="ra-nearby-actions">
                    <button
                      type="button"
                      className="ra-btn ra-btn-primary ra-btn-sm"
                      onClick={() => setSelectedEntry(item)}
                    >
                      View Details
                    </button>
                    {mapUrl && (
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ra-btn ra-btn-secondary ra-btn-sm"
                      >
                        Open Map
                        <IconExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        <ConfirmModal
          open={Boolean(selectedEntry)}
          title={selectedEntry?.name || ""}
          titleId="nearby-modal-title"
          onClose={() => setSelectedEntry(null)}
          actions={
            <>
              {selectedMapUrl && (
                <a
                  href={selectedMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ra-btn ra-btn-secondary"
                >
                  Open in OpenStreetMap
                  <IconExternalLink size={14} />
                </a>
              )}
              <button
                type="button"
                className="ra-btn ra-btn-primary"
                onClick={() => setSelectedEntry(null)}
              >
                Close
              </button>
            </>
          }
        >
          {selectedEntry && (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div className="ra-meta-row">
                <span style={{ fontWeight: 600, color: "var(--ra-navy-900)" }}>
                  {selectedEntry.category}
                </span>
                {selectedEntry.isDemo && <StatusBadge label="Demo Listing" />}
              </div>

              <p>
                {selectedEntry.description || "No additional description provided."}
              </p>

              <div className="ra-surface-muted" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <p>
                  <strong>Address:</strong> {selectedEntry.address}
                </p>
                {selectedEntry.hours && (
                  <p>
                    <strong>Hours:</strong> {selectedEntry.hours}
                  </p>
                )}
                {selectedEntry.phone && (
                  <p>
                    <strong>Phone:</strong>{" "}
                    <a href={`tel:${selectedEntry.phone}`} className="ra-link-inline">
                      {selectedEntry.phone}
                    </a>
                  </p>
                )}
              </div>

              {selectedEntry.isDemo && (
                <Alert variant="warning">
                  This is a seeded demonstration entry — not a verified live
                  business. Administrators can replace or remove demo listings
                  in the Admin Dashboard.
                </Alert>
              )}
            </div>
          )}
        </ConfirmModal>
      </main>
      <Footer />
    </div>
  );
}

export default NearbyServicesPage;