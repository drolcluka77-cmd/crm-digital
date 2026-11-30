/**
 * Calendly (paid plan) — the CRM subscribes to invitee.created / invitee.canceled webhooks.
 * CALENDLY_TOKEN: a personal access token (Calendly → Integrations → API & webhooks), set by the admin in Railway.
 * The webhook goes to /api/webhooks/booking?secret=BOOKING_WEBHOOK_SECRET (also used for recruiting bookings).
 */
const API = "https://api.calendly.com";

export const calendlyConfigured = () => !!process.env.CALENDLY_TOKEN;

async function cal(path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, "content-type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
  });
  const text = await r.text();
  let j: any = {};
  try {
    j = text ? JSON.parse(text) : {};
  } catch {
    j = { raw: text };
  }
  if (!r.ok) throw new Error(`Calendly ${r.status}: ${j?.message || j?.title || text.slice(0, 160)}`);
  return j;
}

/** Google Meet (or other) link of a scheduled event; Calendly sometimes adds it a few seconds after booking. */
export async function meetingLinkFor(eventUri: string): Promise<string | null> {
  if (!calendlyConfigured() || !eventUri.startsWith(API)) return null;
  for (let i = 0; i < 3; i++) {
    try {
      const j = await cal(eventUri);
      const url = j?.resource?.location?.join_url;
      if (url) return String(url);
    } catch {
      return null;
    }
    await new Promise((ok) => setTimeout(ok, 8000));
  }
  return null;
}

export type CalendlyStatus = { user?: string; email?: string; hooks: { url: string; state: string; events: string[] }[]; ours: boolean };

export async function calendlyStatus(webhookUrl: string): Promise<CalendlyStatus> {
  const me = (await cal("/users/me")).resource;
  const list = await cal(`/webhook_subscriptions?organization=${encodeURIComponent(me.current_organization)}&user=${encodeURIComponent(me.uri)}&scope=user&count=50`);
  const hooks = (list.collection || []).map((h: any) => ({ url: String(h.callback_url), state: String(h.state), events: h.events || [] }));
  const base = webhookUrl.split("?")[0];
  return { user: me.name, email: me.email, hooks, ours: hooks.some((h: any) => h.url.split("?")[0] === base && h.state === "active") };
}

/** Creates the webhook subscription for the token's user (idempotent: replaces an old one pointing to this CRM). */
export async function connectCalendly(webhookUrl: string): Promise<CalendlyStatus> {
  const me = (await cal("/users/me")).resource;
  const list = await cal(`/webhook_subscriptions?organization=${encodeURIComponent(me.current_organization)}&user=${encodeURIComponent(me.uri)}&scope=user&count=50`);
  const base = webhookUrl.split("?")[0];
  for (const h of list.collection || []) {
    if (String(h.callback_url).split("?")[0] === base) await cal(h.uri, { method: "DELETE" }).catch(() => null);
  }
  await cal("/webhook_subscriptions", {
    method: "POST",
    body: JSON.stringify({ url: webhookUrl, events: ["invitee.created", "invitee.canceled"], organization: me.current_organization, user: me.uri, scope: "user" }),
  });
  return calendlyStatus(webhookUrl);
}
