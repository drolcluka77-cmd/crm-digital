import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/session";
import { getManagedSellerIds } from "@/lib/access";
import Badge from "@/components/Badge";
import { ACTIVITY_TYPE_LABEL, LEAD_STATUS_LABEL, QUOTE_STATUS_LABEL } from "@/lib/constants";
import { computeQuoteBreakdown, formatDate, formatMoney, timeAgo } from "@/lib/format";
import StaffNote from "./StaffNote";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { QUICK: "Hiter pregled", FULL: "Celovita analiza", DEEP: "Polna meritev" };

export default async function TeamCustomerPage({ params }: { params: { id: string } }) {
  const user = await requireStaff();
  const c = await prisma.customer.findUnique({
    where: { id: params.id },
    include: {
      owner: { select: { id: true, name: true, email: true, phone: true } },
      interests: { include: { product: { select: { name: true, color: true } } } },
      activities: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 150 },
      quotes: { include: { items: true }, orderBy: { createdAt: "desc" } },
      shares: { include: { material: { select: { title: true } } }, orderBy: { createdAt: "desc" } },
      geoClients: { select: { id: true, line: true, status: true } },
    },
  });
  if (!c?.ownerId || !(await getManagedSellerIds(user)).includes(c.ownerId)) notFound();
  const runs = await prisma.aiMirrorRun.findMany({
    where: { customerId: c.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, kind: true, status: true, score: true, createdAt: true, userName: true },
  });

  const facts: [string, string | null][] = [
    ["Kontakt", [c.name, c.jobTitle].filter(Boolean).join(", ") || null],
    ["Telefon", c.phone],
    ["E-pošta", c.email],
    ["Spletna stran", c.website],
    ["Kraj", [c.city, c.country].filter(Boolean).join(", ") || null],
    ["Segment", c.segment],
    ["Vir", c.source],
    ["Sestanek", c.demoAt ? c.demoAt.toLocaleString("sl-SI", { timeZone: "Europe/Ljubljana", dateStyle: "full", timeStyle: "short" }) : null],
    ["Naslednji korak", c.nextFollowUpAt ? formatDate(c.nextFollowUpAt) : null],
    ["Dodano", formatDate(c.createdAt)],
  ];

  return (
    <div>
      <Link href="/admin/customers" className="text-sm text-black/40 hover:text-black/60">
        ← Stranke ekipe
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4 mt-3 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{c.company || c.name}</h1>
            <Badge variant={c.status}>{LEAD_STATUS_LABEL[c.status] || c.status}</Badge>
          </div>
          <p className="text-sm text-black/50 mt-1">
            Prodajalec: <b className="text-black/70">{c.owner?.name}</b>
            {c.owner?.phone ? ` · ${c.owner.phone}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.meetingUrl && c.demoAt && c.demoAt.getTime() > Date.now() - 3 * 3_600_000 && (
            <a href={c.meetingUrl} target="_blank" rel="noreferrer" className="btn-secondary">
              🎥 Pridruži se sestanku
            </a>
          )}
          <Link href={`/admin/mirror?customer=${c.id}`} className="btn-primary">
            ✨ Nova AI analiza
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <div className="px-5 py-4 border-b border-black/5 section-title">AI Mirror analize</div>
            {runs.length === 0 ? (
              <div className="px-5 py-5 text-sm text-black/40">Še ni analize. Klikni »Nova AI analiza«, podatki stranke se izpolnijo sami.</div>
            ) : (
              <div className="divide-y divide-black/5">
                {runs.map((r) => (
                  <Link key={r.id} href={`/admin/mirror/${r.id}`} className="px-5 py-3 flex flex-wrap items-center gap-x-4 hover:bg-sand-50 text-sm">
                    <span className="font-medium">{KIND[r.kind] || r.kind}</span>
                    <span className="text-black/45">
                      {r.createdAt.toLocaleString("sl-SI", { dateStyle: "medium", timeStyle: "short" })} · {r.userName}
                    </span>
                    <span className="ml-auto font-semibold">
                      {r.status === "DONE" ? `AI vidnost ${r.score ?? 0} %` : r.status === "RUNNING" ? "teče …" : "napaka"}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <StaffNote customerId={c.id} sellerName={c.owner?.name || "prodajalca"} />

          {c.note && (
            <div className="card p-5">
              <div className="section-title mb-1.5">Opomba prodajalca</div>
              <p className="text-sm text-black/70 whitespace-pre-wrap">{c.note}</p>
            </div>
          )}

          <div className="card">
            <div className="px-5 py-4 border-b border-black/5 section-title">Zgodovina ({c.activities.length})</div>
            {c.activities.length === 0 ? (
              <div className="px-5 py-5 text-sm text-black/40">Še ni zapisov.</div>
            ) : (
              <div className="divide-y divide-black/5">
                {c.activities.map((a) => (
                  <div key={a.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-black/45">
                      <span className="font-semibold text-black/70">{ACTIVITY_TYPE_LABEL[a.type] || a.type}</span>
                      <span>{a.user?.name || "sistem"}</span>
                      <span title={a.createdAt.toLocaleString("sl-SI")}>{timeAgo(a.createdAt)}</span>
                    </div>
                    {a.body && <p className="mt-1 whitespace-pre-wrap text-black/75">{a.body}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="section-title mb-3">Podatki</div>
            <dl className="space-y-2 text-sm">
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-black/45 shrink-0">{k}</dt>
                    <dd className="text-right font-medium break-all">
                      {k === "Telefon" ? <a href={`tel:${v}`}>{v}</a> : k === "E-pošta" ? <a href={`mailto:${v}`}>{v}</a> : k === "Spletna stran" ? <a href={v!} target="_blank" rel="noreferrer" className="text-brand-600">{v!.replace(/^https?:\/\//, "")}</a> : v}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>

          <div className="card p-5">
            <div className="section-title mb-2">Zanima ga</div>
            {c.interests.length === 0 ? (
              <p className="text-sm text-black/40">Ni izbranih produktov.</p>
            ) : (
              c.interests.map((i) => (
                <div key={i.productId} className="flex items-center gap-2 text-sm py-0.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.product.color || "#4f46e5" }} />
                  {i.product.name}
                </div>
              ))
            )}
          </div>

          <div className="card p-5">
            <div className="section-title mb-2">Ponudbe</div>
            {c.quotes.length === 0 ? (
              <p className="text-sm text-black/40">Še ni ponudb.</p>
            ) : (
              c.quotes.map((q) => (
                <div key={q.id} className="flex items-center justify-between gap-2 text-sm py-1">
                  <span>
                    {q.number} · {formatMoney(computeQuoteBreakdown(q.items, q.discount, q.vatRate).annualNet)} / 1. leto
                  </span>
                  <Badge variant={q.status}>{QUOTE_STATUS_LABEL[q.status] || q.status}</Badge>
                </div>
              ))
            )}
          </div>

          <div className="card p-5">
            <div className="section-title mb-2">Poslana gradiva</div>
            {c.shares.length === 0 ? (
              <p className="text-sm text-black/40">Nič še ni poslano.</p>
            ) : (
              c.shares.map((s) => (
                <div key={s.id} className="text-sm py-1">
                  <div className="font-medium">{s.material.title}</div>
                  <div className="text-xs text-black/45">{s.views > 0 ? `odprto ${s.views}×` : `ni odprto · poslano ${timeAgo(s.createdAt)}`}</div>
                </div>
              ))
            )}
          </div>

          {c.geoClients.length > 0 && (
            <div className="card p-5">
              <div className="section-title mb-2">Izvedba</div>
              {c.geoClients.map((g) => (
                <Link key={g.id} href={`/izvedba/stranke/${g.id}`} className="block text-sm text-brand-600 hover:underline py-0.5">
                  {g.line} · {g.status}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
