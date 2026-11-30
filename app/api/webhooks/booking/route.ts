import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { notify, supervisorsOf } from "@/lib/notify";
import { markCandidateBooked } from "@/lib/recruiting";
import { meetingLinkFor } from "@/lib/calendly";
import { categoryProblem, runMirror } from "@/lib/ai-mirror";

export const dynamic = "force-dynamic";

const label = (d: Date) => d.toLocaleString("sl-SI", { timeZone: "Europe/Ljubljana", weekday: "long", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

/** What the business does, for the automatic AI analysis: Lead finder notes, else the segment. */
function categoryOf(c: { note: string | null; segment: string | null }): string | null {
  const m = (c.note || "").match(/^(?:Dejavnost|Panoga):\s*(.+)$/im);
  return (m?.[1] || c.segment || "").trim().slice(0, 80) || null;
}

/** Prepare a full AI analysis for the meeting, unless one is recent. Runs after the webhook has answered. */
async function autoMirror(customerId: string) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, include: { owner: { select: { id: true } } } });
  if (!c?.owner || !c.city) return;
  const recent = await prisma.aiMirrorRun.findFirst({
    where: { customerId, kind: { in: ["FULL", "DEEP"] }, status: { in: ["DONE", "RUNNING"] }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
  });
  if (recent) return;
  const company = c.company || c.name;
  const category = categoryOf(c);
  if (!category || categoryProblem(category, company, c.website)) return;
  await runMirror({ kind: "FULL", company, city: c.city, category, website: c.website, phone: c.phone, customerId }, { id: c.owner.id, name: "Samodejno ob sestanku" });
}

/**
 * Booking webhook for Calendly, Cal.com, Zapier/Make etc.
 *   POST /api/webhooks/booking?secret=BOOKING_WEBHOOK_SECRET
 * New booking: the lead with that e-mail moves to "Demo scheduled" with the time and the Google Meet link; the
 * seller and their manager (or admins) are notified and a full AI analysis is prepared. Reschedules update the
 * time; cancellations clear it. Job candidates are matched first (recruiting).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.BOOKING_WEBHOOK_SECRET;
  if (!secret || req.nextUrl.searchParams.get("secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON" }, { status: 400 });
  }

  const event = String(body?.event || body?.triggerEvent || "").toLowerCase();
  const p = body?.payload ?? body;
  const email: string = (p?.email || p?.invitee?.email || p?.attendees?.[0]?.email || p?.responses?.email?.value || body?.email || "")
    .toString()
    .trim()
    .toLowerCase();
  const startRaw =
    p?.scheduled_event?.start_time || p?.event?.start_time || p?.startTime || p?.start_time || body?.start_time || body?.startTime;
  const start = startRaw && !Number.isNaN(new Date(startRaw).getTime()) ? new Date(startRaw) : null;
  const eventUri: string | null = p?.scheduled_event?.uri || null;
  const joinUrl: string | null = p?.scheduled_event?.location?.join_url || p?.videoCallData?.url || p?.metadata?.videoCallUrl || null;

  if (!email) return NextResponse.json({ error: "No email in payload" }, { status: 400 });

  // ── Cancellation ──
  if (event.includes("cancel")) {
    if (p?.rescheduled) return NextResponse.json({ ok: true, ignored: "rescheduled" }); // a new booking follows
    const c = await prisma.customer.findFirst({ where: { email }, include: { owner: { select: { id: true } } } });
    if (!c?.owner) return NextResponse.json({ ok: true, matched: false });
    const same = (eventUri && c.meetingEventUri === eventUri) || (start && c.demoAt && Math.abs(c.demoAt.getTime() - start.getTime()) < 60_000);
    if (!same) return NextResponse.json({ ok: true, ignored: "other meeting" });
    await prisma.customer.update({
      where: { id: c.id },
      data: { demoAt: null, meetingUrl: null, meetingEventUri: null, ...(c.status === "DEMO_SCHEDULED" ? { status: "CONTACTED" } : {}) },
    });
    const reason = String(p?.cancellation?.reason || "").trim();
    const text = `Sestanek ${start ? `(${label(start)}) ` : ""}je odpovedan${reason ? ` — razlog: ${reason}` : ""}.`;
    await logActivity(c.id, null, "NOTE", text);
    const n = { type: "DEMO_CANCELED", title: `❌ ${c.company || c.name}: sestanek odpovedan`, body: text };
    await notify([c.owner.id], { ...n, link: `/crm/customers/${c.id}` });
    await notify((await supervisorsOf(c.owner.id)).filter((id) => id !== c.owner!.id), { ...n, link: `/admin/customers/${c.id}` });
    return NextResponse.json({ ok: true, matched: true, canceled: true });
  }

  // ── New booking or reschedule ──
  if (await markCandidateBooked(email, start)) return NextResponse.json({ ok: true, matched: "candidate" });

  const customer = await prisma.customer.findFirst({ where: { email }, include: { owner: { select: { id: true } } } });
  if (!customer || !customer.owner) {
    // Booked with an e-mail that isn't in the CRM: tell the admins so they can add it to the right lead.
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
    const who = String(p?.name || p?.invitee?.name || "").trim();
    await notify(
      admins.map((a) => a.id),
      {
        type: "DEMO_UNMATCHED",
        title: `📅 Sestanek brez stranke v CRM: ${who || email}`,
        body: `${email}${start ? ` · ${label(start)}` : ""}. Vpiši ta e-naslov pri pravi stranki.`,
        link: "/admin/customers",
      }
    );
    return NextResponse.json({ ok: true, matched: false });
  }

  const rescheduled = !!p?.old_invitee;
  await prisma.customer.update({
    where: { id: customer.id },
    data: {
      ...(start ? { demoAt: start, nextFollowUpAt: start } : {}),
      meetingUrl: joinUrl,
      meetingEventUri: eventUri,
      status: ["NEW", "CONTACTED"].includes(customer.status) ? "DEMO_SCHEDULED" : customer.status,
    },
  });
  const when = start ? label(start) : "termin ni znan";
  await logActivity(
    customer.id,
    null,
    "DEMO_BOOKED",
    rescheduled ? `Stranka je prestavila sestanek na ${when}.` : `Stranka je rezervirala sestanek: ${when}${joinUrl ? ` · ${joinUrl}` : ""}.`
  );
  const name = customer.company || customer.name;
  const n = {
    type: "DEMO_BOOKED",
    title: rescheduled ? `🔁 ${name}: sestanek prestavljen` : `📅 ${name}: dogovorjen sestanek`,
    body: `${when}${rescheduled ? "" : ". AI analiza se pripravlja."}`,
  };
  await notify([customer.owner.id], { ...n, link: `/crm/customers/${customer.id}` });
  await notify((await supervisorsOf(customer.owner.id)).filter((id) => id !== customer.owner!.id), { ...n, link: `/admin/customers/${customer.id}` });

  // After answering: fetch the Meet link if Calendly hadn't added it yet, and prepare the AI analysis.
  void (async () => {
    try {
      if (!joinUrl && eventUri) {
        const url = await meetingLinkFor(eventUri);
        if (url) await prisma.customer.update({ where: { id: customer.id }, data: { meetingUrl: url } });
      }
      if (!rescheduled) await autoMirror(customer.id);
    } catch {
      /* best effort */
    }
  })();

  return NextResponse.json({ ok: true, matched: true });
}
