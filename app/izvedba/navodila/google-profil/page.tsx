import Link from "next/link";
import type { ReactNode } from "react";
import { requireGeoArea } from "@/lib/session";
import { GBP_AGENCY } from "@/lib/geo-labels";

export const dynamic = "force-dynamic";

const SECTIONS = [
  ["pravila", "Zlata pravila"],
  ["tvoj-dostop", "Tvoj dostop (enkrat)"],
  ["dostop", "Dostop do profila nove stranke"],
  ["pregled", "Prvi pregled profila"],
  ["urejanje", "Urejanje profila"],
  ["fotografije", "Fotografije"],
  ["objave", "Google objave"],
  ["ocene", "Ocene in odgovori"],
  ["mesecno", "Mesečna kontrola"],
  ["nikoli", "Česa nikoli ne narediš"],
  ["tezave", "Ko gre kaj narobe"],
  ["admin", "Za administratorja"],
] as const;

function Section({ id, n, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card p-5 sm:p-6 scroll-mt-6">
      <div className="flex items-baseline gap-3">
        <span className="text-xs font-semibold text-black/35 tabular-nums">{String(n).padStart(2, "0")}</span>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      </div>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-black/75">{children}</div>
    </section>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full bg-black text-white text-[11px] font-semibold grid place-items-center">{i + 1}</span>
          <span>{it}</span>
        </li>
      ))}
    </ol>
  );
}

function Checks({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-black/40" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function Note({ tone = "info", title, children }: { tone?: "info" | "warn" | "stop"; title?: string; children: ReactNode }) {
  const cls =
    tone === "stop"
      ? "border-red-200 bg-red-50/70"
      : tone === "warn"
        ? "border-amber-200 bg-amber-50/70"
        : "border-black/10 bg-sand-50";
  return (
    <div className={`rounded-xl border px-4 py-3 ${cls}`}>
      {title && <div className="font-semibold text-black/85 mb-1">{title}</div>}
      <div className="text-black/70">{children}</div>
    </div>
  );
}

const B = ({ children }: { children: ReactNode }) => <span className="font-semibold text-black/85">{children}</span>;
const Ui = ({ children }: { children: ReactNode }) => (
  <span className="rounded bg-black/[.06] px-1.5 py-0.5 text-[13px] font-medium text-black/80 whitespace-nowrap">{children}</span>
);

export default async function GoogleProfileGuide() {
  await requireGeoArea();
  const g = GBP_AGENCY;
  return (
    <div className="max-w-3xl">
      <Link href="/izvedba/navodila" className="text-sm text-black/45 hover:text-black/70">
        ← Navodila
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight mt-2">Google profil podjetja</h1>
      <p className="text-black/55 text-sm mt-1">
        Kako kot GEO asistent dobiš dostop do profila stranke in ga urejaš. Vse delo poteka v Googlovem{" "}
        <a href="https://business.google.com" target="_blank" rel="noreferrer" className="underline">
          Upravitelju profila podjetja
        </a>{" "}
        s tvojim Google računom, v CRM pa beležiš, kaj si naredil(a).
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <div className="text-xs text-black/45">ID skupine za stranke</div>
          <div className="text-xl font-semibold tabular-nums mt-0.5">{g.groupId}</div>
          <div className="text-xs text-black/45 mt-0.5">{g.groupName}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-black/45">Organizacija</div>
          <div className="text-xl font-semibold mt-0.5">{g.orgName}</div>
          <div className="text-xs text-black/45 mt-0.5">uporabniška skupina »{g.userGroup}«</div>
        </div>
        <a href={g.clientPdf} target="_blank" className="card p-4 hover:border-black/15 transition">
          <div className="text-xs text-black/45">Navodilo za stranko (PDF)</div>
          <div className="text-base font-semibold mt-0.5">Kako nas dodate kot upravitelja ↗</div>
          <div className="text-xs text-black/45 mt-0.5">pošlji ga stranki po e-pošti</div>
        </a>
      </div>

      <nav className="card mt-4 p-4">
        <div className="text-xs font-semibold text-black/45 mb-2">Vsebina</div>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
          {SECTIONS.map(([id, t], i) => (
            <a key={id} href={`#${id}`} className="text-black/70 hover:text-black">
              <span className="text-black/35 tabular-nums mr-2">{String(i + 1).padStart(2, "0")}</span>
              {t}
            </a>
          ))}
        </div>
      </nav>

      <div className="mt-4 space-y-4">
        <Section id="pravila" n={1} title="Zlata pravila">
          <Checks
            items={[
              <>
                <B>Kartica podjetja v CRM je vir resnice.</B> Na Google vpišeš samo, kar je v kartici. Če se podatek razlikuje, najprej popravi
                kartico (s stranko), šele nato Google.
              </>,
              <>
                <B>Gesel ne sprejemamo.</B> Dostop dobimo samo prek naše agencijske skupine. Če ti stranka pošlje geslo, ga ne uporabi in ji
                pošlji navodilo.
              </>,
              <>
                <B>Večje spremembe potrdi stranka.</B> Ime, primarna kategorija, naslov, telefon in spletna stran: naloga gre v{" "}
                <Ui>Čaka potrditev</Ui>, spremembo vneseš po potrditvi.
              </>,
              <>
                <B>Ena sprememba ključnega podatka naenkrat.</B> Več hkratnih sprememb imena, naslova in kategorije lahko sproži ponovno
                preverjanje ali začasno skritje profila.
              </>,
              <>
                <B>Vse zabeležiš.</B> Pri nalogi v CRM napiši, kaj si spremenil(a) in kdaj. Google ne pokaže, kdo od nas je kaj naredil, CRM pa.
              </>,
            ]}
          />
        </Section>

        <Section id="tvoj-dostop" n={2} title="Tvoj dostop (enkrat)">
          <Steps
            items={[
              <>
                Uporabljaš <B>svoj Google račun</B> (najbolje ločen službeni Gmail). Ta račun ne sme sam biti lastnik ali upravitelj nobenega
                Google profila, sicer te Google ne more dodati v skupino.
              </>,
              <>Administratorju sporoči naslov računa. Doda te v uporabniško skupino »{g.userGroup}«.</>,
              <>Na ta naslov dobiš Googlovo povabilo. Sprejmi ga.</>,
              <>
                Odpri <Ui>business.google.com</Ui>. Zgoraj levo izberi organizacijo <B>{g.orgName}</B>, nato <Ui>Podjetja</Ui> in skupino{" "}
                <B>{g.groupName}</B>. Tu so vse stranke, do katerih imamo dostop.
              </>,
            ]}
          />
          <Note tone="warn">
            Ne prijavljaj se z računom {g.orgEmail}. To je račun lastnika agencije in ga uporablja samo administrator.
          </Note>
        </Section>

        <Section id="dostop" n={3} title="Dostop do profila nove stranke">
          <p>Naloga »Zahtevaj dostope« pride ob uvodnem klicu. Za Google profil imaš dve poti:</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <Note title="A · Stranka nas doda (priporočeno)">
              Stranki pošlji{" "}
              <a href={g.clientPdf} target="_blank" className="underline">
                PDF navodilo
              </a>
              . V profilu odpre <Ui>Osebe in dostop</Ui> → <Ui>Dodaj</Ui>, vpiše ID <B>{g.groupId}</B> in izbere vlogo <B>Upravitelj</B>.
              Povabilo se pokaže v <Ui>Upravljanje povabil</Ui>.
            </Note>
            <Note title="B · Mi pošljemo prošnjo">
              V Upravitelju profila podjetja: <Ui>Upravljanje povabil</Ui> → <Ui>Zahtevaj dostop</Ui> → poišči podjetje → izberi skupino{" "}
              <B>{g.groupName}</B> → <Ui>Nadaljuj</Ui>. Stranka dobi e-pošto in klikne Odobri. Če te možnosti ne vidiš, prošnjo pošlje
              administrator.
            </Note>
          </div>
          <p>Ko je dostop urejen:</p>
          <Steps
            items={[
              <>
                Preveri, da je stranka v skupini <B>{g.groupName}</B> in da lahko odpreš njen profil.
              </>,
              <>
                V CRM: stranka → zavihek <Ui>Dostopi</Ui> → Google profil: status <B>Odobreno</B>, način »agencijska skupina {g.groupId}«.
              </>,
              <>Zaključi nalogo. Stranka samodejno preide v fazo Izhodišče.</>,
            ]}
          />
          <Note tone="warn" title="Posebni primeri, obvesti administratorja">
            Stranka profila nima, profil ni preverjen, obstajata dva profila za isto podjetje, stranka ne ve, s katerim računom je lastnik, ali je
            lastnik nekdo drug (prejšnja agencija, bivši zaposleni). Novega profila ne ustvarjaj sam(a).
          </Note>
        </Section>

        <Section id="pregled" n={4} title="Prvi pregled profila">
          <p>
            Naloga »Pregled Google profila in podatkov na drugih platformah«. Odpri profil in kartico v CRM drugo ob drugi. Vsako razliko zapiši
            pri nalogi.
          </p>
          <Checks
            items={[
              <>
                <B>Ime:</B> točno tako, kot ga podjetje uporablja na tabli in računih, brez dodanih ključnih besed in kraja.
              </>,
              <>
                <B>Kategorije:</B> primarna je najpomembnejša za iskanje; dodatne samo, če podjetje to res dela.
              </>,
              <>
                <B>Naslov ali območje storitev:</B> enak kot na spletni strani in v nogi strani; pri storitvah na terenu (npr. vodovodar) je lahko
                naslov skrit in nastavljeno območje.
              </>,
              <>
                <B>Telefon in spletna stran:</B> delujeta, spletna stran z https.
              </>,
              <>
                <B>Delovni čas:</B> redni in posebni (prazniki, dopust).
              </>,
              <>
                <B>Opis</B> (do 750 znakov): kaj, za koga, kje, po čem se razlikuje. Brez povezav, brez cen in brez velikih tiskanih črk.
              </>,
              <>
                <B>Storitve oz. meni, izdelki, atributi</B> (npr. dostop za invalide, plačilo s kartico, rezervacije).
              </>,
              <>
                <B>Fotografije:</B> logotip, naslovna, zunanjost, notranjost, ekipa, izdelki; vsaj 10.
              </>,
              <>
                <B>Googlove posodobitve</B> ali predlagane spremembe drugih uporabnikov, ki čakajo na pregled.
              </>,
              <>
                <B>Podvojeni profili</B> istega podjetja na Zemljevidih.
              </>,
            ]}
          />
        </Section>

        <Section id="urejanje" n={5} title="Urejanje profila">
          <Steps
            items={[
              <>
                Spremembe pripravi v <B>kartici</B> v CRM. Ko jih stranka potrdi, se iz kartice ustvarijo naloge za posodobitev.
              </>,
              <>
                V Upravitelju profila podjetja odpri stranko in klikni <Ui>Uredi profil</Ui>. Vnesi podatek točno kot v kartici.
              </>,
              <>
                Ime, primarno kategorijo, naslov, telefon ali spletno stran spremeni šele po potrditvi stranke (naloga <Ui>Čaka potrditev</Ui>) in
                po eno naenkrat.
              </>,
              <>
                Google spremembo pregleda. Lahko je vidna takoj ali šele čez nekaj dni. Status vidiš pri profilu.
              </>,
              <>
                Pri nalogi zapiši, kaj si spremenil(a). Ko je sprememba objavljena, nalogo zaključi.
              </>,
            ]}
          />
          <Note>
            Če Google spremembo zavrne ali jo sam vrne na staro, ne vnašaj je znova in znova. Zapiši pri nalogi in obvesti administratorja.
          </Note>
        </Section>

        <Section id="fotografije" n={6} title="Fotografije">
          <Checks
            items={[
              <>Samo prave fotografije podjetja, ki jih je dala stranka ali smo jih posneli mi. Brez fotografij z interneta in brez stock slik.</>,
              <>Ostre, dobro osvetljene, brez napisov, logotipov čez sliko in filtrov. JPG ali PNG, vsaj 720 × 720 px.</>,
              <>Logotip in naslovna fotografija naj bosta urejena najprej, nato vsak mesec vsaj nekaj novih (sezona, novi izdelki, ekipa).</>,
              <>Neprimerne fotografije, ki jih dodajo drugi uporabniki, prijavi Googlu; izbrisati jih ne moremo.</>,
            ]}
          />
        </Section>

        <Section id="objave" n={7} title="Google objave">
          <p>Paketi imajo 4 objave na mesec (naloge »Objava na Google profilu 1/4 … 4/4«, vsaka čaka potrditev).</p>
          <Steps
            items={[
              <>
                Na začetku meseca pripravi načrt 4 tem (novost, ponudba, dogodek, nasvet). Teme vzemi iz kartice, AI vprašanj in sezone.
              </>,
              <>
                Besedilo: 80–250 besed, prvi stavek pove bistvo, naravno vključi storitev in kraj. Ena lastna fotografija in gumb (npr. Pokliči,
                Rezerviraj, Več o tem).
              </>,
              <>
                Brez telefonske številke v besedilu (Google take objave zavrača), brez pretiravanja in obljub, ki jih podjetje ne izpolni.
              </>,
              <>
                Osnutek prilepi v nalogo in jo pošlji v <Ui>Čaka potrditev</Ui>. Po potrditvi objavi: profil → <Ui>Dodaj objavo</Ui>.
              </>,
              <>Pri nalogi dodaj povezavo do objave in zaključi.</>,
            ]}
          />
        </Section>

        <Section id="ocene" n={8} title="Ocene in odgovori">
          <Checks
            items={[
              <>
                <B>Na vsako oceno odgovori v 2 delovnih dneh</B>, tudi na tiste brez besedila.
              </>,
              <>
                <B>Pozitivne:</B> zahvala, nekaj osebnega iz ocene, naravno omeni storitev. Ne kopiraj istega odgovora.
              </>,
              <>
                <B>Negativne:</B> mirno, brez prepira in brez osebnih podatkov gosta. Zahvala, opravičilo za izkušnjo, ponudba rešitve (»pišite
                nam na …«). Odgovor najprej pošlji stranki v potrditev.
              </>,
              <>
                <B>Resne zadeve</B> (zdravje, grožnje, pravni spori, mediji): ne odgovarjaj, takoj obvesti administratorja in stranko.
              </>,
              <>
                <B>Lažne ali žaljive ocene</B> prijavi Googlu (pri oceni <Ui>Prijavi</Ui>). Izbrisati jih ne moremo.
              </>,
            ]}
          />
          <Note tone="stop" title="Prepovedano (Google lahko profil kaznuje)">
            Pisanje ocen za stranko ali od zaposlenih, kupovanje ocen, nagrade ali popusti za oceno, prošnje za oceno samo zadovoljnim gostom in
            prošnje, naj kdo spremeni ali izbriše oceno v zameno za kaj.
          </Note>
        </Section>

        <Section id="mesecno" n={9} title="Mesečna kontrola">
          <p>Naloga »Kontrola profila« (okoli 25. v mesecu):</p>
          <Checks
            items={[
              <>Googlove posodobitve in predlagane spremembe drugih uporabnikov: sprejmi samo pravilne, napačne zavrni.</>,
              <>Posebni delovni čas za praznike in dopust v naslednjem mesecu.</>,
              <>Nove fotografije drugih uporabnikov, neprimerne prijavi.</>,
              <>Neodgovorjene ocene.</>,
              <>Če ima profil razdelek z vprašanji in odgovori, preveri nova vprašanja in odgovori v imenu podjetja.</>,
              <>Ali so vse 4 objave meseca objavljene.</>,
              <>Ali se kartica v CRM in profil še ujemata.</>,
            ]}
          />
          <p>Ugotovitve zapiši pri nalogi. Uporabiš jih v mesečnem poročilu.</p>
        </Section>

        <Section id="nikoli" n={10} title="Česa nikoli ne narediš">
          <Note tone="stop">
            <Checks
              items={[
                <>Ne zahtevaš ali uporabljaš gesla stranke.</>,
                <>Ne sprejmeš vloge lastnika in ne prenašaš lastništva profila.</>,
                <>Ne dodajaš ključnih besed ali kraja v ime podjetja.</>,
                <>Ne ustvarjaš novega profila, ne brišeš profila in ga ne označiš kot začasno ali trajno zaprtega brez potrditve administratorja.</>,
                <>Ne odstranjuješ drugih uporabnikov s profila stranke.</>,
                <>Ne vpisuješ naslova, kjer podjetje ne posluje (virtualne pisarne, poštni predali).</>,
                <>Ne pišeš ocen in ne odgovarjaš v imenu stranke na nič, česar ni potrdila, ko gre za obljube, cene ali spore.</>,
              ]}
            />
          </Note>
        </Section>

        <Section id="tezave" n={11} title="Ko gre kaj narobe">
          <div className="space-y-2">
            {[
              [
                "Profil je suspendiran ali onemogočen",
                "Ne ustvarjaj novega profila in ne spreminjaj podatkov. Obvesti administratorja; pritožbo Googlu pripravi on s stranko.",
              ],
              [
                "Google zahteva ponovno preverjanje (npr. video)",
                "Preverjanje opravi stranka, ker je lastnik in je na lokaciji. Pomagaš ji z navodili, naloga gre v Čaka stranko.",
              ],
              [
                "Stranke ne vidiš v skupini",
                "Preveri Upravljanje povabil (morda povabilo še čaka) in ali je stranka vpisala pravi ID. Po potrebi pošlji prošnjo (pot B).",
              ],
              ["Sprememba ni vidna po 3 dneh", "Preveri status pri profilu. Če je zavrnjena, zapiši razlog pri nalogi in obvesti administratorja."],
              ["Stranka želi, da spremenimo nekaj, kar ni res", "Ne spremeniš. Pojasni, da Google kaznuje netočne podatke, in obvesti administratorja."],
            ].map(([q, a]) => (
              <div key={q} className="rounded-xl border border-black/10 px-4 py-3">
                <div className="font-semibold text-black/85">{q}</div>
                <div className="text-black/65 mt-0.5">{a}</div>
              </div>
            ))}
          </div>
        </Section>

        <Section id="admin" n={12} title="Za administratorja">
          <Checks
            items={[
              <>
                Agencija: organizacija <B>{g.orgName}</B> na računu {g.orgEmail} (glavni lastnik). Skupina strank <B>{g.groupName}</B>, ID{" "}
                {g.groupId}.
              </>,
              <>
                Nov asistent: <Ui>Upravljanje uporabnikov</Ui> → uporabniška skupina »{g.userGroup}« → <Ui>Upravljaj</Ui> →{" "}
                <Ui>Dodaj uporabnike</Ui> → e-naslov asistenta. Skupina ima vlogo Skrbnik (upravitelj) na skupini strank.
              </>,
              <>Ko asistent odide: odstrani ga iz uporabniške skupine. Stranke ne naredijo nič.</>,
              <>
                Povabila strank sprejmeš v <Ui>Upravljanje povabil</Ui>, če jih asistent ne vidi.
              </>,
            ]}
          />
        </Section>
      </div>
    </div>
  );
}
