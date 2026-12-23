import { CITIES, FORMATS, SERIES } from "./config";
import type { Llm } from "./llm";
import type { Fact, Idea, Pack, Page, Place, VerifiedPlace } from "./types";
import { canonicalUrl, contains, siteOf, today, words } from "./text";

const text = { type: "string" };
const PACK_SCHEMA = {
  type: "object", required: ["facts", "places", "gaps"],
  properties: {
    facts: { type: "array", items: { type: "object", required: ["claim", "quote", "url"], properties: {
      claim: { type: "string", description: "One checkable statement in your own words." },
      quote: { type: "string", description: "4-40 consecutive words copied exactly from the opened page that prove it." },
      url: text,
    } } },
    places: { type: "array", items: { type: "object", required: ["name", "area", "why"], properties: {
      name: { type: "string", description: "Place or event name, exactly as the sources write it." }, area: text,
      why: { type: "string", description: "What the sources say it is good for." },
    } } },
    gaps: { type: "array", items: text, description: "Things a reader would want that you could not confirm." },
  },
};

export async function research(llm: Llm, idea: Idea, events: Page[] = []): Promise<Pack> {
  const spec = FORMATS[idea.format];
  const city = CITIES[idea.city];
  const popularity = spec.minMentions > 1 ? `
HOW TO FIND WHAT IS POPULAR
- Open at least ${Math.max(6, spec.minMentions * 2)} independent pages: local critics, newspapers, neighbourhood blogs, awards lists, forum threads, tourist boards. Search in ${city.languages}.
- Tally which names keep coming up. A place needs ${spec.minMentions} different websites behind it.
- Then open the place's own site or a recent listing to confirm it is still open, plus address, prices and hours. Leave out anything that may have closed.
- Paid lists, booking platforms and "best of" pages copied from each other are weak evidence.` : "";

  const { value, pages } = await llm.ask<RawPack>({
    system: "You are LocoWeekend's researcher. You are paid to be right, not to be quick. If you did not open the page, you do not know it.",
    web: { searches: 12, fetches: 18, city },
    submit: { name: "submit_pack", description: "Hand in the research pack.", schema: PACK_SCHEMA },
    prompt: `Today is ${today()}. Build the fact pack for this piece.

Title: ${idea.title}
Question it answers: ${idea.keyword}
Angle: ${idea.angle}
Why: ${idea.why}
City: ${city.name}
Format: ${spec.brief}${idea.series ? `\nSeries: ${idea.series}. ${SERIES[idea.series]}` : ""}
${popularity}

RULES
- Open pages with web_fetch. Facts may only come from pages you opened; search snippets do not count.
- Each quote is checked by a program against the page text. Copy it exactly or the fact is thrown away.
- Every figure the writer may use (price, date, address, year) must sit inside a quote.
- Collect at least ${spec.minFacts + 6} facts from at least ${spec.minDomains + 1} websites: dates, prices, addresses, names, history, numbers, and named critics' views.
- Prefer primary sources: the venue, promoter, council, company or report itself.
- For dated events, confirm the date is still in the future.
- List what you could not confirm under gaps.
${events.length ? `\nTicketed events you may also use as sources. Each line is the whole text of its page:\n${events.map((e) => `- ${e.text} | ${e.url}`).join("\n")}` : ""}`,
  });
  return verifyPack(value, [...pages, ...events]);
}

export interface RawPack { facts?: Omit<Fact, "id">[]; places?: Omit<Place, "urls">[]; gaps?: string[] }

/** Drops every fact whose quote is not on the page, and counts popularity from page text rather than taking the model's word. */
export function verifyPack(raw: RawPack, pages: Page[]): Pack {
  const byUrl = new Map<string, Page>();
  for (const page of pages) {
    const key = canonicalUrl(page.url);
    if (key && siteOf(page.url) !== "locoweekend.com") byUrl.set(key, page);
  }
  const rejected: string[] = [];
  const facts: Fact[] = [];

  for (const f of raw.facts ?? []) {
    const page = byUrl.get(canonicalUrl(f.url) ?? "");
    if (!page) rejected.push(`Source never opened: ${f.claim}`);
    else if (words(f.quote).length < 4 || !contains(page.text, f.quote)) rejected.push(`Quote not on the page: ${f.claim}`);
    else facts.push({ id: `F${facts.length + 1}`, claim: f.claim, quote: f.quote, url: page.url });
  }

  const places: VerifiedPlace[] = (raw.places ?? []).map((place) => {
    const naming = [...byUrl.values()].filter((page) => contains(page.text, place.name));
    const domains = [...new Set(naming.map((page) => siteOf(page.url)))];
    return { ...place, urls: naming.map((page) => page.url), domains, mentions: domains.length };
  }).filter((place) => {
    if (place.mentions === 0) rejected.push(`No opened page names ${place.name}`);
    return place.mentions > 0;
  }).sort((a, b) => b.mentions - a.mentions);

  return { facts, places, gaps: raw.gaps ?? [], pages: [...byUrl.values()], rejected };
}

/** Returns the reasons this pack is too thin to write from. Empty means go. */
export function packProblems(idea: Idea, pack: Pack): string[] {
  const spec = FORMATS[idea.format];
  const problems: string[] = [];
  const domains = new Set(pack.facts.map((f) => siteOf(f.url))).size;
  const strong = pack.places.filter((p) => p.mentions >= spec.minMentions).length;
  if (pack.facts.length < spec.minFacts) problems.push(`Only ${pack.facts.length} verified facts (needs ${spec.minFacts})`);
  if (domains < spec.minDomains) problems.push(`Only ${domains} source websites (needs ${spec.minDomains})`);
  if (strong < spec.minPlaces) problems.push(`Only ${strong} places or events with enough sources (needs ${spec.minPlaces})`);
  return problems;
}
