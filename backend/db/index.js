let storeInstance = null;

const createStore = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const databaseUrl = (process.env.DATABASE_URL || "").trim();

  if (databaseUrl) {
    const { createPrismaStore } = require("./prismaStore");
    return createPrismaStore();
  }

  if (isProduction) {
    const { createSafeStartupError } = require("../utils/logger");
    throw createSafeStartupError(
      "DATABASE_URL environment variable is required in production. Refusing to fall back to in-memory storage."
    );
  }

  console.warn(
    "[DEV ONLY] DATABASE_URL is not set. Using ephemeral development-only in-memory store. " +
      "Configure DATABASE_URL in .env to persist data in PostgreSQL."
  );
  const { createDevMemoryStore } = require("./devMemoryStore");
  return createDevMemoryStore();
};

const getStore = () => {
  if (!storeInstance) {
    storeInstance = createStore();
  }
  return storeInstance;
};

const resetStoreForTests = (customStore = null) => {
  storeInstance = customStore;
};

module.exports = {
  getStore,
  createStore,
  resetStoreForTests
};
