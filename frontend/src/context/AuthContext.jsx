import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
    apiRequest,
    clearAuthSession,
    getAuthUser,
    getToken,
    logout as apiLogout,
    onAuthFailure,
    setAuthSession
} from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [token, setToken] = useState(() => getToken());
    const [user, setUser] = useState(() => getAuthUser());
    const [authMessage, setAuthMessage] = useState("");
    const [intentionalLogout, setIntentionalLogout] = useState(false);

    useEffect(() => {
        return onAuthFailure((message) => {
            setToken(null);
            setUser(null);
            setIntentionalLogout(false);
            setAuthMessage(message || "Your session has expired. Please log in again.");
        });
    }, []);

    const login = useCallback((loginData) => {
        const nextUser = {
            id: loginData.id ?? null,
            name: loginData.name || "",
            email: loginData.email || "",
            role: loginData.role,
            mechanicId: loginData.mechanicId ?? null,
            mechanicStatus: loginData.mechanicStatus ?? null
        };
        setAuthSession(loginData.token, nextUser);
        setToken(loginData.token);
        setUser(nextUser);
        setIntentionalLogout(false);
        setAuthMessage("");
        return nextUser;
    }, []);

    const logout = useCallback(async () => {
        setIntentionalLogout(true);
        await apiLogout();
        setToken(null);
        setUser(null);
        setAuthMessage("");
    }, []);

    const refreshUser = useCallback(async () => {
        if (!getToken()) {
            clearAuthSession();
            setToken(null);
            setUser(null);
            return null;
        }
        const data = await apiRequest("/me");
        if (data.user) {
            setAuthSession(getToken(), data.user);
            setUser(data.user);
            return data.user;
        }
        return null;
    }, []);

    const clearAuthMessage = useCallback(() => {
        setAuthMessage("");
        setIntentionalLogout(false);
    }, []);

    return (
        <AuthContext.Provider
            value={{
                token,
                user,
                isAuthenticated: Boolean(token && user),
                authMessage,
                intentionalLogout,
                clearAuthMessage,
                login,
                logout,
                refreshUser
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider.");
    }
    return context;
}
