const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
  if (!configuredUrl) return "";

  try {
    const parsed = new URL(configuredUrl);
    const isStaleLocalBackend =
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      parsed.port === "5000" &&
      typeof window !== "undefined" &&
      window.location.port !== "5000";

    if (isStaleLocalBackend) {
      console.warn(
        `Ignoring stale VITE_API_URL (${configuredUrl}); using same-origin API requests.`
      );
      return "";
    }
  } catch {
    return "";
  }

  return configuredUrl;
};

const API_BASE_URL = resolveApiBaseUrl();

// Session auth relies on the server-issued HttpOnly cookie for persistence across
// page refreshes; never store tokens in localStorage or sessionStorage.
let authUser = null;
const authFailureListeners = new Set();

const LEGACY_STORAGE_KEYS = [
  "roadassist_token",
  "roadassist_role",
  "roadassist_name"
];

const clearLegacyStorage = () => {
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
};

clearLegacyStorage();

export const getApiUrl = (path) => `${API_BASE_URL}${path}`;

export const setAuthSession = (user) => {
  authUser = user || null;
  clearLegacyStorage();
};

export const clearAuthSession = () => {
  authUser = null;
  clearLegacyStorage();
};

export const getAuthUser = () => authUser;

export const getUserRole = () => authUser?.role || null;

export const getUserName = () => authUser?.name || null;

export const onAuthFailure = (listener) => {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
};

const notifyAuthFailure = (message) => {
  clearAuthSession();
  for (const listener of authFailureListeners) {
    listener(message);
  }
};

const getCredentialsMode = () => {
  if (!API_BASE_URL) return "same-origin";
  try {
    return new URL(API_BASE_URL).origin === window.location.origin
      ? "same-origin"
      : "include";
  } catch {
    return "same-origin";
  }
};

export const logout = async () => {
  try {
    await fetch(`${API_BASE_URL}/logout`, {
      method: "POST",
      cache: "no-store",
      credentials: getCredentialsMode(),
      headers: {
        "X-Requested-With": "RoadAssist"
      }
    });
  } catch {
    // Clear local state even if server cannot be reached.
  }
  clearAuthSession();
};

const PUBLIC_AUTH_ENDPOINTS = new Set([
  "/login",
  "/register",
  "/auth/setup-admin",
  "/auth/setup-status",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/me"
]);

export const getDashboardPathForRole = (role) => {
  if (role === "admin") return "/admin";
  return "/customer";
};

export const apiRequest = async (endpoint, options = {}) => {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = {
    "X-Requested-With": "RoadAssist",
    ...(!isFormData && options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    cache: "no-store",
    credentials: getCredentialsMode(),
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    let message = data.message || "Something went wrong.";

    if (response.status === 401 && !data.message) {
      message = "Your session has expired or you are not logged in. Please sign in again.";
    } else if (response.status === 403 && !data.message) {
      message = "Access denied. You do not have permission to perform this action.";
    }

    if (response.status === 401 && !PUBLIC_AUTH_ENDPOINTS.has(endpoint)) {
      notifyAuthFailure(message);
    }

    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
};
