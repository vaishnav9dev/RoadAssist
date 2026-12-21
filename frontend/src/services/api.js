
const API_BASE_URL =
    import.meta.env.VITE_API_URL || "http://localhost:5000";

export const getToken = () => {
    return localStorage.getItem("roadassist_token");
};

export const getUserRole = () => {
    return localStorage.getItem("roadassist_role");
};

export const getUserName = () => {
    return localStorage.getItem("roadassist_name");
};

export const logout = () => {
    localStorage.removeItem("roadassist_token");
    localStorage.removeItem("roadassist_role");
    localStorage.removeItem("roadassist_name");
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
    headers: {
        ...options.headers,
        Authorization: `Bearer ${getToken()}`,
        ...(options.body ? { "Content-Type": "application/json" } : {})
    }
});

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message || "Something went wrong."
        );
    }

    return data;
};
