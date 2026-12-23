/**
 * LocoWeekend magazine agent.
 *   pnpm magazine            plan if needed, then research, write, check and file today's pieces
 *   pnpm magazine plan       only research the cities and fill the page map
 *   pnpm magazine status     show the plan and what was held back
 * Optional API version of what the Claude agent does in chat with desk.ts. It writes files and never commits or deploys.
 */
import fs from "node:fs";
import path from "node:path";
import { getArticleBySlug, getArticleHref } from "../src/lib/articles";
import { CITIES, FORMATS, settings, type Format } from "./config";
import { editorProblems, ruleProblems } from "./check";
import { ticketmasterPages } from "./events";
import { BudgetError, createLlm, type Llm } from "./llm";
import { findPhoto } from "./photo";
import { choose, citiesForRun, formatNeed, needsScouting, openIdeas, scout } from "./plan";
import { publish } from "./publish";
import { packProblems, research } from "./research";
import { dueStanding } from "./standing";
import { loadMap, saveMap } from "./state";
import type { Draft, Idea, Page } from "./types";
import { daysAgo, today } from "./text";
import { linkTargets, write } from "./write";

export interface Filed { idea: Idea; draft: Draft; quality: number; sources: number; photo: boolean; notes: string[] }

/** One piece, start to finish. Returns the reasons if it is not good enough to file. */
export async function producePiece(llm: Llm, idea: Idea, events: Page[], fetcher: typeof fetch = fetch): Promise<Filed | string[]> {
  const pack = await research(llm, idea, ["gigs", "festivals", "weekend", "news"].includes(idea.format) ? events : []);
  const thin = packProblems(idea, pack);
  if (thin.length) return thin;

  const links = linkTargets(idea);
  let draft = await write(llm, idea, pack, links);
  for (let round = 0; ; round++) {
    let problems = await ruleProblems(idea, draft, pack, links);
    let quality = 0;
    if (!problems.length) ({ problems, quality } = await editorProblems(llm, idea, draft, pack));
    if (!problems.length) {
      const city = CITIES[idea.city].name;
      const notes: string[] = [];
      let photo = null;
      try {
        photo = await findPhoto(llm, idea.slug, [...draft.picks.slice(0, 2).map((p) => `${p} ${city}`), `${idea.keyword}`, city], `${draft.title} (${city})`, fetcher);
      } catch (error) {
        // A missing picture is not worth losing a finished piece; the site falls back to its generated card.
        notes.push(`Photo search failed: ${(error as Error).message}`);
      }
      publish(idea, draft, photo);
      return { idea, draft, quality, sources: new Set(pack.facts.map((f) => f.url)).size, photo: !!photo, notes };
    }
    if (round >= settings.maxRepairs) return problems;
    console.log(`  rewriting: ${problems.length} problem(s), first: ${problems[0].slice(0, 160)}`);
    draft = await write(llm, idea, pack, links, { draft, problems });
  }
}

/** Old evergreen guides written by the agent go back in the queue. */
export function queueRefreshes(ideas: Idea[]) {
  for (const idea of ideas) {
    if (idea.status === "written" && !idea.standing && ["best-places", "neighbourhood"].includes(idea.format) && idea.writtenAt
      && daysAgo(idea.writtenAt) > settings.refreshAfterDays && getArticleBySlug(idea.slug)) idea.status = "idea";
  }
}

export function report(filed: Filed[], held: Idea[], spent: number, stopped?: string): string {
  const lines = [`Merge this pull request to publish. Delete a file from it to drop that piece.`, "", `## Ready (${filed.length})`, ""];
  for (const f of filed) {
    const article = getArticleBySlug(f.idea.slug);
    lines.push(`- **${f.draft.title}** \`${article ? getArticleHref(article) : f.idea.slug}\``,
      `  ${CITIES[f.idea.city].name}, ${f.idea.format}. ${f.sources} source pages, editor score ${f.quality}/10${f.photo ? "" : ", no photo found"}`, ...f.notes.map((n) => `  ${n}`));
  }
  if (held.length) lines.push("", `## Held back (${held.length})`, "", ...held.flatMap((i) => [`- ${i.title}`, ...(i.heldReasons ?? []).slice(0, 4).map((r) => `  - ${r.replace(/\s+/g, " ").slice(0, 220)}`)]));
  if (stopped) lines.push("", `Stopped early: ${stopped}`);
  lines.push("", `Estimated model spend: $${spent.toFixed(2)}`);
  // Model-written text must not ping anyone on GitHub.
  return lines.join("\n").replace(/@(?=\w)/g, "@\u200b") + "\n";
}

async function main() {
  const command = process.argv[2] ?? "run";
  const map = loadMap();
  if (command === "status") {
    for (const key of Object.keys(CITIES)) {
      const open = openIdeas(map, key).sort((a, b) => b.score - a.score);
      console.log(`\n${CITIES[key].name}: ${open.length} ideas ready`);
      for (const i of open.slice(0, 15)) console.log(`  ${String(i.score).padStart(3)}  ${i.format.padEnd(13)} ${i.title}  [${i.cluster}]`);
    }
    const held = map.ideas.filter((i) => i.status === "held");
    if (held.length) console.log(`\nHeld back:\n${held.slice(-15).map((i) => `  ${i.title}: ${i.heldReasons?.[0]}`).join("\n")}`);
    return;
  }
  if (command !== "run" && command !== "plan") throw new Error(`Unknown command "${command}". Use run, plan or status.`);
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set.");

  const llm = createLlm();
  const cities = command === "plan" ? Object.keys(CITIES) : citiesForRun(map, settings.piecesPerRun);
  const events: Record<string, Page[]> = {};
  const filed: Filed[] = [];
  const held: Idea[] = [];
  let stopped: string | undefined;
  let failures = 0;
  queueRefreshes(map.ideas);

  try {
    for (const key of new Set(cities)) {
      try { events[key] = await ticketmasterPages(CITIES[key]); }
      catch (error) { events[key] = []; console.warn(`No event feed for ${key}: ${(error as Error).message}`); }
      if (command === "plan" || needsScouting(map, key)) {
        console.log(`Scouting ${CITIES[key].name}`);
        const wanted = (Object.entries(formatNeed(map)) as [Format, number][]).filter(([f, n]) => n > 0.5 && FORMATS[f].weekly >= 4).map(([f]) => f);
        console.log(`  ${(await scout(llm, map, key, events[key], wanted)).length} new ideas`);
        saveMap(map);
      }
    }
    if (command === "run") {
      map.runs++;
      // Permanent pages take at most half the run, so fresh pieces always get out too.
      const standing = dueStanding(map).slice(0, Math.ceil(settings.piecesPerRun / 2));
      for (const idea of [...standing, ...choose(map, cities.slice(standing.length))]) {
        console.log(`${idea.format}: ${idea.title}`);
        try {
          const result = await producePiece(llm, idea, events[idea.city] ?? []);
          if (Array.isArray(result)) {
            Object.assign(idea, { status: "held", heldReasons: result, triedAt: today() });
            held.push(idea);
            console.log(`  held: ${result[0]}`);
          } else {
            Object.assign(idea, { status: "written", writtenAt: today(), heldReasons: undefined });
            filed.push(result);
            console.log(`  filed, ${result.quality}/10`);
          }
        } catch (error) {
          if (error instanceof BudgetError) throw error;
          failures++; // stays an idea, so the next run tries again
          console.error(`  failed: ${(error as Error).message}`);
        }
        saveMap(map);
      }
    }
  } catch (error) {
    if (!(error instanceof BudgetError)) throw error;
    stopped = error.message;
    console.warn(stopped);
  }
  saveMap(map);
  const summary = report(filed, held, llm.spent(), stopped);
  if (process.env.MAGAZINE_REPORT) fs.writeFileSync(path.resolve(process.env.MAGAZINE_REPORT), summary);
  console.log(`\n${summary}`);
  if (failures && !filed.length && !held.length) throw new Error("Every piece failed. See the errors above.");
}

if (process.argv[1] && path.basename(process.argv[1]) === "run.ts") {
  main().catch((error) => { console.error((error as Error).message); process.exit(1); });
}
