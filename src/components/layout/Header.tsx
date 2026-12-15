"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { UserMenu } from "./UserMenu";
import { MobileNav } from "./Sidebar";
import { BranchSelector } from "./BranchSelector";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Menu, WifiOff, ChevronLeft, Glasses } from "lucide-react";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const isOnline = useNetworkStatus();

  return (
    <header className="h-14 sm:h-16 border-b border-border/80 bg-card/85 backdrop-blur-md flex items-center justify-between gap-2 px-3 sm:px-4 md:px-6 shadow-xs sticky top-0 z-30">
      <div className="flex items-center gap-1.5 sm:gap-4 min-w-0">
        {/* Mobile hamburger */}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden shrink-0">
              <Menu className="h-5 w-5" />
              <span className="sr-only">Toggle Menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[85vw] max-w-[320px] p-0">
            <div className="h-16 flex items-center gap-2.5 px-6 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shrink-0">
                <Glasses className="h-4 w-4" />
              </div>
              <span className="font-bold text-base text-foreground tracking-tight">Optics ERP</span>
            </div>
            <MobileNav
              pathname={pathname}
              userRole={user?.role}
              onClose={() => setOpen(false)}
            />
          </SheetContent>
        </Sheet>

        {/* Back button */}
        <Button
          variant="ghost"
          size="icon"
          className="inline-flex h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted"
          onClick={() => router.back()}
          title="Go Back"
        >
          <ChevronLeft className="h-5 w-5" />
          <span className="sr-only">Go Back</span>
        </Button>

        <h2 className="text-base sm:text-lg font-medium text-foreground tracking-tight hidden sm:block truncate">
          {user?.name ? `Welcome back, ${user.name.split(" ")[0]}` : "Welcome back"}
        </h2>
        <h2 className="text-base sm:text-lg font-bold text-primary tracking-tight sm:hidden truncate">
          Optics ERP
        </h2>
      </div>

      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <BranchSelector />
        {!isOnline && (
          <Badge variant="destructive" className="hidden sm:flex items-center gap-1">
            <WifiOff className="h-3 w-3" />
            Offline Mode
          </Badge>
        )}
        <UserMenu />
      </div>
    </header>
  );
}
