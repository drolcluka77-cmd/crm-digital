import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/session";
import { getManagedSellerIds } from "@/lib/access";
import Badge from "@/components/Badge";
import { LEAD_STATUSES, LEAD_STATUS_LABEL } from "@/lib/constants";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

const when = (d: Date) => d.toLocaleString("sl-SI", { timeZone: "Europe/Ljubljana", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function TeamCustomersPage({ searchParams }: { searchParams: { seller?: string; status?: string; q?: string } }) {
  const user = await requireStaff();
  const sellerIds = await getManagedSellerIds(user);
  const seller = searchParams.seller && sellerIds.includes(searchParams.seller) ? searchParams.seller : null;
  const status = searchParams.status && (LEAD_STATUSES as readonly string[]).includes(searchParams.status) ? searchParams.status : null;
  const q = (searchParams.q || "").trim();

  const [sellers, meetings, customers] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: sellerIds } }, select: { id: true, name: true, active: true }, orderBy: { name: "asc" } }),
    prisma.customer.findMany({
      where: { ownerId: seller ? seller : { in: sellerIds }, demoAt: { gte: new Date(Date.now() - 12 * 3_600_000) } },
      orderBy: { demoAt: "asc" },
      take: 30,
      include: { owner: { select: { name: true } } },
    }),
    prisma.customer.findMany({
      where: {
        ownerId: seller ? seller : { in: sellerIds },
        ...(status ? { status } : {}),
        ...(q
          ? { OR: [{ company: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: { owner: { select: { name: true } }, _count: { select: { activities: true } } },
    }),
  ]);
  const mirrors = await prisma.aiMirrorRun.findMany({
    where: { customerId: { in: [...meetings, ...customers].map((c) => c.id) }, status: "DONE" },
    orderBy: { createdAt: "desc" },
    select: { customerId: true, score: true },
  });
  const score = new Map<string, number | null>();
  for (const m of mirrors) if (m.customerId && !score.has(m.customerId)) score.set(m.customerId, m.score);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Stranke ekipe</h1>
        <p className="text-black/50 text-sm mt-1">
          Stranke prodajalcev{user.role === "ADMIN" ? "" : " v tvoji ekipi"}. Odpri stranko za zgodovino, AI analizo in opombo prodajalcu. Stranka ostane prodajalčeva.
        </p>
      </div>

      <div className="card">
        <div className="px-5 py-4 border-b border-black/5 section-title">Dogovorjeni sestanki</div>
        {meetings.length === 0 ? (
          <div className="px-5 py-6 text-sm text-black/40">Ni prihajajočih sestankov.</div>
        ) : (
          <div className="divide-y divide-black/5">
            {meetings.map((c) => (
              <Link key={c.id} href={`/admin/customers/${c.id}`} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 hover:bg-sand-50">
                <span className="text-sm font-semibold tabular-nums w-40">{when(c.demoAt!)}</span>
                <span className="font-medium">{c.company || c.name}</span>
                <span className="text-sm text-black/45">
                  {c.city ? `${c.city} · ` : ""}
                  {c.owner?.name}
                </span>
                <span className="ml-auto flex items-center gap-4 text-sm">
                  {score.has(c.id) && <span className="text-brand-600">AI vidnost {score.get(c.id) ?? 0} %</span>}
                  {c.meetingUrl && <span className="text-emerald-700">🎥 Meet</span>}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <form className="flex flex-wrap gap-2 items-end">
        <input name="q" defaultValue={q} placeholder="Išči podjetje, ime, kraj" className="input max-w-xs" />
        <select name="seller" defaultValue={seller || ""} className="input max-w-[200px]">
          <option value="">Vsi prodajalci</option>
          {sellers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.active ? "" : " (neaktiven)"}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status || ""} className="input max-w-[200px]">
          <option value="">Vsi statusi</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAD_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button className="btn-secondary">Filtriraj</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-black/45">
            <tr className="border-b border-black/5">
              <th className="px-4 py-2.5 font-medium">Stranka</th>
              <th className="px-4 py-2.5 font-medium">Prodajalec</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">AI vidnost</th>
              <th className="px-4 py-2.5 font-medium">Zadnja sprememba</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5">
            {customers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-black/40">
                  Ni strank.
                </td>
              </tr>
            )}
            {customers.map((c) => (
              <tr key={c.id} className="hover:bg-sand-50">
                <td className="px-4 py-2.5">
                  <Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">
                    {c.company || c.name}
                  </Link>
                  {c.city && <span className="text-black/40"> · {c.city}</span>}
                </td>
                <td className="px-4 py-2.5 text-black/60">{c.owner?.name}</td>
                <td className="px-4 py-2.5">
                  <Badge variant={c.status}>{LEAD_STATUS_LABEL[c.status] || c.status}</Badge>
                </td>
                <td className="px-4 py-2.5 tabular-nums">{score.has(c.id) ? `${score.get(c.id) ?? 0} %` : "—"}</td>
                <td className="px-4 py-2.5 text-black/45">{timeAgo(c.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
