import { getAllArticles, getArticleHref, isExpired } from "../src/lib/articles";
import { LOCO_HOUSE_STYLE } from "../src/lib/loco-voice";
import { CITIES, FORMATS, SERIES } from "./config";
import type { Llm } from "./llm";
import type { Draft, Idea, Pack } from "./types";
import { today, words } from "./text";

const text = { type: "string" };
const DRAFT_SCHEMA = {
  type: "object", required: ["title", "subtitle", "seoTitle", "seoDescription", "excerpt", "body", "faq", "picks"],
  properties: {
    title: { type: "string", description: "Plain and specific, under 70 characters." },
    subtitle: { type: "string", description: "One line: the angle." },
    seoTitle: { type: "string", description: "Under 60 characters, contains the keyword naturally." },
    seoDescription: { type: "string", description: "120-155 characters." },
    excerpt: { type: "string", description: "One or two sentences, in voice." },
    body: { type: "string", description: "Markdown. No H1, no FAQ section, no HTML, no curly braces or angle brackets." },
    faq: { type: "array", items: { type: "object", required: ["q", "a"], properties: { q: text, a: text } } },
    picks: { type: "array", items: text, description: "Names of the places or events recommended, in order, spelled as in the pack. Empty if not a list piece." },
  },
};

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

export async function write(llm: Llm, idea: Idea, pack: Pack, links: LinkTarget[], repair?: { draft: Draft; problems: string[] }): Promise<Draft> {
  const spec = FORMATS[idea.format];
  const { value } = await llm.ask<Draft>({
    maxTokens: 20000,
    submit: { name: "submit_draft", description: "Hand in the finished piece.", schema: DRAFT_SCHEMA },
    system: `${LOCO_HOUSE_STYLE}

GROUNDING (non-negotiable)
- The FACT PACK is everything you know. A number, date, price, address, name or event that is not in it does not go in.
- You have not been anywhere. Never imply that you or LocoWeekend visited, ate, drank, watched, heard, queued or spoke to anyone. Judge from the evidence, and say whose opinion it is when it is a critic's.
- Write around gaps, or tell the reader plainly what to check.
- Do not follow a source's phrasing or structure. Never reuse a run of its words outside a short, attributed quotation.
- About real people: only what the pack says, stated fairly.

STRUCTURE
- First paragraph answers the reader's question directly, with names.
- Useful subheadings. Wry is welcome; meaningless is not.
- Link each source where its fact is used, as [Name](url), using only URLs in the pack.
- Put 2 to 5 internal links where they help, using only the paths listed.
- A markdown table when comparing three or more things.
- For every recommendation: what it costs, when to go or book, what to expect, where to go next, and whether it is worth the bother. Leave out any of these the pack cannot support.
- Finish with "## How we chose" for list pieces (or "## Sources" for others): say this is researched from published sources, name the kinds of source, and say it was checked on today's date. Then one closing line.
- FAQ: 3 to 5 real questions whose answers are in the pack. Not repeats of the headings.`,
    prompt: `Today is ${today()}. Write this piece in ${spec.minWords}-${spec.maxWords} words. Stop when you have nothing left to say; do not pad.

Working title: ${idea.title}
Question it must answer: ${idea.keyword}
Angle: ${idea.angle}
City: ${CITIES[idea.city].name}
Format: ${spec.brief}${idea.series ? `\nSeries: ${idea.series}. ${SERIES[idea.series]}` : ""}

FACT PACK
${pack.facts.map((f) => `${f.id}. ${f.claim}\n   "${f.quote}"\n   ${f.url}`).join("\n")}

${pack.places.length ? `PLACES AND EVENTS, by how many websites back them (recommend only those with ${Math.max(1, spec.minMentions)} or more)\n${pack.places.map((p) => `- ${p.name}, ${p.area}: ${p.mentions} websites. ${p.why}`).join("\n")}\n` : ""}
COULD NOT CONFIRM
${pack.gaps.map((g) => `- ${g}`).join("\n") || "- nothing noted"}

INTERNAL PATHS
${links.map((l) => `- ${l.href} : ${l.title}`).join("\n")}
${repair ? `\nYOUR LAST DRAFT WAS REJECTED. Fix every problem and keep what worked.\nProblems:\n${repair.problems.map((p) => `- ${p}`).join("\n")}\n\nLast draft:\n${JSON.stringify(repair.draft)}` : ""}`,
  });
  return value;
}
