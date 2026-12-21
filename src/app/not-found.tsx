import Link from "next/link";

/**
 * Any address that matches no page; Next.js serves it with a 404 status. Kept to plain markup: this boundary
 * ships with every page, and importing Button and an icon here added 16 KB to all of them.
 */
export default function NotFound() {
  return (
    <div className="flex h-[100dvh] w-full items-center justify-center bg-background p-4">
      <div className="mx-auto max-w-md space-y-4 text-center border p-8 rounded-lg shadow-sm bg-card">
        <p className="text-4xl font-bold text-muted-foreground">404</p>
        <h2 className="text-xl font-bold">Page not found</h2>
        <p className="text-muted-foreground text-sm">This address does not match any page. It may have been moved or mistyped.</p>
        <Link
          href="/"
          className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
