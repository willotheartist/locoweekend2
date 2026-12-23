import { getAllArticles } from "../src/lib/articles";
import { CATEGORIES, CITIES, FORMATS, SERIES, type Format } from "./config";
import londonRoutes from "../src/lib/london-routes.json";
import type { Idea, PageMap } from "./types";
import { daysAgo, norm, slugify, today } from "./text";

export interface RawIdea {
  format: Format; category: string; silo: string; cluster: string; keyword: string;
  title: string; angle: string; why: string; expires?: string; score: number; series?: string;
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
