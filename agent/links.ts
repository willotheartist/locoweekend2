import { getAllArticles, getArticleHref, isExpired } from "../src/lib/articles";
import { CITIES } from "./config";
import { words } from "./text";
import type { Idea } from "./types";

export interface LinkTarget { href: string; title: string }

/** Real pages only, nearest relatives first. */
export function linkTargets(idea: Idea, limit = 16): LinkTarget[] {
  const city = CITIES[idea.city];
  const topic = new Set(words(`${idea.title} ${idea.keyword} ${idea.cluster}`).filter((w) => w.length > 3));
  const ranked = getAllArticles()
    .filter((a) => a.slug !== idea.slug && !["business", "tech"].includes(a.category.toLowerCase()) && !a.draft && !isExpired(a))
    .map((a) => ({ a, score: (a.city === city.name ? 4 : 0) + (a.category === idea.category ? 2 : 0) + words(`${a.title} ${a.excerpt}`).filter((w) => topic.has(w)).length }))
    .sort((x, y) => y.score - x.score).slice(0, limit);
  return [{ href: city.hub, title: `${city.name} guide` }, ...ranked.map(({ a }) => ({ href: getArticleHref(a), title: a.title }))];
}
