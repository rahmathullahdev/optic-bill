"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A page that crashes shows this inside the shell, so the sidebar and header stay usable and the rest of the
 * app is one click away. Errors in the shell itself still reach the full-screen app/error.tsx.
 */
export default function DashboardError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <div className="mx-auto max-w-md space-y-5 text-center border p-8 rounded-lg shadow-sm bg-card">
        <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
        <h2 className="text-xl font-bold">This page ran into a problem</h2>
        <p className="text-muted-foreground text-sm">
          Try again, or open another page from the menu.
        </p>
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <Button onClick={() => unstable_retry()}>Try again</Button>
          <Button variant="outline" asChild>
            <Link href="/">Go to dashboard</Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              localStorage.removeItem("order_cart_draft");
              window.location.href = "/orders/create";
            }}
          >
            Clear checkout cart
          </Button>
        </div>
      </div>
    </div>
  );
}
