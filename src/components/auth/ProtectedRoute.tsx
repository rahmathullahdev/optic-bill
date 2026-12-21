"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth, Role } from "@/lib/auth-context";
import { isServerRendered } from "@/lib/ssr-routes";
import { SessionLoader } from "./SessionLoader";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: Role[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    } else if (!isLoading && user && allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace("/unauthorized");
    }
  }, [user, isLoading, router, allowedRoles]);

  // Until the browser has read the session: a page rendered on the server (lib/ssr-routes) shows at once with the data
  // it arrived with; nothing is in it without a valid session cookie, and the redirect below follows. Every other
  // page waits behind the session check, so it is never prerendered with values that only the browser knows.
  if (isLoading) {
    return isServerRendered(pathname) ? <>{children}</> : <SessionLoader />;
  }

  if (!user || (allowedRoles && !allowedRoles.includes(user.role))) {
    return null;
  }

  return <>{children}</>;
}
