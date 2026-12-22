const SERVICE_CATEGORIES = [
  {
    name: "Puncture Repair",
    slug: "puncture-repair",
    description: "Quick tyre repair and roadside puncture assistance for bikes and cars.",
    sortOrder: 1
  },
  {
    name: "Fuel Delivery",
    slug: "fuel-delivery",
    description: "Emergency fuel delivery when your vehicle runs dry.",
    sortOrder: 2
  },
  {
    name: "Battery Support",
    slug: "battery-support",
    description: "Jump-start and battery troubleshooting support.",
    sortOrder: 3
  },
  {
    name: "EV Charging",
    slug: "ev-charging",
    description: "Electric vehicle charging guidance and portable support.",
    sortOrder: 4
  },
  {
    name: "Towing Service",
    slug: "towing-service",
    description: "Safe vehicle towing to an authorized workshop or service center.",
    sortOrder: 5
  }
];

const DEMO_DIRECTORY_ENTRIES = [
  {
    name: "Sample Workshop — City Auto Hub (Demo)",
    category: "Mechanic Workshop",
    address: "Demo entry — replace with verified local workshops in Admin Dashboard",
    phone: "",
    latitude: null,
    longitude: null,
    hours: "Sample hours: 8:00 AM – 9:00 PM",
    description: "Demonstration directory listing showing how verified partner workshops appear.",
    isDemo: true,
    active: true
  },
  {
    name: "Sample Fuel Point — Highway Station (Demo)",
    category: "Fuel Station",
    address: "Demo entry — replace with verified local fuel stations in Admin Dashboard",
    phone: "",
    latitude: null,
    longitude: null,
    hours: "Sample hours: 24/7",
    description: "Demonstration listing for fuel delivery and nearby station guidance.",
    isDemo: true,
    active: true
  },
  {
    name: "Sample EV Point — Charge Plaza (Demo)",
    category: "EV Charging",
    address: "Demo entry — replace with verified local EV charging hubs in Admin Dashboard",
    phone: "",
    latitude: null,
    longitude: null,
    hours: "Sample hours: 6:00 AM – 11:00 PM",
    description: "Demonstration listing for EV charging directory entries.",
    isDemo: true,
    active: true
  }
];

const ACTIVE_JOB_STATUSES = ["Assigned", "Accepted", "Repairing"];
const ACTIVE_JOB_STATUS_SET = new Set(ACTIVE_JOB_STATUSES);

const ALLOWED_VEHICLE_TYPES = new Set([
  "Bike",
  "Car",
  "Scooter",
  "EV Bike",
  "EV Car",
  "Truck",
  "Bus"
]);

const ALLOWED_PROBLEM_TYPES = new Set([
  "Puncture Repair",
  "Fuel Delivery",
  "Battery Support",
  "EV Charging",
  "Towing Service",
  "Engine Breakdown",
  "Other"
]);

const ALLOWED_PRIORITIES = new Set(["Normal", "Urgent", "Emergency"]);

const ALLOWED_SERVICE_TIMES = new Set([
  "Immediately",
  "Within 1 Hour",
  "Schedule Later"
]);

const ALLOWED_SPECIALIZATIONS = new Set([
  "Bike Repair",
  "Car Repair",
  "EV Service",
  "Fuel Delivery",
  "Tow Service",
  "Battery Support",
  "Puncture Repair"
]);

const ALLOWED_DIRECTORY_CATEGORIES = new Set([
  "Mechanic Workshop",
  "Fuel Station",
  "EV Charging",
  "Towing Provider",
  "Battery Support"
]);

const MECHANIC_STATUS_TRANSITIONS = {
  Accepted: ["Repairing"],
  Repairing: ["Completed"]
};

module.exports = {
  SERVICE_CATEGORIES,
  DEMO_DIRECTORY_ENTRIES,
  ACTIVE_JOB_STATUSES,
  ACTIVE_JOB_STATUS_SET,
  ALLOWED_VEHICLE_TYPES,
  ALLOWED_PROBLEM_TYPES,
  ALLOWED_PRIORITIES,
  ALLOWED_SERVICE_TIMES,
  ALLOWED_SPECIALIZATIONS,
  ALLOWED_DIRECTORY_CATEGORIES,
  MECHANIC_STATUS_TRANSITIONS
};
