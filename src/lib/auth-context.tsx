"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { clearApiCache, fetchClient, preloadRemembered } from "@/lib/api-client";

export type Role = "ADMIN" | "CASHIER" | "OPTOMETRIST";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password?: string, rememberMe?: boolean) => Promise<void>;
  logout: () => void;
  /** The screen is locked: the session is gone from this browser until the PIN is entered. */
  locked: boolean;
  /** It was already locked when the page opened, so nothing behind the lock has loaded. */
  openedLocked: boolean;
  lock: () => Promise<void>;
  unlock: (pin: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** sessionStorage flag: this tab has already made the session cookie match its session. */
const COOKIE_SYNCED = "ob_cookie_synced";

/**
 * The session lives in localStorage (every API call sends its token) and, for pages rendered on the server, in an
 * httpOnly cookie. The layouts are static, so the user is known in the browser only: `isLoading` until it has looked.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [openedLocked, setOpenedLocked] = useState(false);

  useEffect(() => {
    const loadSession = async () => {
      const storedSession = localStorage.getItem("optics_session");
      // What earlier visits showed, so the first page opens with it (lib/browser-store).
      if (storedSession) await preloadRemembered();
      if (storedSession) {
        try {
          const parsed = JSON.parse(storedSession);
          if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
            localStorage.removeItem("optics_session");
            if (window.location.pathname !== "/login") {
              window.location.href = "/login?expired=true";
            }
          } else if (parsed.user) {
            setUser(parsed.user);
            setLocked(Boolean(parsed.lockPass));
            setOpenedLocked(Boolean(parsed.lockPass));
            // Once per tab, make the session cookie match this browser's session: it may predate the cookie, or the
            // cookie may be someone else's (pages rendered for it are not trusted anyway, see lib/served). Locked:
            // remove any cookie left, so nothing is rendered behind the lock.
            if (!sessionStorage.getItem(COOKIE_SYNCED)) {
              sessionStorage.setItem(COOKIE_SYNCED, "1");
              const sync = parsed.token && !parsed.lockPass ? "/auth/session" : "/auth/logout";
              fetchClient(sync, { method: "POST" }).catch(() => sessionStorage.removeItem(COOKIE_SYNCED));
            }
          }
        } catch (error) {
          console.error("Failed to parse session data", error);
          localStorage.removeItem("optics_session");
        }
      }
      setIsLoading(false);
    };

    void loadSession();
    // Locking, unlocking or signing out in one tab does the same in the others.
    const follow = (e: StorageEvent) => {
      if (e.key !== "optics_session") return;
      if (!e.newValue) { window.location.href = "/login"; return; }
      try { setLocked(Boolean(JSON.parse(e.newValue).lockPass)); } catch { /* a half-written entry: the next event settles it */ }
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  const lock = async () => {
    const res = await fetchClient<{ data: { lockPass: string } }>("/auth/lock", { method: "POST" });
    const { user: who, expiresAt } = JSON.parse(localStorage.getItem("optics_session") || "{}");
    localStorage.setItem("optics_session", JSON.stringify({ user: who, expiresAt, lockPass: res.data.lockPass }));
    // Nothing shown behind the lock may be read from the browser's store.
    clearApiCache();
    setLocked(true);
  };

  const unlock = async (pin: string) => {
    const { lockPass, user: who, expiresAt } = JSON.parse(localStorage.getItem("optics_session") || "{}");
    const res = await fetchClient<{ data: { token: string } }>("/auth/unlock", { method: "POST", data: { lockPass, pin } });
    localStorage.setItem("optics_session", JSON.stringify({ token: res.data.token, user: who, expiresAt }));
    setLocked(false);
    setOpenedLocked(false);
  };

  const login = async (email: string, password?: string, rememberMe?: boolean) => {
    try {
      // Default fallback password for development if not provided
      const pwd = password || "123456";
      
      const response = await fetchClient<{ success: boolean; data: { token: string, user: User } }>("/auth/login", {
        data: { email, password: pwd }
      });

      const expiresAt = Date.now() + (rememberMe ? 30 : 1) * 24 * 60 * 60 * 1000;

      const sessionData = {
        token: response.data.token,
        user: response.data.user,
        expiresAt
      };
      
      localStorage.setItem("optics_session", JSON.stringify(sessionData));
      setUser(response.data.user);
    } catch (error) {
      console.error("Login failed:", error);
      throw error;
    }
  };

  const logout = () => {
    clearApiCache();
    localStorage.removeItem("optics_session");
    sessionStorage.removeItem(COOKIE_SYNCED);
    setUser(null);
    // The session cookie is httpOnly, so only the server can remove it.
    fetchClient("/auth/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => { window.location.href = "/login"; });
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, locked, openedLocked, lock, unlock }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
