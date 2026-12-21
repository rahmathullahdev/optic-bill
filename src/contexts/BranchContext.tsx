"use client";

import { createContext, Fragment, useContext, useState, useEffect, ReactNode } from "react";
import { ApiLocation } from "@/types/location";

/** Same name as BRANCH_COOKIE in lib/auth/session-cookie.ts (a server file, so not imported here). */
const BRANCH_COOKIE = "ob_branch";

interface BranchContextType {
  activeBranch: ApiLocation | null;
  setActiveBranch: (branch: ApiLocation | null) => void;
  /** The person picked another branch: the page is opened again so its figures are that branch's. */
  switchBranch: (branch: ApiLocation) => void;
  /** Goes up by one on every switchBranch; the page is keyed by it. */
  switchCount: number;
}

const BranchContext = createContext<BranchContextType | undefined>(undefined);

/** Saves the branch in a cookie too, so the server renders pages for it (lib/server/session getServerBranch). */
function writeBranchCookie(branch: ApiLocation | null) {
  document.cookie = branch
    ? `${BRANCH_COOKIE}=${encodeURIComponent(JSON.stringify(branch))}; path=/; max-age=31536000; samesite=lax`
    : `${BRANCH_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

export function BranchProvider({ children }: { children: ReactNode }) {
  const [activeBranch, setActiveBranchState] = useState<ApiLocation | null>(null);
  const [switchCount, setSwitchCount] = useState(0);

  useEffect(() => {
    // Try to load the active branch from localStorage on mount
    const savedBranch = localStorage.getItem("activeBranch");
    if (savedBranch) {
      try {
        const branch = JSON.parse(savedBranch);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setActiveBranchState(branch);
        // Picked before the cookie existed (or the cookie was lost): save it there too. A page the server rendered
        // for another branch is not trusted and loads again by itself (lib/served).
        if (!document.cookie.includes(`${BRANCH_COOKIE}=${encodeURIComponent(JSON.stringify(branch))}`)) writeBranchCookie(branch);
      } catch (e) {
        console.error("Failed to parse saved branch from localStorage");
      }
    } else if (document.cookie.includes(`${BRANCH_COOKIE}=`)) {
      // No branch in this browser's storage: the cookie must not name one either.
      writeBranchCookie(null);
    }
  }, []);

  const setActiveBranch = (branch: ApiLocation | null) => {
    setActiveBranchState(branch);
    if (branch) {
      localStorage.setItem("activeBranch", JSON.stringify(branch));
    } else {
      localStorage.removeItem("activeBranch");
    }
    writeBranchCookie(branch);
  };

  const switchBranch = (branch: ApiLocation) => {
    if (String(branch.id) === String(activeBranch?.id)) return;
    setActiveBranch(branch);
    setSwitchCount((n) => n + 1);
  };

  return (
    <BranchContext.Provider value={{ activeBranch, setActiveBranch, switchBranch, switchCount }}>
      {children}
    </BranchContext.Provider>
  );
}

export function useBranch() {
  const context = useContext(BranchContext);
  if (context === undefined) {
    throw new Error("useBranch must be used within a BranchProvider");
  }
  return context;
}

/**
 * Opens the page again when the person switches branch in the header, so every
 * list on it is loaded for the new branch. Choosing the branch at start-up does
 * not count, so the page is not loaded twice.
 */
export function BranchScope({ children }: { children: ReactNode }) {
  const { switchCount } = useBranch();
  return <Fragment key={switchCount}>{children}</Fragment>;
}
