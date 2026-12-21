"use client";

import { useEffect, useState } from "react";
import { useBranch } from "@/contexts/BranchContext";
import { locationService } from "@/services/location.service";
import { ApiLocation } from "@/types/location";
import { Building2, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

export function BranchSelector() {
  const { activeBranch, setActiveBranch, switchBranch } = useBranch();
  const [locations, setLocations] = useState<ApiLocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadLocations() {
      try {
        const response = await locationService.getLocations({ isActive: true });
        if (!cancelled) {
          const data = (response as any)?.data?.data ?? (response as any)?.data ?? [];
          setLocations(Array.isArray(data) ? data : []);

          // Start at the main branch, and drop a branch that was closed or deleted.
          const saved = localStorage.getItem("activeBranch");
          let savedId = "";
          try { savedId = String(JSON.parse(saved || "null")?.id || ""); } catch { /* damaged entry */ }
          const current = data.find((l: ApiLocation) => String(l.id) === savedId) || data[0] || null;
          if (current || saved) setActiveBranch(current);
        }
      } catch {
        // Silently ignore — the selector simply won't render if unavailable
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadLocations();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only render when there are 2+ locations (multi-branch is meaningless with 1 or 0)
  if (isLoading || locations.length < 2) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" id="branch-selector" className="flex gap-2 max-w-[110px] sm:max-w-[180px]">
          <Building2 className="hidden sm:block h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{activeBranch?.name ?? "Select Branch"}</span>
          <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[180px]">
        {locations.map((loc) => (
          <DropdownMenuItem
            key={loc.id}
            onClick={() => switchBranch(loc)}
            className={
              activeBranch?.id === loc.id
                ? "bg-primary/10 text-primary font-medium"
                : ""
            }
          >
            <div className="flex flex-col">
              <span>{loc.name}</span>
              <span className="text-xs text-muted-foreground">{loc.code}</span>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
