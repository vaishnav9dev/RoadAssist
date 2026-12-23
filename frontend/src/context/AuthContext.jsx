import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiRequest,
  clearAuthSession,
  getAuthUser,
  logout as apiLogout,
  onAuthFailure,
  setAuthSession
} from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getAuthUser());
  const [authLoading, setAuthLoading] = useState(true);
  const [authMessage, setAuthMessage] = useState("");
  const [intentionalLogout, setIntentionalLogout] = useState(false);

  // Hydrate persistent HttpOnly cookie session on initial load / refresh
  useEffect(() => {
    let active = true;

    const hydrateSession = async () => {
      try {
        const data = await apiRequest("/me");
        if (active && data?.user) {
          setAuthSession(data.user);
          setUser(data.user);
        }
      } catch {
        if (active) {
          clearAuthSession();
          setUser(null);
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    hydrateSession();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return onAuthFailure((message) => {
      setUser(null);
      setIntentionalLogout(false);
      setAuthMessage(message || "Your session has expired. Please log in again.");
    });
  }, []);

  const login = useCallback((loginData) => {
    const isAdmin =
      typeof loginData.isAdmin === "boolean"
        ? loginData.isAdmin
        : loginData.role === "admin";
    const isCustomer =
      typeof loginData.isCustomer === "boolean" ? loginData.isCustomer : !isAdmin;
    const isMechanic =
      typeof loginData.isMechanic === "boolean"
        ? loginData.isMechanic
        : !isAdmin && Boolean(loginData.mechanicId && loginData.mechanicStatus === "Approved");
    const nextUser = {
      id: loginData.id ?? null,
      name: loginData.name || "",
      email: loginData.email || "",
      phone: loginData.phone || "",
      role: loginData.role,
      isCustomer,
      isMechanic,
      isAdmin,
      capabilities: loginData.capabilities || {
        customer: isCustomer,
        mechanic: isMechanic,
        admin: isAdmin
      },
      mechanicId: loginData.mechanicId ?? null,
      mechanicStatus: loginData.mechanicStatus ?? null,
      mechanicProfile: loginData.mechanicProfile ?? null
    };
    setAuthSession(nextUser);
    setUser(nextUser);
    setIntentionalLogout(false);
    setAuthMessage("");
    return nextUser;
  }, []);

  const logout = useCallback(async () => {
    setIntentionalLogout(true);
    await apiLogout();
    setUser(null);
    setAuthMessage("");
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await apiRequest("/me");
    if (data?.user) {
      setAuthSession(data.user);
      setUser(data.user);
      return data.user;
    }
    clearAuthSession();
    setUser(null);
    return null;
  }, []);

  const clearAuthMessage = useCallback(() => {
    setAuthMessage("");
    setIntentionalLogout(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        authLoading,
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
