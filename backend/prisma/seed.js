require("dotenv").config();
const bcrypt = require("bcryptjs");

const DEFAULT_SERVICE_CATEGORIES = [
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
    isDemo: true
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
    isDemo: true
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
    isDemo: true
  }
];

async function runSeed({ prisma, env = process.env, logger = console } = {}) {
  const isProduction =
    String(env.NODE_ENV || "").trim().toLowerCase() === "production";

  for (const category of DEFAULT_SERVICE_CATEGORIES) {
    await prisma.serviceCategory.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        description: category.description,
        sortOrder: category.sortOrder,
        active: true
      },
      create: category
    });
  }

  if (isProduction) {
    logger.log("Skipping demo directory seed in production.");
  } else {
    const existingDirectoryCount = await prisma.directoryEntry.count();
    if (existingDirectoryCount === 0) {
      for (const entry of DEMO_DIRECTORY_ENTRIES) {
        await prisma.directoryEntry.create({ data: entry });
      }
    }
  }

  // Optional environment-driven admin initialization (never hardcoded credentials)
  const adminEmail = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPassword = env.ADMIN_PASSWORD || "";
  const adminName = (env.ADMIN_NAME || "").trim() || "Admin";
  const adminPhone = /^\d{10}$/.test((env.ADMIN_PHONE || "").trim())
    ? env.ADMIN_PHONE.trim()
    : "0000000000";

  if (adminEmail && adminPassword) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      logger.warn("Skipping admin seed: ADMIN_EMAIL is invalid.");
    } else if (adminPassword.length < 8) {
      logger.warn("Skipping admin seed: ADMIN_PASSWORD must be at least 8 characters.");
    } else {
      const existingAdmin = await prisma.user.findUnique({
        where: { email: adminEmail }
      });

      if (!existingAdmin) {
        await prisma.user.create({
          data: {
            name: adminName,
            email: adminEmail,
            phone: adminPhone,
            passwordHash: await bcrypt.hash(adminPassword, 10),
            role: "admin"
          }
        });
        logger.log(`Seeded admin account for ${adminEmail}.`);
      } else if (existingAdmin.role !== "admin") {
        logger.warn(
          `Existing account found for ${adminEmail} with role "${existingAdmin.role}"; refusing to elevate automatically during seed.`
        );
      } else {
        logger.log(`Admin account already exists for ${adminEmail}.`);
      }
    }
  } else {
    logger.log("Skipping admin seed: ADMIN_EMAIL and ADMIN_PASSWORD are not both set.");
  }

  logger.log("RoadAssist seed completed.");
}

async function main() {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  try {
    await runSeed({ prisma });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  const { logServerError } = require("../utils/logger");
  main().catch((error) => {
    logServerError("Seed failed:", error);
    process.exit(1);
  });
}

module.exports = {
  runSeed,
  DEFAULT_SERVICE_CATEGORIES,
  DEMO_DIRECTORY_ENTRIES
};
