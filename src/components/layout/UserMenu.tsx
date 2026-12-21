"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { PinDialog } from "@/components/layout/PinDialog";
import { Hash, KeyRound, Lock, LogOut, User as UserIcon } from "lucide-react";
import { ChangePasswordDialog } from "@/components/layout/ChangePasswordDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";

export function UserMenu() {
  const { user, logout, lock } = useAuth();
  const [pinOpen, setPinOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  if (!user) return null;

  const lockNow = () => lock().catch((err: any) => {
    if (err?.status === 409) setPinOpen(true);
    toast.error(err?.data?.message || "Could not lock the screen");
  });

  const displayName = (user as any).name || (user as any).fullName || user.email || "Admin";
  const initials = displayName.split(" ").filter(Boolean).map((n: string) => n[0]).join("").toUpperCase();

  return (
    <div className="flex items-center space-x-4">
      <Badge variant="secondary" className="hidden sm:inline-flex">{user.role}</Badge>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button aria-label="Account menu" className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary hover:bg-primary/20 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
            {initials}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">{displayName}</p>
                <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="cursor-pointer" asChild>
              <Link href="/settings"><UserIcon className="mr-2 h-4 w-4" /><span>Profile Settings</span></Link>
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer" onClick={() => setPasswordOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4" />
              <span>Change password</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer" onClick={() => setPinOpen(true)}>
              <Hash className="mr-2 h-4 w-4" />
              <span>Screen lock PIN</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer" onClick={lockNow}>
              <Lock className="mr-2 h-4 w-4" />
              <span>Lock screen</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className="cursor-pointer" onClick={logout}>
              <LogOut className="mr-2 h-4 w-4" />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
      {pinOpen && <PinDialog onClose={() => setPinOpen(false)} />}
    </div>
  );
}
