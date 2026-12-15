"use client";

import { useEffect } from "react";
import { fetchClient } from "@/lib/api-client";

/**
 * Fallback for the daily birthday-offer cron: the first time the app is opened
 * on a given day, ask the server to run today's check. The server throttles
 * repeated calls and never sends a customer two coupons in one year, so this
 * is safe to fire from every browser.
 */
export default function BirthdayOfferTrigger() {
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    const key = "birthday_offer_checked";
    if (typeof window === "undefined" || localStorage.getItem(key) === today) return;
    localStorage.setItem(key, today);
    fetchClient("/cron/birthday-offers", { method: "POST" }).catch(() => {
      // try again on the next visit
      localStorage.removeItem(key);
    });
  }, []);
  return null;
}
