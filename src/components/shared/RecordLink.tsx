"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link to a record page (/orders/[id], /customers/[id], ...). Record pages are rendered per request, so a link
 * that prefetches when it scrolls into view costs the server one request per row: twenty on a list of lab jobs. This
 * one prefetches when the pointer or keyboard reaches it (Next.js "hover-triggered prefetch"), which is still well
 * before the click, so opening the record stays quick.
 */
export function RecordLink({ onMouseEnter, onFocus, onTouchStart, ...props }: ComponentProps<typeof Link>) {
  const [wanted, setWanted] = useState(false);
  return (
    <Link
      {...props}
      prefetch={wanted ? null : false}
      onMouseEnter={(e) => { setWanted(true); onMouseEnter?.(e); }}
      onFocus={(e) => { setWanted(true); onFocus?.(e); }}
      onTouchStart={(e) => { setWanted(true); onTouchStart?.(e); }}
    />
  );
}
