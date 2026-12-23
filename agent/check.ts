import { compile } from "@mdx-js/mdx";
import fs from "node:fs";
import path from "node:path";
import { getAllArticles, getArticlePath } from "../src/lib/articles";
import { FORMATS, settings } from "./config";
import type { Llm } from "./llm";
import type { Draft, Idea, Pack } from "./types";
import type { LinkTarget } from "./write";
import { canonicalUrl, contains, norm, prose, shingles, siteOf, today, words } from "./text";

const FIRST_HAND = /\b(we|i)\s+(visited|went|ate|tried|ordered|drank|sat|stayed|queued|tasted|sampled|watched|heard|spoke|interviewed|saw)\b|\b(on|during) (our|my) visit\b|\btold (us|me|locoweekend)\b/i;
const FILLER = ["hidden gem", "something for everyone", "in today's fast-paced", "look no further", "nestled in", "vibrant tapestry", "whether you're a", "in conclusion", "bustling", "here's the thing", "a testament to"];

function numbersIn(value: string): string[] {
  return (value.match(/\d[\d.,:]*\d|\d/g) ?? []).map((n) => n.replace(/,(?=\d{3}\b)/g, "").replace(/([.:])00$/, "").replace(/^0+(?=\d)/, ""));
}

function linksIn(markdown: string): string[] {
  return [...markdown.matchAll(/\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
}

/** The checks a program can settle. Every string returned is a reason not to publish. */
export async function ruleProblems(idea: Idea, draft: Draft, pack: Pack, links: LinkTarget[]): Promise<string[]> {
  const problems: string[] = [];
  const spec = FORMATS[idea.format];
  const fields = [draft.title, draft.subtitle, draft.seoTitle, draft.seoDescription, draft.excerpt, draft.body];
  if (fields.some((f) => typeof f !== "string" || !f.trim()) || !Array.isArray(draft.faq) || !Array.isArray(draft.picks)) return ["A required field is missing or empty"];
  if (draft.faq.some((f) => typeof f?.q !== "string" || typeof f?.a !== "string")) return ["An FAQ entry is malformed"];
  const everything = [...fields, ...draft.faq.flatMap((f) => [f.q, f.a])].join("\n\n");

  // MDX runs as code at build time, so generated text may not contain any. This is a security check, not a style one.
  if (/[{}<>]/.test(everything.replace(/^>\s/gm, "")) || /^\s*(import|export)\s/m.test(draft.body)) {
    problems.push("Contains code or HTML: remove every curly brace, angle bracket, and any line starting with import or export");
  } else {
    try { await compile(draft.body); } catch (error) { problems.push(`The markdown does not compile: ${(error as Error).message}`); }
  }
  if (/^#\s/m.test(draft.body)) problems.push("Remove the H1; the page adds the title");

  const count = words(prose(draft.body)).length;
  if (count < spec.minWords) problems.push(`Too thin: ${count} words, needs ${spec.minWords}. Use more of the pack, do not pad`);
  if (count > spec.maxWords * 1.15) problems.push(`Too long: ${count} words, limit ${spec.maxWords}`);
  if ((draft.body.match(/^##\s/gm) ?? []).length < 3) problems.push("Needs at least three ## subheadings");
  if (draft.seoTitle.length > 65) problems.push("seoTitle is over 65 characters");
  if (draft.seoDescription.length > 165) problems.push("seoDescription is over 165 characters");

  // Links: sources must be pages we opened, internal paths must exist.
  const sourceUrls = new Set([...pack.facts.map((f) => f.url), ...pack.places.flatMap((p) => p.urls)].map((u) => canonicalUrl(u)));
  const internal = new Set(links.map((l) => l.href));
  const cited = new Set<string>();
  let internalCount = 0;
  for (const link of linksIn(everything)) {
    if (link.startsWith("/")) {
      if (internal.has(link)) internalCount++; else problems.push(`Internal link does not exist: ${link}`);
    } else {
      const key = /^https?:\/\//.test(link) ? canonicalUrl(link) : null;
      if (key && sourceUrls.has(key)) cited.add(siteOf(link)); else problems.push(`Link is not in the fact pack: ${link}`);
    }
  }
  if (internalCount < 2) problems.push("Needs at least two internal links");
  if (cited.size < spec.minDomains) problems.push(`Cites ${cited.size} websites, needs ${spec.minDomains}`);

  // Numbers: every figure must appear in a verified quote. Small bare counts are the writer's own.
  const allowed = new Set(numbersIn([...pack.facts.map((f) => f.quote), today()].join(" ")));
  const strange = new Set<string>();
  const visible = prose(everything).replace(/^\s*\d+\.\s/gm, " ");
  for (const match of visible.matchAll(/([£€$]?)\s?(\d[\d.,:]*\d|\d)/g)) {
    const [n] = numbersIn(match[2]);
    if (allowed.has(n) || (!match[1] && /^\d{1,2}$/.test(n) && Number(n) <= 10)) continue;
    strange.add(match[0].trim());
  }
  if (strange.size) problems.push(`Figures that no source quote contains: ${[...strange].slice(0, 12).join(", ")}`);

  // Recommendations must be ones that passed the popularity count.
  if (spec.minPlaces) {
    const backed = pack.places.filter((p) => p.mentions >= spec.minMentions);
    const weak = draft.picks.filter((name) => !backed.some((p) => norm(p.name) === norm(name)));
    if (weak.length) problems.push(`Recommended without enough independent sources: ${weak.join(", ")}`);
    if (new Set(draft.picks.map(norm)).size < spec.minPlaces) problems.push(`Recommends too few places or events, needs ${spec.minPlaces}`);
    const absent = draft.picks.filter((name) => !contains(draft.body, name));
    if (absent.length) problems.push(`In picks but not in the piece: ${absent.join(", ")}`);
  }

  const claim = prose(everything).match(FIRST_HAND);
  if (claim) problems.push(`Claims first-hand experience: "${claim[0]}"`);
  const filler = FILLER.filter((f) => everything.toLowerCase().replace(/’/g, "'").includes(f));
  if (filler.length) problems.push(`Filler phrases: ${filler.join(", ")}`);

  // Originality: no long runs lifted from a source, and not a rewrite of something already on the site.
  const mine = [...shingles(prose(draft.body), 12)];
  for (const page of pack.pages) {
    const theirs = shingles(page.text, 12);
    const run = mine.find((s) => theirs.has(s));
    if (run) { problems.push(`Copies ${siteOf(page.url)} word for word: "${run}"`); break; }
  }
  const small = shingles(prose(draft.body), 5);
  for (const article of getAllArticles()) {
    if (article.slug === idea.slug) continue;
    const file = getArticlePath(article.slug);
    if (!file) continue;
    const other = shingles(prose(fs.readFileSync(path.join(process.cwd(), "src/content/articles", file), "utf8")), 5);
    const shared = [...small].filter((s) => other.has(s)).length / Math.max(1, small.size);
    if (shared > 0.08) problems.push(`Repeats our own article "${article.title}" (${Math.round(shared * 100)}% shared phrasing)`);
  }
  return problems;
}

interface Verdict { unsupported: { sentence: string; reason: string }[]; quality: number; notes: string[] }

/** A second read by a sub-editor who sees only the draft and the evidence. */
export async function editorProblems(llm: Llm, idea: Idea, draft: Draft, pack: Pack): Promise<{ problems: string[]; quality: number }> {
  const text = { type: "string" };
  const { value } = await llm.ask<Verdict>({
    system: "You are LocoWeekend's sub-editor and fact-checker. You did not write this and owe the writer nothing. A wrong address or an invented reputation is a failure; a dull paragraph is a smaller one.",
    submit: { name: "submit_verdict", description: "Hand in the verdict.", schema: {
      type: "object", required: ["unsupported", "quality", "notes"],
      properties: {
        unsupported: { type: "array", items: { type: "object", required: ["sentence", "reason"], properties: { sentence: text, reason: text } } },
        quality: { type: "number", description: "0-10. 7 = a good editor would run it. 5 = competent but generic." },
        notes: { type: "array", items: text, description: "The most important fixes, if below 7." },
      },
    } },
    prompt: `Today is ${today()}. Reader's question: ${idea.keyword}

1. List every factual statement the evidence does not support, including ones attached to the wrong place, date or person, and any suggestion that we were there. Openly editorial opinions and plain advice are fine.
2. Score it: does it answer the question at once, choose rather than list, say something the usual results do not, and sound like a person?

EVIDENCE
${pack.facts.map((f) => `${f.claim} | "${f.quote}" | ${f.url}`).join("\n")}
${pack.places.map((p) => `${p.name}, ${p.area}: named by ${p.mentions} websites (${p.domains.join(", ")})`).join("\n")}

DRAFT
${JSON.stringify(draft, null, 1)}`,
  });
  const quality = Number(value.quality) || 0;
  const problems = (value.unsupported ?? []).map((u) => `Unsupported: "${u.sentence}" (${u.reason})`);
  if (quality < settings.minQuality) problems.push(`Quality ${quality}/10, needs ${settings.minQuality}`, ...(value.notes ?? []));
  return { problems, quality };
}
