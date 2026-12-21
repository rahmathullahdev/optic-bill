"use client";

import { createContext, Fragment, useContext, useState, useEffect, ReactNode } from "react";
import { ApiLocation } from "@/types/location";

interface BranchContextType {
  activeBranch: ApiLocation | null;
  setActiveBranch: (branch: ApiLocation | null) => void;
  /** The person picked another branch: the page is opened again so its figures are that branch's. */
  switchBranch: (branch: ApiLocation) => void;
  /** Goes up by one on every switchBranch; the page is keyed by it. */
  switchCount: number;
}

const BranchContext = createContext<BranchContextType | undefined>(undefined);

export function BranchProvider({ children }: { children: ReactNode }) {
  const [activeBranch, setActiveBranchState] = useState<ApiLocation | null>(null);
  const [switchCount, setSwitchCount] = useState(0);

  useEffect(() => {
    // Try to load the active branch from localStorage on mount
    const savedBranch = localStorage.getItem("activeBranch");
    if (savedBranch) {
      try {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setActiveBranchState(JSON.parse(savedBranch));
      } catch (e) {
        console.error("Failed to parse saved branch from localStorage");
      }
    }
  }, []);

  const setActiveBranch = (branch: ApiLocation | null) => {
    setActiveBranchState(branch);
    if (branch) {
      localStorage.setItem("activeBranch", JSON.stringify(branch));
    } else {
      localStorage.removeItem("activeBranch");
    }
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
