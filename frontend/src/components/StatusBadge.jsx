const STATUS_CLASS_MAP = {
  Pending: "ra-status-pending",
  Assigned: "ra-status-assigned",
  Accepted: "ra-status-accepted",
  Repairing: "ra-status-repairing",
  Completed: "ra-status-completed",
  Approved: "ra-status-approved",
  Available: "ra-status-available",
  Active: "ra-status-approved",
  Rejected: "ra-status-rejected",
  Cancelled: "ra-status-cancelled",
  Hidden: "ra-status-neutral",
  "On Active Job": "ra-status-busy",
  Unavailable: "ra-status-busy",
  Demo: "ra-status-pending",
  "Demo Listing": "ra-status-pending",
  Emergency: "ra-status-rejected",
  Urgent: "ra-status-repairing",
  Normal: "ra-status-neutral"
};

function StatusBadge({ label, variant }) {
  const text = label || "Pending";
  const toneClass = variant ? `ra-status-${variant}` : STATUS_CLASS_MAP[text] || "ra-status-neutral";
  return <span className={`ra-status ${toneClass}`}>{text}</span>;
}

export default StatusBadge;
