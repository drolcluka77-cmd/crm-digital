"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { claimProspect, lookupContact, rejectProspect, skipProspect, setMyLeadProducts, setMyLeadSegments } from "./actions";
import { useT } from "@/components/LocaleProvider";

type Lookup = {
  summary?: string | null;
  fit?: { productName: string | null; score: number | null; reason: string | null } | null;
  google?: { name?: string; address?: string; mapsUrl: string | null; rating: number | null; reviews: number | null; category: string | null } | null;
  emailsFound?: string[];
  phonesFound?: string[];
  sources?: string[];
  notes?: string[];
};

type P = {
  id: string;
  name: string;
  legalForm: string | null;
  soleTrader: boolean;
  address: string;
  town: string | null;
  regNumber: string;
  groupKey: string | null;
  groupName: string | null;
  color: string | null;
  segment: string | null;
  matchedKeyword: string | null;
  recommendedAt: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  activity: string | null;
  lookedUp: boolean;
  lookup: Lookup | null;
};

type Group = {
  key: string;
  name: string;
  color: string | null;
  productIds: string[];
  enabled: boolean;
  open: number;
  today: number;
  available: number;
  segments: { name: string; count: number }[];
  chosen: string[];
};

export default function ProspectList({
  prospects,
  groups,
  quota,
  expiryDays,
  lookupReady,
  attribution,
}: {
  prospects: P[];
  groups: Group[];
  quota: number;
  expiryDays: number;
  lookupReady: boolean;
  attribution: string;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { error?: string; success?: string }>>({});
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [tab, setTab] = useState<string>("ALL");
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<string[]>(groups.filter((g) => g.enabled).map((g) => g.key));
  const [prefMsg, setPrefMsg] = useState<string | null>(null);
  const shown = tab === "ALL" ? prospects : prospects.filter((p) => p.groupKey === tab);
  const active = groups.filter((g) => g.enabled);
  const current = groups.find((g) => g.key === tab);

  async function saveSegments(g: Group, segments: string[]) {
    setBusy("seg");
    const res = await setMyLeadSegments(g.key, segments);
    setBusy(null);
    if (res?.error) setPrefMsg(res.error);
    router.refresh();
  }

  async function savePrefs() {
    setBusy("prefs");
    const ids = groups.filter((g) => chosen.includes(g.key)).flatMap((g) => g.productIds);
    const res = await setMyLeadProducts(ids);
    setBusy(null);
    if (res?.error) setPrefMsg(res.error);
    else {
      setPrefMsg(null);
      setChoosing(false);
      setTab("ALL");
    }
    router.refresh();
  }

  async function run(id: string, kind: string, fn: () => Promise<any>) {
    setBusy(id + kind);
    const res = await fn();
    setBusy(null);
    setMsg((m) => ({ ...m, [id]: res || {} }));
    if (res?.customerId) {
      router.push(`/crm/customers/${res.customerId}`);
      return;
    }
    router.refresh();
  }

  const google = (p: P) => `https://www.google.com/search?q=${encodeURIComponent([p.name, p.town].filter(Boolean).join(" "))}`;
  const maps = (p: P) => `https://www.google.com/maps/search/${encodeURIComponent([p.name, p.address].filter(Boolean).join(", "))}`;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t("Recommended leads")}</h1>
        <p className="text-black/50 text-sm mt-1">
          {t("New companies from the Slovenian Business Register picked for your products — up to ")}{quota}{t(" a day for each product. Find the contact, then claim the ones worth calling. Unclaimed leads go to another seller after")}{" "}
          {expiryDays}{t(" days.")}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button onClick={() => setTab("ALL")} className={tab === "ALL" ? "chip-active" : "chip"}>
          {t("All ")}<span className="ml-1.5 opacity-60">{prospects.length}</span>
        </button>
        {active.map((g) => (
          <button key={g.key} onClick={() => setTab(g.key)} className={tab === g.key ? "chip-active" : "chip"}>
            {g.name} <span className="ml-1.5 opacity-60">{g.open}</span>
          </button>
        ))}
        <button className="text-sm text-brand-700 hover:underline ml-1" onClick={() => setChoosing((v) => !v)}>
          {choosing ? t("Close") : t("Choose products…")}
        </button>
      </div>

      {choosing && (
        <div className="card p-4 mb-5">
          <div className="text-sm font-medium mb-2">{t("Which products do you want leads for?")}</div>
          <div className="grid sm:grid-cols-2 gap-1.5">
            {groups.map((g) => (
              <label key={g.key} className="text-sm flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={chosen.includes(g.key)}
                  onChange={(e) => setChosen((c) => (e.target.checked ? [...c, g.key] : c.filter((x) => x !== g.key)))}
                />
                {g.name}
                <span className="text-xs text-black/40">{g.available > 0 ? `${g.available} available` : t("no leads yet")}</span>
              </label>
            ))}
          </div>
          {prefMsg && <div className="error-box mt-3">{prefMsg}</div>}
          <button className="btn-primary mt-3 py-1.5" disabled={busy === "prefs"} onClick={savePrefs}>
            {busy === "prefs" ? t("Saving…") : t("Save")}
          </button>
        </div>
      )}

      {current && current.segments.length > 1 && (
        <div className="card p-4 mb-5">
          <div className="text-sm font-medium">{t("Industries")}</div>
          <div className="text-xs text-black/45 mb-2.5">
            {t("Pick the industries you want to call this week, so you know which examples to give. No selection = all industries.")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              className={current.chosen.length === 0 ? "chip-active" : "chip"}
              disabled={busy === "seg"}
              onClick={() => saveSegments(current, [])}
            >
              {t("All industries")}
            </button>
            {current.segments.map((s) => {
              const on = current.chosen.includes(s.name);
              return (
                <button
                  key={s.name}
                  className={on ? "chip-active" : "chip"}
                  disabled={busy === "seg"}
                  onClick={() =>
                    saveSegments(current, on ? current.chosen.filter((x) => x !== s.name) : [...current.chosen, s.name])
                  }
                >
                  {s.name} <span className="ml-1.5 opacity-60">{s.count}</span>
                </button>
              );
            })}
          </div>
          {busy === "seg" && <div className="text-xs text-black/45 mt-2">{t("Updating your leads…")}</div>}
        </div>
      )}

      {shown.length === 0 && (
        <div className="card p-10 text-center text-sm text-black/40">
          {tab !== "ALL" && (current?.available || 0) === 0
            ? t("No leads for this product yet — your manager can add keywords for it in Lead finder.")
            : (tab === "ALL" ? active : current ? [current] : []).length > 0 &&
                (tab === "ALL" ? active : [current!]).every((g) => g.today >= quota || g.available === 0)
              ? `${t("You've had all of today's new leads")} (${quota} ${t("per product per day")}). ${t("New ones arrive tomorrow — or ask your manager for a higher daily limit.")}`
              : t("No recommended leads right now. New ones arrive every day.")}
        </div>
      )}

      <div className="space-y-4">
        {shown.map((p) => {
          const m = msg[p.id];
          const l = p.lookup;
          // Find the contact first; only then is Claim the main action.
          const needsLookup = lookupReady && !p.lookedUp && !p.phone && !p.email;
          return (
            <div key={p.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-[15px] leading-snug">{p.name}</div>
                  <div className="text-xs text-black/45 mt-0.5">
                    {[p.legalForm, p.address, `mat. št. ${p.regNumber}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {p.groupName && (
                  <span
                    className="text-xs font-medium rounded-full px-2.5 py-1 shrink-0"
                    style={{ background: (p.color || "#4f46e5") + "1a", color: p.color || "#4f46e5" }}
                    title={p.matchedKeyword ? `Matched “${p.matchedKeyword}” in the name` : undefined}
                  >
                    {p.groupName}
                    {p.segment ? ` · ${p.segment}` : ""}
                  </span>
                )}
              </div>

              {p.soleTrader && (
                <div className="mt-3 text-xs rounded-lg bg-amber-50 text-amber-800 px-3 py-2">
                  {t("Samostojni podjetnik (fizična oseba): pokličite ga, promocijske e-pošte pa ne pošiljajte brez soglasja.")}
                </div>
              )}

              {(p.lookedUp || p.phone || p.email || p.website) && (
                <div className="mt-4 grid sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-black/40">{t("Phone")}</div>
                    {p.phone ? <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="font-medium text-brand-700">{p.phone}</a> : <span className="text-black/35">—</span>}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wide text-black/40">{t("E-mail")}</div>
                    <div className="truncate">{p.email || <span className="text-black/35">—</span>}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wide text-black/40">{t("Website")}</div>
                    {p.website ? (
                      <a href={p.website} target="_blank" rel="noreferrer" className="truncate block text-brand-700 hover:underline">
                        {p.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                      </a>
                    ) : (
                      <span className="text-black/35">—</span>
                    )}
                  </div>
                </div>
              )}

              {l && (
                <div className="mt-3 text-sm space-y-1.5">
                  {p.activity && <div><span className="text-black/45">{t("Dejavnost:")}</span> {p.activity}</div>}
                  {l.summary && <div className="text-black/70">{l.summary}</div>}
                  {l.fit?.productName && (
                    <div className="text-black/70">
                      <span className="text-black/45">{t("Best fit:")}</span> {l.fit.productName}
                      {l.fit.score != null ? ` (${l.fit.score}/100)` : ""}
                      {l.fit.reason ? ` — ${l.fit.reason}` : ""}
                    </div>
                  )}
                  {l.google?.name && (
                    <div className="text-black/55 text-xs">
                      {t("Google profile: ")}
                      <b className="text-black/70">{l.google.name}</b>
                      {l.google.address ? ` · ${l.google.address}` : ""}
                    </div>
                  )}
                  {l.google?.rating != null && (
                    <div className="text-black/55 text-xs">
                      {t("Google: ")}{l.google.rating}★ · {l.google.reviews ?? 0}{t(" reviews")}{l.google.category ? ` · ${l.google.category}` : ""}
                    </div>
                  )}
                  {(l.emailsFound?.length || 0) > 1 && (
                    <div className="text-xs text-black/55">{t("Other e-mails on the site: ")}{l.emailsFound!.filter((e) => e !== p.email).join(", ")}</div>
                  )}
                  {(l.sources?.length || 0) > 0 && (
                    <div className="text-xs text-black/45 flex flex-wrap gap-x-2">
                      {t("Sources:")}
                      {l.sources!.map((s) => (
                        <a key={s} href={s} target="_blank" rel="noreferrer" className="underline truncate max-w-[220px]">
                          {s.replace(/^https?:\/\/(www\.)?/, "")}
                        </a>
                      ))}
                    </div>
                  )}
                  {(l.notes?.length || 0) > 0 && <div className="text-xs text-black/40">{l.notes!.join(" ")}</div>}
                </div>
              )}

              {m?.error && <div className="error-box mt-3">{t(m.error)}</div>}
              {m?.success && <div className="success-box mt-3">{t(m.success)}</div>}

              {rejecting === p.id ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input className="input flex-1 min-w-[200px]" placeholder={t("Why? (optional)")} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button className="btn-secondary py-1.5" onClick={() => run(p.id, "reject", () => rejectProspect(p.id, reason, false)).then(() => setRejecting(null))}>
                    {t("Not a fit")}
                  </button>
                  <button className="btn-secondary py-1.5 text-rose-700" onClick={() => run(p.id, "reject", () => rejectProspect(p.id, reason, true)).then(() => setRejecting(null))}>
                    {t("Do not contact")}
                  </button>
                  <button className="text-sm text-black/45 px-2" onClick={() => setRejecting(null)}>{t("Cancel")}</button>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {lookupReady && (
                    <button
                      className={`${needsLookup ? "btn-primary" : "btn-secondary"} py-1.5`}
                      disabled={!!busy}
                      onClick={() => run(p.id, "lookup", () => lookupContact(p.id))}
                    >
                      {busy === p.id + "lookup" ? t("Searching…") : p.lookedUp ? t("Search again") : t("Find contact")}
                    </button>
                  )}
                  <a className="btn-secondary py-1.5" href={google(p)} target="_blank" rel="noreferrer">{t("Google")}</a>
                  <a className="btn-secondary py-1.5" href={maps(p)} target="_blank" rel="noreferrer">{t("Maps")}</a>
                  <button
                    className={`${needsLookup ? "btn-secondary" : "btn-primary"} py-1.5`}
                    disabled={!!busy}
                    title={needsLookup ? t("Find the contact first, so the customer is saved with a phone and e-mail.") : undefined}
                    onClick={() => run(p.id, "claim", () => claimProspect(p.id))}
                  >
                    {busy === p.id + "claim" ? t("Claiming…") : t("Claim")}
                  </button>
                  <span className="flex-1" />
                  <button className="text-sm text-black/45 hover:text-black/70 px-1" disabled={!!busy} onClick={() => run(p.id, "skip", () => skipProspect(p.id))}>
                    {t("Not for me")}
                  </button>
                  <button className="text-sm text-black/45 hover:text-black/70 px-1" onClick={() => { setReason(""); setRejecting(p.id); }}>
                    {t("Remove…")}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-black/35 mt-6">
        {attribution}{t(". Claimed leads appear under ")}<Link href="/crm/customers?stage=NEW" className="underline">{t("Customers")}</Link>.
      </p>
    </div>
  );
}
