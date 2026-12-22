"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { warmRoute } from "@/lib/warm-routes";

/**
 * A link to another page of the app. Next.js prefetches every link that is in view as soon as a page opens: with the
 * whole menu beside every page, that is about a hundred requests and the scripts of every page on each load. Here a
 * page is asked for only when its link is pointed at (hover, focus or touch), together with what it shows first
 * (warmRoute), which is still before the click lands.
 */
export function NavLink({ href, onMouseEnter, onFocus, onTouchStart, ...props }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const point = () => {
    warmRoute(href);
    router.prefetch(href);
  };
  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={(e) => { point(); onMouseEnter?.(e); }}
      onFocus={(e) => { point(); onFocus?.(e); }}
      onTouchStart={(e) => { point(); onTouchStart?.(e); }}
      {...props}
    />
  );
}
