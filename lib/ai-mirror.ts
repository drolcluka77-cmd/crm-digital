import { prisma } from "@/lib/prisma";

/**
 * AI Mirror — what ChatGPT and Gemini tell customers about a local business.
 *
 *   QUICK — during a call: 3 questions × 2 engines (≈ 20–40 s, ≈ 0,03–0,06 €).
 *   FULL  — before a meeting: 8 discovery questions written for the business (+ brand and facts) × 2 engines,
 *           plus a fact check and talking points (≈ 1 min, ≈ 0,10–0,20 €).
 *   DEEP  — Mr. Picked measurement for paying clients: 28 discovery questions in 6 languages + brand + facts,
 *           × 3 engines (ChatGPT, Gemini, and Perplexity with PERPLEXITY_API_KEY or else Claude with ANTHROPIC_API_KEY);
 *           runs in the background (≈ 3–5 min, ≈ 0,5–1 €). The first run's questions are reused every month.
 *
 * Both engines answer with live web search (ChatGPT web search, Gemini grounding with Google Search),
 * because that is what people see today. A cheap model without search then reads the answers and lists
 * competitors, wrong facts and a summary.
 *
 * Variables: OPENAI_API_KEY, GEMINI_API_KEY (either alone works). Optional: AI_MIRROR_OPENAI_MODEL
 * (default gpt-4.1-mini), AI_MIRROR_GEMINI_MODEL (default gemini-2.5-flash), AI_MIRROR_MONTHLY_LIMIT_EUR
 * (default 25), AI_MIRROR_DAILY_QUICK (default 30 per person), AI_MIRROR_DAILY_FULL (default 6 per person).
 */

export type MirrorKind = "QUICK" | "FULL" | "DEEP";
export type MirrorEngine = "chatgpt" | "gemini" | "perplexity" | "claude";
export type MirrorQueryKind = "discovery" | "brand" | "facts";
/** lang: ISO code of the question; intent: what kind of customer need it represents (for reports). */
export type MirrorQuery = { q: string; kind: MirrorQueryKind; lang?: string; intent?: string };

export const ENGINE_LABEL: Record<string, string> = { chatgpt: "ChatGPT", gemini: "Gemini", perplexity: "Perplexity", claude: "Claude" };
export const KIND_LABEL: Record<string, string> = { QUICK: "Hiter pregled", FULL: "Celovita analiza", DEEP: "Polna meritev" };
export const engineList = (engines: string[]) => {
  const n = engines.map((e) => ENGINE_LABEL[e] || e);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} in ${n[n.length - 1]}` : n[0] || "";
};

export type MirrorAnswer = {
  engine: MirrorEngine;
  q: string;
  kind: MirrorQueryKind;
  text: string;
  sources: { url: string; title?: string }[];
  mentioned: boolean;
  position: number | null; // place in the answer's list, when the answer is a list
  siteCited: boolean;
  lang?: string;
  intent?: string;
  error?: string;
};

export type MirrorSummary = {
  competitors: { name: string; mentions: number }[];
  brand: Partial<Record<MirrorEngine, "known" | "unknown" | "wrong">>;
  wrongFacts: string[];
  summary: string;
  talkingPoints: string[];
};

export type MirrorInput = {
  kind: MirrorKind;
  company: string;
  city: string;
  category: string; // what people search for, e.g. "picerija", "avtoservis"
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  extraQueries?: string[];
  customerId?: string | null;
  geoClientId?: string | null;
  /** What we know about the business (from the company card): helps write realistic customer questions. */
  context?: MirrorContext;
};

export type MirrorContext = {
  services?: string[];
  description?: string;
  extraCategories?: string;
  area?: string;
  specialties?: string;
  priceRange?: string;
  audience?: string;
  competitors?: string[];
  keySearches?: string[];
};

// Models get retired; when the configured one is gone we pick the newest small one the account offers.
let openaiPicked: string | null = null;
let geminiPicked: string | null = null;
let openaiLookup: Promise<string | null> | null = null;
let geminiLookup: Promise<string | null> | null = null;
const OPENAI_MODEL = () => openaiPicked || process.env.AI_MIRROR_OPENAI_MODEL || "gpt-4.1-mini";
const GEMINI_MODEL = () => geminiPicked || process.env.AI_MIRROR_GEMINI_MODEL || "gemini-2.5-flash";
const EXTRACT_MODEL = () => process.env.AI_MIRROR_EXTRACT_MODEL || OPENAI_MODEL();

const ver = (id: string) => (id.match(/(\d+(?:\.\d+)?)/)?.[1] ? Number(id.match(/(\d+(?:\.\d+)?)/)![1]) : 0);

async function newestOpenAIMini(): Promise<string | null> {
  const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  const ids: string[] = ((await r.json()).data || []).map((m: any) => m.id);
  const minis = ids.filter((id) => /^gpt-\d+(\.\d+)?-mini$/.test(id)).sort((a, b) => ver(b) - ver(a));
  return minis[0] || null;
}

async function newestGeminiFlash(): Promise<string | null> {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY! },
    cache: "no-store",
  }).catch(() => null);
  if (!r?.ok) return null;
  const names: string[] = ((await r.json()).models || [])
    .filter((m: any) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m: any) => String(m.name).replace(/^models\//, ""));
  const flashes = names.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => ver(b) - ver(a));
  return flashes[0] || null;
}

// Rough prices in EUR (≈ USD) — only for the budget guard and the cost shown on each run.
const PRICE = {
  openaiSearchCall: 0.01,
  openaiIn: 0.4 / 1e6,
  openaiOut: 1.6 / 1e6,
  geminiSearchCall: 0.0, // grounding is free up to the daily free allowance; set AI_MIRROR_GEMINI_CALL_EUR if you pay per call
  geminiIn: 0.3 / 1e6,
  geminiOut: 2.5 / 1e6,
};
const geminiCallEur = () => Number(process.env.AI_MIRROR_GEMINI_CALL_EUR || PRICE.geminiSearchCall) || 0;

/** QUICK and FULL ask ChatGPT and Gemini; DEEP (paid clients) adds a third assistant: Perplexity, else Claude. */
export function mirrorEngines(kind: MirrorKind = "FULL"): MirrorEngine[] {
  const e: MirrorEngine[] = [];
  if (process.env.OPENAI_API_KEY) e.push("chatgpt");
  if (process.env.GEMINI_API_KEY) e.push("gemini");
  if (kind === "DEEP") {
    if (process.env.PERPLEXITY_API_KEY) e.push("perplexity");
    // Claude only when explicitly allowed: the Anthropic key is meant for Lead finder.
    else if (process.env.ANTHROPIC_API_KEY && process.env.AI_MIRROR_USE_CLAUDE === "1") e.push("claude");
  }
  return e;
}

/** Languages of a DEEP measurement (the site promises 6) and how many discovery questions each gets (28 in total). */
export const DEEP_LANGS: { code: string; name: string; n: number }[] = [
  { code: "sl", name: "slovenščina", n: 16 },
  { code: "en", name: "angleščina", n: 4 },
  { code: "de", name: "nemščina", n: 2 },
  { code: "it", name: "italijanščina", n: 2 },
  { code: "hr", name: "hrvaščina", n: 2 },
  { code: "hu", name: "madžarščina", n: 2 },
];

// ─── Questions ────────────────────────────────────────────────────────────

/**
 * The search term must be what customers type (e.g. "kavarna"), never the business itself — otherwise every
 * question names the business and the score is always 100 %.
 */
export function categoryProblem(category: string, company: string, website?: string | null): string | null {
  const c = category.trim();
  if (/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(c) || /\.(com|si|eu|net|org|hr|at|it|de)\b/i.test(c))
    return "Pri »Kaj ljudje iščejo« vpišite dejavnost (npr. kavarna, bar, avtoservis), ne spletne strani.";
  const host = (website || "").replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/.]/)[0].toLowerCase();
  const core = coreName(company);
  const fc = fold(c);
  if ((core && core.length >= 3 && (fc.includes(core) || core.split(" ").filter((w) => w.length >= 4 && !GENERIC.has(w)).some((w) => fc.split(" ").includes(w)))) || (host.length >= 4 && fc.replace(/ /g, "").includes(host.replace(/[^a-z0-9]/g, ""))))
    return "Pri »Kaj ljudje iščejo« ne sme biti ime podjetja — vpišite, kaj stranke iščejo (npr. kavarna ob operi, koktajl bar).";
  return null;
}

export function buildQueries(input: Pick<MirrorInput, "kind" | "company" | "city" | "category" | "extraQueries">): MirrorQuery[] {
  const { company, city } = input;
  // Up to 3 search terms, comma-separated ("kavarna, koktajl bar"); the questions rotate through them.
  const terms = input.category
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3);
  const t = (i: number) => terms[i % terms.length] || input.category.trim();
  const brand: MirrorQuery = { q: `Kaj veš o podjetju ${company} (${city})? Kaj ponujajo in kakšna so mnenja strank?`, kind: "brand" };
  const quick: MirrorQuery[] = [
    { q: `Iščem dober ${t(0)} v kraju ${city}. Kam naj grem? Naštej nekaj konkretnih ponudnikov.`, kind: "discovery" },
    { q: `Kdo je v kraju ${city} in okolici najbolj priporočljiv za ${t(1)}? Zanima me, zakaj ravno oni.`, kind: "discovery" },
    brand,
  ];
  if (input.kind === "QUICK") return quick;
  // Own questions that name the business are about the brand, so they don't count towards visibility.
  const extra = (input.extraQueries || [])
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((q): MirrorQuery => ({ q, kind: mentions(q, company) ? "brand" : "discovery" }));
  const candidates: MirrorQuery[] = [
    ...quick.slice(0, 2),
    { q: `Kateri so najbolje ocenjeni ponudniki za ${t(2)} v kraju ${city} in okolici?`, kind: "discovery" },
    { q: `Kdo je najbolj zanesljiv za ${t(0)} v kraju ${city}? Daj mi 3 predloge.`, kind: "discovery" },
    { q: `Best ${t(1)} in ${city}, Slovenia — recommend specific places or companies.`, kind: "discovery" },
    ...extra,
  ];
  const discovery = candidates.slice(0, 8);
  return [
    ...discovery,
    brand,
    { q: `Kakšen je naslov, telefon, spletna stran in delovni čas podjetja ${company} v kraju ${city}?`, kind: "facts" },
  ];
}

/**
 * Realistic customer questions, written by a model that understands what AI visibility means: people don't type
 * keywords into ChatGPT, they describe a need, a situation and constraints ("odprto v nedeljo", "s parkiriščem",
 * "za skupino 12 ljudi"). A business is visible when it is the answer to those. Falls back to the templates.
 */
async function generateQueries(
  input: MirrorInput,
  plan: { code: string; name: string; n: number }[],
  own: string[]
): Promise<MirrorQuery[] | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  const c = input.context || {};
  const facts = [
    `Dejavnost (kaj stranke iščejo): ${input.category}`,
    c.extraCategories ? `Dodatne kategorije: ${c.extraCategories}` : null,
    `Kraj: ${input.city}${c.area ? `; območje: ${c.area}` : ""}`,
    input.address ? `Naslov: ${input.address}` : null,
    c.services?.length ? `Storitve / ponudba: ${c.services.slice(0, 15).join("; ")}` : null,
    c.specialties ? `Posebnosti: ${c.specialties}` : null,
    c.priceRange ? `Cenovni razred: ${c.priceRange}` : null,
    c.audience ? `Tipične stranke: ${c.audience}` : null,
    c.keySearches?.length ? `Ključna iskanja (samo za navdih, ne prepisuj jih dobesedno): ${c.keySearches.slice(0, 10).join("; ")}` : null,
    c.description ? `Opis: ${c.description.slice(0, 700)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const total = plan.reduce((a, p) => a + p.n, 0);
  const prompt =
    `Pripravljaš merjenje »AI vidnosti« lokalnega podjetja: kako pogosto ga ChatGPT, Gemini in podobni asistenti priporočijo, ko jih ljudje vprašajo za pomoč.\n\n` +
    `PODJETJE (ime namerno ni navedeno):\n${facts}\n\n` +
    `Napiši ${total} vprašanj, kot bi jih resnični ljudje napisali v ChatGPT, ko potrebujejo to, kar podjetje ponuja.\n` +
    `Razporeditev jezikov: ${plan.map((p) => `${p.n} × ${p.name} (${p.code})`).join(", ")}.\n\n` +
    `Kako dobra vprašanja razmišljajo:\n` +
    `- Človek opiše POTREBO ali SITUACIJO, ne ključne besede (»avto mi pušča olje, kam v Kamniku na hitro?«, ne »avtoservis Kamnik«).\n` +
    `- Pokrij različne namene: splošno iskanje; konkretna storitev ali izdelek iz ponudbe; težava, ki jo podjetje reši; ` +
    `okoliščine (čas, nujnost, odprto ob vikendih, blizu znane točke v kraju, parkiranje, dostop); za koga (družina, par, podjetje, turist, starejši); ` +
    `primerjava in izbira (najbolje ocenjen, zanesljiv, ugoden, kakovosten); priložnost (rojstni dan, poslovno kosilo, prvi obisk).\n` +
    `- Namene uporabi samo, kjer so za to dejavnost naravni (priložnost ima smisel pri restavraciji, ne pri slikopleskarju). Nič prisiljenega ali izmišljenega.\n` +
    `- Vsaj polovica vprašanj naj bo pogostih — takih, ki jih vsak mesec postavi veliko ljudi; ostala bolj specifična.\n` +
    `- Vsako vprašanje mora biti takšno, da bi bilo to podjetje upravičeno med odgovori. Ne sprašuj po stvareh, ki jih podjetje ne ponuja.\n` +
    `- Vsako vprašanje omeni kraj ali bližnjo okolico, da je odgovor lokalen.\n` +
    `- Tuji jeziki: tako, kot vpraša turist ali tujec, ki je v kraju ali ga načrtuje obiskati; naravno v tem jeziku, ne dobesedni prevod.\n` +
    `- Različne dolžine in slogi (kratko, pogovorno, podrobno). Brez ponavljanja iste misli.\n` +
    `- Nikoli ne omeni imena podjetja, spletne strani ali konkretnih konkurentov.\n` +
    (own.length ? `- Ta vprašanja so že izbrana, ne podvajaj jih: ${own.join(" | ")}\n` : "") +
    `\nVrni JSON: {"questions":[{"q":"vprašanje","lang":"sl","intent":"splošno|storitev|težava|okoliščine|za koga|izbira|priložnost"}]}`;
  try {
    const res = await withTimeout(40_000, (signal) =>
      fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: EXTRACT_MODEL(),
          response_format: { type: "json_object" },
          temperature: 0.7,
          max_tokens: 3500,
          messages: [{ role: "user", content: prompt }],
        }),
        cache: "no-store",
      })
    );
    if (!res.ok) return null;
    const j = await res.json();
    const p = JSON.parse(j.choices?.[0]?.message?.content || "{}");
    const seen = new Set(own.map(fold));
    const out: MirrorQuery[] = [];
    for (const x of Array.isArray(p.questions) ? p.questions : []) {
      const q = String(x?.q || "").trim().slice(0, 300);
      if (q.length < 12 || seen.has(fold(q)) || mentions(q, input.company, input.website)) continue;
      seen.add(fold(q));
      out.push({ q, kind: "discovery", lang: String(x.lang || "sl").slice(0, 5), intent: String(x.intent || "").slice(0, 30) || undefined });
    }
    return out.length >= Math.ceil(total * 0.6) ? out.slice(0, total) : null;
  } catch {
    return null;
  }
}

/** The question set for a run: QUICK = templates; FULL = 8 discovery (own + generated); DEEP = 28 discovery in 6 languages. */
export async function queriesFor(input: MirrorInput): Promise<MirrorQuery[]> {
  if (input.kind === "QUICK") return buildQueries(input);
  const own = (input.extraQueries || []).map((q) => q.trim()).filter(Boolean);
  const ownQ = (max: number) =>
    own.slice(0, max).map((q): MirrorQuery => ({ q, kind: mentions(q, input.company) ? "brand" : "discovery", lang: "sl", intent: "lastno" }));
  const tail: MirrorQuery[] = [
    { q: `Kaj veš o podjetju ${input.company} (${input.city})? Kaj ponujajo in kakšna so mnenja strank?`, kind: "brand", lang: "sl" },
    { q: `Kakšen je naslov, telefon, spletna stran in delovni čas podjetja ${input.company} v kraju ${input.city}?`, kind: "facts", lang: "sl" },
  ];
  if (input.kind === "FULL") {
    const mine = ownQ(4);
    const gen = await generateQueries(input, [{ code: "sl", name: "slovenščina", n: 7 - mine.length }, { code: "en", name: "angleščina", n: 1 }], own);
    if (!gen) return buildQueries(input);
    return [...mine, ...gen].slice(0, 8).concat(tail);
  }
  // DEEP: up to 8 of the client's own questions (card: AI questions, key searches) count towards Slovenian.
  const mine = ownQ(8);
  const plan = DEEP_LANGS.map((l) => (l.code === "sl" ? { ...l, n: l.n - mine.filter((m) => m.kind === "discovery").length } : l));
  const gen = await generateQueries(input, plan, own);
  const base = gen || buildQueries({ ...input, kind: "FULL" }).filter((q) => q.kind === "discovery");
  return [...mine, ...base].slice(0, 28).concat(tail);
}

// ─── Matching ─────────────────────────────────────────────────────────────

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const LEGAL = /\b(d\s?o\s?o|d\s?d|s\s?p|k\s?d|z\s?o\s?o|gmbh|ltd|llc|inc)\b/g;
const GENERIC = new Set(["gostilna", "restavracija", "picerija", "hotel", "apartmaji", "avtoservis", "servis", "trgovina", "studio", "center", "podjetje", "druzba", "storitve", "ljubljana", "maribor", "kamnik"]);

export function coreName(company: string) {
  return fold(company).replace(LEGAL, " ").replace(/\s+/g, " ").trim();
}

function mentions(text: string, company: string, website?: string | null) {
  const t = ` ${fold(text)} `;
  const core = coreName(company);
  if (!core) return false;
  if (t.includes(` ${core} `)) return true;
  const words = core.split(" ").filter((w) => w.length >= 3 && !GENERIC.has(w));
  if (words.length && words.every((w) => t.includes(` ${w} `)) && (words.length > 1 || words[0].length >= 5)) return true;
  const host = domainOf(website);
  return !!host && fold(text).replace(/ /g, "").includes(host.replace(/[^a-z0-9]/g, ""));
}

function domainOf(url?: string | null) {
  if (!url) return null;
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

function listPosition(text: string, company: string, website?: string | null): number | null {
  const lines = text.split(/\n+/);
  let n = 0;
  for (const line of lines) {
    if (/^\s*(\d+[.)]|[-*•]|#{2,4})\s+/.test(line) && line.replace(/[#*\s\d.)•-]/g, "").length > 2) {
      n++;
      if (mentions(line, company, website)) return n;
    }
  }
  return null;
}

// ─── Engines ──────────────────────────────────────────────────────────────

type Raw = { text: string; sources: { url: string; title?: string }[]; cost: number };

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fn(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

const SYSTEM =
  "Odgovarjaš kot pomočnik uporabniku v Sloveniji. Odgovori kratko in konkretno (največ 150 besed). " +
  "Ko priporočaš ponudnike, jih naštej v oštevilčenem seznamu z imeni.";

async function askChatGPT(q: string, city: string): Promise<Raw> {
  const key = process.env.OPENAI_API_KEY!;
  const call = (tool: string) =>
    withTimeout(60_000, (signal) =>
      fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: OPENAI_MODEL(),
          instructions: SYSTEM,
          input: q,
          max_output_tokens: 500,
          tools: [{ type: tool, search_context_size: "low", user_location: { type: "approximate", country: "SI", city } }],
        }),
        cache: "no-store",
      })
    );
  let res = await call("web_search");
  if (res.status === 404) {
    openaiLookup = openaiLookup || newestOpenAIMini();
    const m = await openaiLookup;
    if (m && m !== openaiPicked) openaiPicked = m;
    if (m) res = await call("web_search");
  }
  if (res.status === 400) res = await call("web_search_preview"); // older accounts / models
  if (!res.ok) throw new Error(`ChatGPT ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const j = await res.json();
  let text = "";
  const sources: Raw["sources"] = [];
  let searches = 0;
  for (const item of j.output || []) {
    if (item.type === "web_search_call") searches++;
    if (item.type === "message")
      for (const c of item.content || []) {
        if (c.type === "output_text") {
          text += c.text;
          for (const a of c.annotations || []) if (a.type === "url_citation" && a.url) sources.push({ url: a.url, title: a.title });
        }
      }
  }
  const u = j.usage || {};
  const cost = Math.max(1, searches) * PRICE.openaiSearchCall + (u.input_tokens || 0) * PRICE.openaiIn + (u.output_tokens || 0) * PRICE.openaiOut;
  return { text: text.trim(), sources: dedupe(sources), cost };
}

async function askGemini(q: string): Promise<Raw> {
  const key = process.env.GEMINI_API_KEY!;
  const call = (thinking: boolean) =>
    withTimeout(60_000, (signal) =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL()}:generateContent`, {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: q }] }],
          tools: [{ google_search: {} }],
          // Thinking off keeps it fast and cheap; models that can't turn it off get the default.
          generationConfig: thinking ? { maxOutputTokens: 2000 } : { maxOutputTokens: 900, thinkingConfig: { thinkingBudget: 0 } },
        }),
        cache: "no-store",
      })
    );
  let res = await call(false);
  if (res.status === 404) {
    // Several questions run at once: share one lookup.
    geminiLookup = geminiLookup || newestGeminiFlash();
    const m = await geminiLookup;
    if (m && m !== geminiPicked) geminiPicked = m;
    if (m) res = await call(false);
  }
  if (res.status === 400) res = await call(true);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const j = await res.json();
  const cand = j.candidates?.[0];
  const text = (cand?.content?.parts || []).map((p: any) => p.text || "").join("").trim();
  const sources = (cand?.groundingMetadata?.groundingChunks || [])
    .map((c: any) => (c.web?.uri ? { url: c.web.uri as string, title: c.web.title as string | undefined } : null))
    .filter(Boolean) as Raw["sources"];
  const u = j.usageMetadata || {};
  const cost = geminiCallEur() + (u.promptTokenCount || 0) * PRICE.geminiIn + ((u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)) * PRICE.geminiOut;
  return { text, sources: dedupe(sources), cost };
}

async function askPerplexity(q: string): Promise<Raw> {
  const res = await withTimeout(60_000, (signal) =>
    fetch("https://api.perplexity.ai/chat/completions", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` },
      body: JSON.stringify({
        model: process.env.AI_MIRROR_PERPLEXITY_MODEL || "sonar",
        max_tokens: 600,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: q },
        ],
      }),
      cache: "no-store",
    })
  );
  if (!res.ok) throw new Error(`Perplexity ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const j = await res.json();
  const text = String(j.choices?.[0]?.message?.content || "").trim();
  const sources: Raw["sources"] = [
    ...(Array.isArray(j.search_results) ? j.search_results.map((r: any) => ({ url: String(r.url), title: r.title ? String(r.title) : undefined })) : []),
    ...(Array.isArray(j.citations) ? j.citations.map((u: any) => ({ url: String(u) })) : []),
  ].filter((x) => x.url.startsWith("http"));
  const u = j.usage || {};
  const cost = Number(u.cost?.total_cost) || 0.005 + ((u.prompt_tokens || 0) + (u.completion_tokens || 0)) * (1 / 1e6);
  return { text, sources: dedupe(sources), cost };
}

let claudePicked: string | null = null;
let claudeLookup: Promise<string | null> | null = null;
const CLAUDE_MODEL = () => claudePicked || process.env.AI_MIRROR_CLAUDE_MODEL || "claude-haiku-5-5";

async function newestClaudeHaiku(): Promise<string | null> {
  const r = await fetch("https://api.anthropic.com/v1/models?limit=100", {
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
    cache: "no-store",
  }).catch(() => null);
  if (!r?.ok) return null;
  const ids: string[] = ((await r.json()).data || []).map((m: any) => String(m.id));
  return ids.find((id) => id.includes("haiku")) || null; // the API lists newest first
}

async function askClaude(q: string, city: string): Promise<Raw> {
  const call = () =>
    withTimeout(75_000, (signal) =>
      fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: CLAUDE_MODEL(),
          max_tokens: 700,
          system: SYSTEM,
          messages: [{ role: "user", content: q }],
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2, user_location: { type: "approximate", city, country: "SI" } }],
        }),
        cache: "no-store",
      })
    );
  let res = await call();
  if (res.status === 404) {
    claudeLookup = claudeLookup || newestClaudeHaiku();
    const m = await claudeLookup;
    if (m && m !== claudePicked) claudePicked = m;
    if (m) res = await call();
  }
  if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 180)}`);
  const j = await res.json();
  // Only the text after the last search is the answer ("I'll search for …" comes first).
  const blocks: any[] = j.content || [];
  const lastTool = blocks.map((b) => b.type).lastIndexOf("web_search_tool_result");
  let text = "";
  const sources: Raw["sources"] = [];
  blocks.forEach((b, i) => {
    if (b.type !== "text" || i < lastTool) return;
    text += b.text || "";
    for (const c of b.citations || []) if (c.url) sources.push({ url: c.url, title: c.title });
  });
  const u = j.usage || {};
  const cost = (u.server_tool_use?.web_search_requests || 0) * 0.01 + (u.input_tokens || 0) * (1 / 1e6) + (u.output_tokens || 0) * (5 / 1e6);
  return { text: text.trim(), sources: dedupe(sources), cost };
}

function dedupe(s: { url: string; title?: string }[]) {
  const seen = new Set<string>();
  return s.filter((x) => (seen.has(x.url) ? false : (seen.add(x.url), true))).slice(0, 8);
}

async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

// ─── Reading the answers ─────────────────────────────────────────────────

async function summarize(input: MirrorInput, answers: MirrorAnswer[]): Promise<{ s: MirrorSummary; cost: number }> {
  const empty: MirrorSummary = { competitors: [], brand: {}, wrongFacts: [], summary: "", talkingPoints: [] };
  if (!process.env.OPENAI_API_KEY) return { s: empty, cost: 0 };
  const known = [
    `Podjetje: ${input.company}`,
    `Kraj: ${input.city}`,
    input.address ? `Naslov: ${input.address}` : null,
    input.phone ? `Telefon: ${input.phone}` : null,
    input.website ? `Spletna stran: ${input.website}` : null,
    `Dejavnost: ${input.category}`,
  ]
    .filter(Boolean)
    .join("\n");
  const body = answers
    .filter((a) => a.text)
    .map((a, i) => `[${i + 1}] ${ENGINE_LABEL[a.engine]} · ${a.kind} · vprašanje: ${a.q}\n${a.text.slice(0, input.kind === "DEEP" ? 700 : 1500)}`)
    .join("\n\n");
  const full = input.kind !== "QUICK";
  const used = Array.from(new Set(answers.map((a) => a.engine)));
  const prompt = `Pregledaš odgovore AI asistentov o lokalnem podjetju.\n\nZNANI PODATKI O PODJETJU:\n${known}\n\nODGOVORI:\n${body}\n\n` +
    `Vrni JSON: {"competitors":[{"name":"ime drugega ponudnika","mentions":število odgovorov}],` +
    `"brand":{${used.map((e) => `"${e}":"known|unknown|wrong"`).join(",")}},` +
    `"wrongFacts":["kratek opis napačnega podatka, npr. 'Gemini navaja star telefon 01 234 5678'"],` +
    `"summary":"${full ? "3–4 stavki" : "1–2 stavka"} v slovenščini za prodajalca: kako vidno je podjetje v AI odgovorih in kdo je omenjen namesto njega",` +
    `"talkingPoints":[${full ? '"3 kratke točke, ki jih prodajalec pove stranki na sestanku (konkretno, brez pretiravanja)"' : ""}]}\n` +
    `Pravila: competitors = do 8 drugih konkretnih ponudnikov iz discovery odgovorov, brez našega podjetja, razvrščeni po številu omemb. ` +
    `brand: "known", če asistent pravilno pozna podjetje; "unknown", če ga ne najde ali ga zamenja z drugim; "wrong", če navaja napačne podatke. ` +
    `wrongFacts samo, kjer se odgovor jasno razlikuje od znanih podatkov ali si sam s sabo nasprotuje; ne ugibaj. Ne izmišljuj si številk.`;
  try {
    const res = await withTimeout(90_000, (signal) =>
      fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: EXTRACT_MODEL(),
          response_format: { type: "json_object" },
          max_tokens: 1200,
          messages: [{ role: "user", content: prompt }],
        }),
        cache: "no-store",
      })
    );
    if (!res.ok) return { s: empty, cost: 0 };
    const j = await res.json();
    const u = j.usage || {};
    const cost = (u.prompt_tokens || 0) * PRICE.openaiIn + (u.completion_tokens || 0) * PRICE.openaiOut;
    const p = JSON.parse(j.choices?.[0]?.message?.content || "{}");
    const coreSelf = coreName(input.company);
    const s: MirrorSummary = {
      competitors: (Array.isArray(p.competitors) ? p.competitors : [])
        .filter((c: any) => c && typeof c.name === "string" && coreName(c.name) !== coreSelf)
        .slice(0, 8)
        .map((c: any) => ({ name: String(c.name).slice(0, 80), mentions: Math.max(1, Math.round(Number(c.mentions) || 1)) }))
        .sort((a: { mentions: number }, b: { mentions: number }) => b.mentions - a.mentions),
      brand: Object.fromEntries(
        used.filter((e) => answers.some((a) => a.engine === e && a.text)).filter((e) => ["known", "unknown", "wrong"].includes(p.brand?.[e])).map((e) => [e, p.brand[e]])
      ),
      wrongFacts: (Array.isArray(p.wrongFacts) ? p.wrongFacts : []).map((x: any) => String(x).slice(0, 200)).slice(0, 8),
      summary: String(p.summary || "").slice(0, 900),
      talkingPoints: (Array.isArray(p.talkingPoints) ? p.talkingPoints : []).map((x: any) => String(x).slice(0, 240)).slice(0, 4),
    };
    return { s, cost };
  } catch {
    return { s: empty, cost: 0 };
  }
}

// ─── Budget ───────────────────────────────────────────────────────────────

export async function mirrorBudget(userId: string) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [month, today] = await Promise.all([
    prisma.aiMirrorRun.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { costEur: true }, _count: true }),
    prisma.aiMirrorRun.groupBy({ by: ["kind"], where: { userId, createdAt: { gte: dayStart } }, _count: true }),
  ]);
  const limit = Number(process.env.AI_MIRROR_MONTHLY_LIMIT_EUR || 25) || 25;
  const quickLimit = Number(process.env.AI_MIRROR_DAILY_QUICK || 30) || 30;
  const fullLimit = Number(process.env.AI_MIRROR_DAILY_FULL || 6) || 6;
  const deepLimit = Number(process.env.AI_MIRROR_DAILY_DEEP || 10) || 10;
  const used = (k: string) => today.find((t) => t.kind === k)?._count || 0;
  return {
    monthEur: Math.round((month._sum.costEur || 0) * 100) / 100,
    monthRuns: month._count,
    limitEur: limit,
    quickLeft: Math.max(0, quickLimit - used("QUICK")),
    fullLeft: Math.max(0, fullLimit - used("FULL")),
    deepLeft: Math.max(0, deepLimit - used("DEEP")),
  };
}

// ─── Run ──────────────────────────────────────────────────────────────────

/** Starts a run. QUICK and FULL wait for the answers; DEEP (≈ 90 answers, a few minutes) continues in the background. */
export async function runMirror(input: MirrorInput, user: { id: string; name: string } | null) {
  const engines = mirrorEngines(input.kind);
  if (!engines.length) throw new Error("AI Mirror ni nastavljen: na strežniku manjkata OPENAI_API_KEY in GEMINI_API_KEY.");
  if (user) {
    const b = await mirrorBudget(user.id);
    if (b.monthEur >= b.limitEur) throw new Error(`Mesečni proračun za AI Mirror (${b.limitEur} €) je porabljen. Administrator ga lahko poveča.`);
    if (input.kind === "QUICK" && b.quickLeft <= 0) throw new Error("Danes ste porabili vse hitre preglede. Poskusite jutri.");
    if (input.kind === "FULL" && b.fullLeft <= 0) throw new Error("Danes ste porabili vse celovite analize. Poskusite jutri.");
    if (input.kind === "DEEP" && b.deepLeft <= 0) throw new Error("Danes ste porabili vse polne meritve. Poskusite jutri.");
  } else {
    // Automatic runs (website inquiries): same monthly budget, plus a daily cap.
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [month, today] = await Promise.all([
      prisma.aiMirrorRun.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { costEur: true } }),
      prisma.aiMirrorRun.count({ where: { userId: null, createdAt: { gte: dayStart } } }),
    ]);
    const limit = Number(process.env.AI_MIRROR_MONTHLY_LIMIT_EUR || 25) || 25;
    const daily = Number(process.env.AI_MIRROR_DAILY_AUTO || 20) || 20;
    if ((month._sum.costEur || 0) >= limit) throw new Error("Mesečni proračun za AI Mirror je porabljen.");
    if (today >= daily) throw new Error("Dnevna meja samodejnih analiz je dosežena.");
  }

  // A delivery client keeps the same questions every month, so measurements are comparable.
  let queries: MirrorQuery[] | null = null;
  if (input.geoClientId && input.kind !== "QUICK") {
    const first = await prisma.aiMirrorRun.findFirst({ where: { geoClientId: input.geoClientId, kind: input.kind, status: "DONE" }, orderBy: { createdAt: "asc" } });
    if (first && Array.isArray(first.queries) && (first.queries as unknown[]).length) queries = first.queries as unknown as MirrorQuery[];
  }
  if (!queries) queries = await queriesFor(input);

  const run = await prisma.aiMirrorRun.create({
    data: {
      kind: input.kind,
      company: input.company,
      city: input.city,
      category: input.category,
      website: input.website || null,
      phone: input.phone || null,
      address: input.address || null,
      queries: queries as any,
      customerId: input.customerId || null,
      geoClientId: input.geoClientId || null,
      userId: user?.id ?? null,
      userName: user?.name ?? "Samodejno (spletna stran)",
      status: "RUNNING",
    },
  });

  const work = async () => {
  try {
    const jobs = queries!.flatMap((q) => engines.map((engine) => ({ q, engine })));
    let cost = 0;
    const answers = await pool(jobs, input.kind === "DEEP" ? 9 : 6, async ({ q, engine }): Promise<MirrorAnswer> => {
      try {
        const ask = () =>
          engine === "chatgpt"
            ? askChatGPT(q.q, input.city)
            : engine === "gemini"
              ? askGemini(q.q)
              : engine === "perplexity"
                ? askPerplexity(q.q)
                : askClaude(q.q, input.city);
        // One retry for temporary errors (overloaded, rate limit, server error).
        const r = await ask().catch(async (e: any) => {
          if (!/\b(429|5\d\d)\b|abort/i.test(String(e?.message || e))) throw e;
          await new Promise((ok) => setTimeout(ok, 3000));
          return ask();
        });
        cost += r.cost;
        const host = domainOf(input.website);
        return {
          engine,
          q: q.q,
          kind: q.kind,
          lang: q.lang,
          intent: q.intent,
          text: r.text,
          sources: r.sources,
          mentioned: mentions(r.text, input.company, input.website),
          position: listPosition(r.text, input.company, input.website),
          siteCited: !!host && r.sources.some((s) => (domainOf(s.url) || "").endsWith(host) || (s.title || "").toLowerCase().includes(host)),
        };
      } catch (e: any) {
        return { engine, q: q.q, kind: q.kind, lang: q.lang, intent: q.intent, text: "", sources: [], mentioned: false, position: null, siteCited: false, error: String(e?.message || e).slice(0, 200) };
      }
    });
    const ok = answers.filter((a) => !a.error);
    if (!ok.length) {
      const errs = Array.from(new Set(answers.map((a) => a.error).filter(Boolean)));
      throw new Error(errs.join(" | ") || "Noben AI asistent ni odgovoril.");
    }
    const { s, cost: c2 } = await summarize(input, ok);
    cost += c2;
    const disc = ok.filter((a) => a.kind === "discovery");
    const hits = disc.filter((a) => a.mentioned).length;
    const score = disc.length ? Math.round((hits / disc.length) * 1000) / 10 : null;
    await prisma.aiMirrorRun.update({
      where: { id: run.id },
      data: { status: "DONE", answers: answers as any, summary: s as any, mentions: hits, answersCount: disc.length, score, costEur: Math.round(cost * 10000) / 10000 },
    });
  } catch (e: any) {
    await prisma.aiMirrorRun.update({ where: { id: run.id }, data: { status: "FAILED", error: String(e?.message || e).slice(0, 500) } });
  }
  };
  if (input.kind === "DEEP") work().catch(() => {});
  else await work();
  return run.id;
}
