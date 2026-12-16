"use client";

import Link from "next/link";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useFetch } from "@/hooks/useApi";
import { MESSAGE_EVENTS, MESSAGE_EVENT_KEYS, messageRule, renderMessage, type MessageEvent, type MessageSettings } from "@/lib/messages/events";
import type { ApiSettings } from "@/services/settings.service";

const SAMPLE: Record<string, string> = {
  name: "Sample Customer", number: "INV-0001", total: "₹3,024.00", paid: "₹2,000.00", balance: "₹1,024.00", amount: "₹1,000.00", method: "UPI", deliveryDate: "5 Apr 2026",
  date: "1 Apr 2026", bills: "12", collected: "₹18,500.00", methods: "Cash ₹8,500.00, UPI ₹10,000.00", refunds: "₹500.00", expenses: "₹1,200.00", suppliers: "₹3,000.00", net: "₹13,800.00", by: "Sample Staff", reason: "Wrong item",
};

/** Which messages go out by themselves, what they say, and how the owner is reached. */
export function MessagesSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const { data: log } = useFetch<{ channels: { whatsapp: boolean; email: boolean } }>("/messages?limit=1");
  const messages: MessageSettings = settings.messages || {};
  const set = (patch: Partial<MessageSettings>) => onChange({ messages: { ...messages, ...patch } });
  const setEvent = (event: MessageEvent, patch: { on?: boolean; text?: string }) => set({ events: { ...messages.events, [event]: { ...messages.events?.[event], ...patch } } });
  const channels = log?.channels;
  const ready = channels && [channels.whatsapp && "WhatsApp", channels.email && "email"].filter(Boolean);
  const missing: Partial<Record<MessageEvent, string>> = {
    FEEDBACK: messages.reviewLink ? undefined : "Add the feedback link above, or the line with {link} is left out.",
    BIRTHDAY: settings.birthdayOffer?.enabled ? "The birthday coupon is on and already carries a wish, so this one is not sent." : undefined,
    ...(messages.ownerPhone || messages.ownerEmail ? {} : { OWNER_DAILY: "Add the owner's mobile or email above.", OWNER_VOID: "Add the owner's mobile or email above." }),
  };

  return (
    <>
      <SettingsSection title="Sending" description="How messages reach people, and where the owner's messages go." onSave={onSave}>
        <div className="space-y-5">
          {ready && (
            <p className="rounded-md bg-muted/50 p-3 text-sm" data-testid="channel-state">
              {ready.length ? `Connected: ${ready.join(" and ")}.` : "No WhatsApp or email account is connected yet."} {ready.length < 2 && <>Messages that cannot go out by themselves wait in <Link href="/customers/messages" className="text-primary underline">Messages</Link>, where one click opens WhatsApp with the text ready.</>}
            </p>
          )}
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm"><Switch checked={messages.whatsapp !== false} onCheckedChange={(v) => set({ whatsapp: v })} />WhatsApp</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={messages.email !== false} onCheckedChange={(v) => set({ email: v })} />Email</label>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="owner-phone">{"Owner's mobile"}</Label><Input id="owner-phone" inputMode="tel" maxLength={20} value={messages.ownerPhone || ""} onChange={(e) => set({ ownerPhone: e.target.value || null })} /></div>
            <div className="space-y-2"><Label htmlFor="owner-email">{"Owner's email"}</Label><Input id="owner-email" type="email" value={messages.ownerEmail || ""} onChange={(e) => set({ ownerEmail: e.target.value || null })} /></div>
            <div className="space-y-2"><Label htmlFor="review-link">Feedback link</Label><Input id="review-link" type="url" placeholder="https://, such as your Google review page" value={messages.reviewLink || ""} onChange={(e) => set({ reviewLink: e.target.value || null })} /></div>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Messages" description="Turn on what you want to send. Words in { } are filled in, and a line with nothing to fill in is left out. Customers on Do Not Disturb only get order, bill and payment messages." onSave={onSave}>
        <div className="divide-y">
          {MESSAGE_EVENT_KEYS.map((event) => {
            const { label, when, fields } = MESSAGE_EVENTS[event];
            const rule = messageRule(settings, event);
            return (
              <div key={event} className="space-y-3 py-4 first:pt-0 last:pb-0" data-testid={`message-${event}`}>
                <label className="flex items-start justify-between gap-4"><span><span className="text-sm font-medium">{label}</span><span className="block text-sm text-muted-foreground">{when}</span></span><Switch checked={rule.on} onCheckedChange={(v) => setEvent(event, { on: v })} /></label>
                {rule.on && (
                  <>
                    {missing[event] && <p className="text-sm text-amber-700 dark:text-amber-400">{missing[event]}</p>}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Textarea aria-label={`${label} text`} rows={6} maxLength={1000} placeholder={MESSAGE_EVENTS[event].text} value={messages.events?.[event]?.text ?? MESSAGE_EVENTS[event].text} onChange={(e) => setEvent(event, { text: e.target.value })} />
                        <p className="text-xs text-muted-foreground">{fields.map((f) => `{${f}}`).join(" ")}</p>
                      </div>
                      <div className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-sm">{renderMessage(rule.text, { ...SAMPLE, store: settings.businessName || "Our store", phone: settings.phone, link: messages.reviewLink })}</div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </SettingsSection>
    </>
  );
}
