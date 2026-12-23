import { compile } from "@mdx-js/mdx";
import fs from "node:fs";
import path from "node:path";
import { getAllArticles, getArticlePath } from "../src/lib/articles";
import { FORMATS, ROUNDUPS } from "./config";
import type { Draft, Idea, Pack, Photo } from "./types";
import type { LinkTarget } from "./links";
import { canonicalUrl, contains, norm, prose, shingles, siteOf, today, words } from "./text";

const FIRST_HAND = /\b(we|i)\s+(visited|went|ate|tried|ordered|drank|sat|stayed|queued|tasted|sampled|watched|heard|spoke|interviewed|saw)\b|\b(on|during) (our|my) visit\b|\btold (us|me|locoweekend)\b/i;
const FILLER = ["hidden gem", "something for everyone", "in today's fast-paced", "look no further", "nestled in", "vibrant tapestry", "whether you're a", "in conclusion", "bustling", "here's the thing", "a testament to"];

function numbersIn(value: string): string[] {
  return (value.match(/\d[\d.,:]*\d|\d/g) ?? []).map((n) => n.replace(/:/g, ".").replace(/,(?=\d{3}\b)/g, "").replace(/([.:])00$/, "").replace(/(\.\d)0$/, "$1").replace(/^0+(?=\d)/, ""));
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
  const strips = pack.places.filter((p) => draft.picks.some((n) => norm(n) === norm(p.name))).map((p) => `${p.details?.when} ${p.details?.price} ${p.details?.lineup ?? ""}`).join("\n");
  const visible = prose(`${everything}\n\n${strips}`).replace(/^\s*\d+\.\s/gm, " ");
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

  if (spec.minPlaces >= 5) {
    const opening = words(prose(draft.body.split(/^## /m)[0])).length;
    if (opening < 110) problems.push(`The introduction is ${opening} words, needs 110: set the scene, say what is new, name the ones that matter`);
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

export const PICK = /^\[\[pick: (.+?)\]\]$/gm;
const PASS_THE_BUCK = /\bcheck (?:with|the|their|its|before|prices?|times?)\b|\bconfirm (?:with|before|directly)\b/gi;

const count = (value: string, pattern: RegExp) => (value.match(pattern) ?? []).length;

const photoProblem = (label: string, photo: Photo | null | undefined): string | null => {
  if (!photo?.image || !photo.alt || !photo.credit || !photo.source) return `${label}: the picture needs a file, alt text, credit and source`;
  if (!photo.image.startsWith("/images/") || photo.image.includes("..") || !fs.existsSync(path.join(process.cwd(), "public", photo.image))) return `${label}: photo file not found in public: ${photo.image}`;
  if (/[{}<>]/.test(photo.alt + photo.credit) || !/^https:\/\//.test(photo.source)) return `${label}: photo alt, credit or source is malformed`;
  return null;
};

/** What separates a guide people use from a list somebody generated. */
export function craftProblems(idea: Idea, draft: Draft, pack: Pack, photo: Photo | null | undefined): string[] {
  const problems: string[] = [];
  const body = draft.body ?? "";
  const spec = FORMATS[idea.format];

  const hero = photoProblem("Main photo", photo);
  if (hero) problems.push(photo ? hero : "No photo: every piece needs a picture with alt text, credit and source");

  const marks = [...body.matchAll(PICK)];
  const openers = new Map<string, string>();
  const photos = new Set<string>();
  let unpriced = 0;
  for (const name of draft.picks) {
    const place = pack.places.find((p) => norm(p.name) === norm(name));
    const d = place?.details;
    if (!d?.when || !d.where || !d.price || !d.book) { problems.push(`${name}: needs when, where, price and a booking link`); continue; }
    if (/[{}<>]/.test(Object.values(d).join(""))) problems.push(`${name}: details contain code`);
    if (!d.bestFor) problems.push(`${name}: needs a "best for" line`);
    // A date a year out may have no price yet. Saying so is useful; saying nothing, or "check", is not.
    if (!/£|\bfree\b/i.test(d.price)) {
      if (/\bsold out\b|\b(not|no)\b.*\b(announced|published|on sale)\b|\bon sale\b/i.test(d.price)) unpriced++;
      else problems.push(`${name}: no actual price. Find it, or say plainly that it is sold out or not announced`);
    }
    if (place!.photo) {
      const bad = photoProblem(name, place!.photo);
      if (bad) problems.push(bad);
      if (photos.has(place!.photo.image)) problems.push(`${name}: uses the same photo as another entry`);
      photos.add(place!.photo.image);
    }
    if (!place!.urls.some((u) => canonicalUrl(u) === canonicalUrl(d.book))) problems.push(`${name}: the booking link is not a page you opened`);
    else if (ROUNDUPS.includes(siteOf(d.book))) problems.push(`${name}: links to a round-up. Use the venue, organiser or ticket seller`);

    const index = marks.findIndex((m) => norm(m[1]) === norm(name));
    if (index < 0) { problems.push(`${name}: put [[pick: ${name}]] on its own line under its heading`); continue; }
    const rest = body.slice(marks[index].index! + marks[index][0].length);
    const entry = words(prose(rest.split(/^#{2,3}\s|^\[\[pick: /m)[0]));
    if (entry.length < spec.minPickWords) problems.push(`${name}: only ${entry.length} words, needs ${spec.minPickWords}. Its history, the setting, who has played or who runs it, what it is like, where things stand now`);
    if (entry.length > 190) problems.push(`${name}: ${entry.length} words. Tighten to under 190`);
    const opener = entry.slice(0, 2).join(" ").toLowerCase();
    if (openers.has(opener)) problems.push(`${name} opens the same way as ${openers.get(opener)}: "${opener}"`);
    openers.set(opener, name);
  }
  if (draft.picks.length && photos.size < Math.floor(draft.picks.length * spec.pickPhotos)) problems.push(`Only ${photos.size} entries have a photo, needs ${Math.floor(draft.picks.length * spec.pickPhotos)}`);
  if (unpriced > Math.max(1, draft.picks.length / 2)) problems.push(`${unpriced} entries have no price. Over half the list must have a figure`);
  for (const mark of marks) if (!draft.picks.some((name) => norm(name) === norm(mark[1]))) problems.push(`[[pick: ${mark[1]}]] is not in picks`);

  const text = [draft.excerpt, body, ...draft.faq.map((f) => f.a)].join("\n");
  const buck = text.match(PASS_THE_BUCK);
  if (buck) problems.push(`Passes the work to the reader: ${[...new Set(buck)].join(", ")}. Find the answer or leave it out`);
  const visible = prose(body);
  const scale = Math.max(1, words(visible).length / 1200);
  const habits: [string, number, number][] = [
    ["sentences starting 'If you'", count(visible, /(?:^|[.!?:]\s+)If (?:you|that|your)\b/gm), 2],
    ["'X, not Y' constructions", count(visible, /,\s+not\s+\w/g), 1],
    ["orders starting Don't, Skip, Go or Take", count(visible, /(?:^|[.!?]\s+)(?:Don['’]t|Skip|Go|Take|Wear|Pick)\b/gm), 4],
    ["one-line paragraphs", body.split(/\n\s*\n/).filter((p) => !/^[#|\-[*>]/.test(p.trim()) && words(prose(p)).length > 0 && words(prose(p)).length < 9).length, 0],
    ["tables", count(body, /^\|[\s:|-]+\|$/gm), 1],
  ];
  for (const [label, found, limit] of habits) if (found > Math.round(limit * scale)) problems.push(`Tic: ${found} ${label}, limit ${Math.round(limit * scale)}`);

  const method = body.split(/^## /m).find((part) => /^(How we chose|Sources)/i.test(part));
  if (method && words(prose(method)).length > 60) problems.push("The method note is over 60 words. Nobody came for that");
  return problems;
}
