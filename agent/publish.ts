import fs from "node:fs";
import path from "node:path";
import { getArticleBySlug, getArticlePath } from "../src/lib/articles";
import { CITIES, settings } from "./config";
import { PICK } from "./check";
import type { Draft, Idea, Pack, Photo } from "./types";
import { norm, prose, today, words } from "./text";

export function toMdx(idea: Idea, draft: Draft, pack: Pack, photo: Photo | null): string {
  const existing = getArticleBySlug(idea.slug);
  const meta: Record<string, unknown> = {
    title: draft.title, subtitle: draft.subtitle, seoTitle: draft.seoTitle, seoDescription: draft.seoDescription,
    excerpt: draft.excerpt, slug: idea.slug, city: CITIES[idea.city].name, category: idea.category, author: settings.author,
    // Permanent pages are a new edition each time; other refreshes keep their first publication date.
    date: idea.format === "weekend" || idea.standing ? today() : existing?.date ?? today(),
    updatedAt: today(), readTime: `${Math.max(1, Math.round(words(prose(draft.body)).length / 200))} min`,
    ...(photo ? { image: photo.image, imageAlt: photo.alt, imageCredit: photo.credit, imageCreditUrl: photo.source } : {}), ...(idea.expires && idea.format !== "weekend" ? { expires: idea.expires } : {}), ...(idea.series ? { series: idea.series } : {}), keywords: [idea.keyword.replace(/[{}]/g, "")],
  };
  const metaLines = Object.entries(meta).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join("\n");
  const faq = draft.faq.length ? `export const faq = ${JSON.stringify(draft.faq, null, 2)};\n\n` : "";
  const placeOf = (name: string) => pack.places.find((p) => norm(p.name) === norm(name))!;
  const anchorOf = (name: string) => norm(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const list = draft.picks.map((name) => ({ name, anchor: anchorOf(name) }));
  const picks = list.length ? `export const picks = ${JSON.stringify(list, null, 2)};\n\n` : "";
  // Every value goes in as a quoted string, so nothing in it can run.
  const attrs = (values: Record<string, string | undefined>) => Object.entries(values).filter(([, v]) => v).map(([k, v]) => `${k}={${JSON.stringify(v)}}`).join(" ");
  let body = draft.body.trim()
    // The photo opens the entry, above its heading.
    .replace(/^(#{2,3} .+)\n+\[\[pick: (.+?)\]\]$/gm, (_, heading: string, name: string) => {
      const photo = placeOf(name).photo;
      return `<PickTop ${attrs({ id: anchorOf(name), ...(photo ? { image: photo.image, alt: photo.alt, credit: photo.credit, source: photo.source } : {}) })} />\n\n${heading}\n\n[[pick: ${name}]]`;
    })
    .replace(PICK, (_, name: string) => {
      const d = placeOf(name).details!;
      return `<PickFacts ${attrs({ name, bestFor: d.bestFor, when: d.when, where: d.where, lineup: d.lineup, price: d.price, href: d.book })} />`;
    });
  if (list.length >= 5) {
    const items = list.map((pick) => ({ ...pick, when: placeOf(pick.name).details!.when }));
    body = body.replace(/^(?=<PickTop |## )/m, () => `<JumpList items={${JSON.stringify(items)}} />\n\n`);
  }
  const imports = [faq && `import { Faq } from '@/components/site/Faq';`, body.includes("<PickFacts") && `import { JumpList, PickFacts, PickTop } from '@/components/site/PickFacts';`].filter(Boolean).join("\n");
  return `export const meta = {\n${metaLines}\n};\n${imports ? `\n${imports}\n` : ""}\n${faq}${picks}${body}\n${
    faq ? `\n## Questions people ask\n\n<Faq items={faq} />\n` : ""}`;
}

export function publish(idea: Idea, draft: Draft, pack: Pack, photo: Photo | null): string {
  const root = path.join(process.cwd(), "src/content/articles");
  const file = path.join(root, getArticlePath(idea.slug) ?? `${idea.city}/${idea.slug}.mdx`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, toMdx(idea, draft, pack, photo));
  return path.relative(process.cwd(), file);
}
