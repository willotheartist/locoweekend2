import fs from "node:fs";
import path from "node:path";
import { getArticleBySlug, getArticlePath } from "../src/lib/articles";
import { CITIES, settings } from "./config";
import type { Photo } from "./photo";
import type { Draft, Idea } from "./types";
import { prose, today, words } from "./text";

export function toMdx(idea: Idea, draft: Draft, photo: Photo | null): string {
  const existing = getArticleBySlug(idea.slug);
  const meta: Record<string, unknown> = {
    title: draft.title, subtitle: draft.subtitle, seoTitle: draft.seoTitle, seoDescription: draft.seoDescription,
    excerpt: draft.excerpt, slug: idea.slug, city: CITIES[idea.city].name, category: idea.category, author: settings.author,
    // Permanent pages are a new edition each time; other refreshes keep their first publication date.
    date: idea.format === "weekend" || idea.standing ? today() : existing?.date ?? today(),
    updatedAt: today(), readTime: `${Math.max(1, Math.round(words(prose(draft.body)).length / 200))} min`,
    ...(photo ? { image: photo.image } : {}), ...(idea.expires && idea.format !== "weekend" ? { expires: idea.expires } : {}), ...(idea.series ? { series: idea.series } : {}), keywords: [idea.keyword.replace(/[{}]/g, "")],
  };
  const metaLines = Object.entries(meta).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join("\n");
  const faq = draft.faq.length ? `export const faq = ${JSON.stringify(draft.faq, null, 2)};\n\n` : "";
  const picks = draft.picks.length ? `export const picks = ${JSON.stringify(draft.picks.map((name) => ({ name })), null, 2)};\n\n` : "";
  return `export const meta = {\n${metaLines}\n};\n${faq ? `\nimport { Faq } from '@/components/site/Faq';\n` : ""}\n${faq}${picks}${draft.body.trim()}\n${
    faq ? `\n## Questions people ask\n\n<Faq items={faq} />\n` : ""}${photo ? `\n*${photo.credit}*\n` : ""}`;
}

export function publish(idea: Idea, draft: Draft, photo: Photo | null): string {
  const root = path.join(process.cwd(), "src/content/articles");
  const file = path.join(root, getArticlePath(idea.slug) ?? `${idea.city}/${idea.slug}.mdx`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, toMdx(idea, draft, photo));
  return path.relative(process.cwd(), file);
}
