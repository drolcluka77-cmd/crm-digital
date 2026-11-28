import Link from "next/link";
import { requireGeoArea } from "@/lib/session";

export const dynamic = "force-dynamic";

const GUIDES = [
  {
    href: "/izvedba/navodila/google-profil",
    title: "Google profil podjetja",
    text: "Dostop prek agencije, prvi pregled, urejanje, objave, odgovori na ocene, mesečna kontrola in kaj narediti, ko gre kaj narobe.",
    who: "GEO asistent · Mr. Picked",
  },
];

export default async function GuidesPage() {
  await requireGeoArea();
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Navodila</h1>
      <p className="text-black/50 text-sm mt-1 mb-6">Postopki za delo s strankami. Ko nisi prepričan(a), najprej poglej sem, nato vprašaj administratorja.</p>
      <div className="space-y-3">
        {GUIDES.map((g) => (
          <Link key={g.href} href={g.href} className="card block p-5 hover:border-black/15 transition">
            <div className="text-xs text-black/45">{g.who}</div>
            <div className="text-lg font-semibold mt-0.5">{g.title}</div>
            <p className="text-sm text-black/60 mt-1">{g.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
