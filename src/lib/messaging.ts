/**
 * Outbound messages (WhatsApp / email). Each channel is optional: it is used
 * only when its credentials are present in the environment, otherwise the
 * call reports "skipped" so the caller can fall back to a manual send.
 *
 *   WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID  → Meta WhatsApp Cloud API
 *   RESEND_API_KEY + EMAIL_FROM                → Resend email API
 */
export type SendResult = { status: 'sent' | 'skipped' | 'failed'; detail?: string };

const digits = (phone: string) => {
  const d = String(phone || '').replace(/\D/g, '');
  // Indian numbers typed without a country code
  return d.length === 10 ? `91${d}` : d;
};

export function whatsAppConfigured() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}
export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendWhatsApp(phone: string, text: string): Promise<SendResult> {
  if (!whatsAppConfigured()) return { status: 'skipped', detail: 'WhatsApp API not configured' };
  const to = digits(phone);
  if (to.length < 11) return { status: 'failed', detail: 'Invalid mobile number' };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
    });
    if (!res.ok) return { status: 'failed', detail: (await res.text()).slice(0, 300) };
    return { status: 'sent' };
  } catch (e) {
    return { status: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function sendEmail(to: string, subject: string, text: string): Promise<SendResult> {
  if (!emailConfigured()) return { status: 'skipped', detail: 'Email API not configured' };
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { status: 'failed', detail: 'Invalid email address' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    });
    if (!res.ok) return { status: 'failed', detail: (await res.text()).slice(0, 300) };
    return { status: 'sent' };
  } catch (e) {
    return { status: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Link for a one-click manual WhatsApp send from the browser. */
export function whatsAppLink(phone: string, text: string) {
  return `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;
}
