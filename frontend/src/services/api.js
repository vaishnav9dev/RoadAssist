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

// Keep session token and user profile strictly in JS memory rather than localStorage.
let authToken = null;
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

// Remove any leftover legacy tokens from earlier versions on module load.
clearLegacyStorage();

export const setAuthSession = (token, user) => {
    authToken = token || null;
    authUser = user || null;
    clearLegacyStorage();
};

export const clearAuthSession = () => {
    authToken = null;
    authUser = null;
    clearLegacyStorage();
};

export const getToken = () => authToken;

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

export const logout = async () => {
    const token = authToken;
    if (token) {
        try {
            await fetch(`${API_BASE_URL}/logout`, {
                method: "POST",
                cache: "no-store",
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });
        } catch {
            // Clear local session even if the server cannot be reached.
        }
    }
    clearAuthSession();
};

const PUBLIC_AUTH_ENDPOINTS = new Set([
    "/login",
    "/register",
    "/auth/setup-admin",
    "/auth/setup-status"
]);

export const getDashboardPathForRole = (role) => {
    if (role === "admin") return "/admin";
    if (role === "mechanic") return "/mechanic";
    return "/customer";
};

export const apiRequest = async (endpoint, options = {}) => {
    const token = getToken();

    const headers = {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        cache: "no-store",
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
