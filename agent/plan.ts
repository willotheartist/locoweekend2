import { getAllArticles } from "../src/lib/articles";
import { CATEGORIES, CITIES, CITY_ROTATION, FORMATS, SERIES, settings, type City, type Format } from "./config";
import londonRoutes from "../src/lib/london-routes.json";
import type { Llm } from "./llm";
import type { Idea, Page, PageMap } from "./types";
import { daysAgo, norm, slugify, today } from "./text";

export interface RawIdea {
  format: Format; category: string; silo: string; cluster: string; keyword: string;
  title: string; angle: string; why: string; expires?: string; score: number; series?: string;
}

const text = { type: "string" };
const IDEAS_SCHEMA = {
  type: "object", required: ["ideas"],
  properties: { ideas: { type: "array", items: {
    type: "object", required: ["format", "category", "silo", "cluster", "keyword", "title", "angle", "why", "score"],
    properties: {
      format: { type: "string", enum: Object.keys(FORMATS) }, category: { type: "string", enum: CATEGORIES },
      series: { type: "string", enum: Object.keys(SERIES), description: "Only if the piece fits the series exactly." },
      silo: text, cluster: text, keyword: text, title: text, angle: text, why: text,
      expires: { type: "string", description: "YYYY-MM-DD: last useful day. Required for gigs, festivals and weekend." },
      score: { type: "number", description: "0-100: demand now, fit with LocoWeekend, and whether we can add something the current results lack." },
    },
  } } },
};

const EDITOR = `You are the commissioning editor of LocoWeekend: an independent, anti-tourist, street-level
magazine with the usefulness of Time Out and the nerve of VICE. You commission pieces a reader would send to
a friend. You kill anything that would only repeat what already ranks.`;

function siteList(city: City): string {
  return getAllArticles().filter((a) => a.category.toLowerCase() !== "business")
    .map((a) => `- ${a.title} [${a.city}] (${a.slug})${a.city === city.name ? " *" : ""}`).join("\n");
}

/** Researches a city and adds commissioned ideas to the page map. */
export async function scout(llm: Llm, map: PageMap, cityKey: string, events: Page[] = [], wanted: Format[] = []): Promise<Idea[]> {
  const city = CITIES[cityKey];
  const known = map.ideas.filter((i) => i.city === cityKey).slice(-120).map((i) => `- ${i.title} (${i.status}, cluster: ${i.cluster})`).join("\n");
  const { value } = await llm.ask<{ ideas: RawIdea[] }>({
    system: EDITOR,
    web: { searches: 14, fetches: 6, city },
    submit: { name: "submit_ideas", description: "Hand in the commissioned ideas.", schema: IDEAS_SCHEMA },
    prompt: `Today is ${today()}. Commission 40 pieces for ${city.name}. Search in ${city.languages}.

Research before deciding:
1. What people in ${city.name} are talking about this week: news, culture, film, style, food, nightlife.
2. Gigs, festivals, exhibitions and openings in the next 60 days.
3. What people look for: search suggestions, "people also ask", forum threads asking for recommendations.
4. What already ranks, and what those pages miss.

Formats:
${Object.entries(FORMATS).map(([k, f]) => `- ${k}: ${f.brief}`).join("\n")}
${wanted.length ? `\nMost needed right now: ${wanted.join(", ")}. Commission at least three of each.` : ""}

Rules:
- Go narrow. "Best late-night food in Peckham" beats "best restaurants in ${city.name}". Name neighbourhoods, scenes, budgets and moments.
- Group the evergreen pieces into clusters of 4-8 that link to each other. Reuse a cluster name when an idea belongs to it.
- One keyword per piece. No two ideas, here or on the site, may answer the same question.
- Spread across sections. Not only music and food.
- No ideas about private individuals, crime victims, health advice or how anyone should vote.
- Think area times need: best cocktail bars in Shoreditch, live music in Dalston, vintage shops in Brixton, a cheap first date in Soho. Skip any pairing where the area has nothing special to say.
- Book ahead of demand: festivals, line-ups and seasonal guides months before people search for them.
- ${cityKey === "london" ? `No "weekend" ideas, and none of these permanent pages: ${Object.values(londonRoutes).map((r) => r.label).join(", ")}.` : 'Only one "weekend" idea.'}

Recurring series, use where they fit:
${Object.entries(SERIES).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

Already on the site (* = this city):
${siteList(city)}

Already in the plan:
${known || "(nothing yet)"}
${events.length ? `\nTicketed events:\n${events.slice(0, 80).map((e) => `- ${e.text}`).join("\n")}` : ""}`,
  });
  return addIdeas(map, cityKey, value.ideas ?? []);
}

/** Code, not the model, has the last word on duplicates and dates. */
export function addIdeas(map: PageMap, cityKey: string, raw: RawIdea[]): Idea[] {
  const city = CITIES[cityKey];
  const articles = getAllArticles();
  const titles = new Set(articles.map((a) => norm(a.title)));
  const slugs = new Set(articles.map((a) => a.slug));
  const keywords = new Set(map.ideas.map((i) => norm(i.keyword)));
  const added: Idea[] = [];

  for (const r of raw) {
    if (!FORMATS[r.format] || !r.title?.trim() || !r.keyword?.trim()) continue;
    const isWeekend = r.format === "weekend";
    const slug = isWeekend ? city.weekendSlug : slugify(r.title);
    const timed = isWeekend || r.format === "gigs" || r.format === "festivals";
    const expires = /^\d{4}-\d{2}-\d{2}$/.test(r.expires ?? "") ? r.expires : undefined;
    if (slug in londonRoutes) continue; // permanent pages are scheduled, not pitched
    if (!slug || (timed && !expires) || (expires && expires < today())) continue;

    if (isWeekend) {
      // One permanent page per city: replace the old plan for it rather than adding another.
      const previous = map.ideas.find((i) => i.slug === slug);
      if (previous?.writtenAt && daysAgo(previous.writtenAt) < 5) continue;
      map.ideas = map.ideas.filter((i) => i.slug !== slug);
    } else if (slugs.has(slug) || titles.has(norm(r.title)) || keywords.has(norm(r.keyword)) || map.ideas.some((i) => i.slug === slug)) {
      continue;
    }

    const idea: Idea = {
      slug, city: cityKey, format: r.format, category: CATEGORIES.includes(r.category) ? r.category : FORMATS[r.format].category,
      ...(r.series && r.series in SERIES ? { series: r.series } : {}),
      silo: r.silo, cluster: r.cluster, keyword: r.keyword, title: r.title, angle: r.angle, why: r.why, expires,
      score: Math.max(0, Math.min(100, Number(r.score) || 0)), status: "idea", createdAt: today(),
    };
    keywords.add(norm(r.keyword));
    map.ideas.push(idea);
    added.push(idea);
  }
  return added;
}

export function citiesForRun(map: PageMap, count: number): string[] {
  return Array.from({ length: count }, (_, i) => CITY_ROTATION[(map.runs * count + i) % CITY_ROTATION.length]);
}

export function openIdeas(map: PageMap, cityKey?: string): Idea[] {
  return map.ideas.filter((i) => i.status === "idea" && !i.standing && (!cityKey || i.city === cityKey) && (!i.expires || i.expires >= today())
    // Yesterday's talking point is not today's.
    && (!["trending", "news"].includes(i.format) || daysAgo(i.createdAt) <= 4));
}

/** Formats furthest behind their weekly target come first. */
export function formatNeed(map: PageMap): Record<Format, number> {
  const recent = map.ideas.filter((i) => i.writtenAt && daysAgo(i.writtenAt) <= 7);
  return Object.fromEntries(Object.entries(FORMATS).map(([key, spec]) =>
    [key, 1 - recent.filter((i) => i.format === key).length / spec.weekly])) as Record<Format, number>;
}

export function choose(map: PageMap, cities: string[]): Idea[] {
  const need = formatNeed(map);
  const picked: Idea[] = [];
  for (const city of cities) {
    const best = openIdeas(map, city).filter((i) => !picked.includes(i))
      .map((idea) => ({ idea, rank: need[idea.format] * 60 + idea.score * 0.5 + (idea.expires ? 5 : 0) }))
      .sort((a, b) => b.rank - a.rank)[0];
    if (!best) continue;
    picked.push(best.idea);
    // Also spreads formats within a single run.
    need[best.idea.format] -= 1 / FORMATS[best.idea.format].weekly + 0.25;
  }
  return picked;
}

export function needsScouting(map: PageMap, cityKey: string): boolean {
  const open = openIdeas(map, cityKey);
  const newest = map.ideas.filter((i) => i.city === cityKey).map((i) => i.createdAt).sort().at(-1);
  return open.length < settings.minBacklog || !newest || daysAgo(newest) > 3;
}
