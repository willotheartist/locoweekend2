/**
 * The newsroom desk: what the Claude agent runs in chat. No API key needed.
 *   pnpm desk next [count]          what to write now, with the brief for each piece
 *   pnpm desk ideas <file.json>     add researched ideas to the page map (duplicates are dropped)
 *   pnpm desk check <slug> <work.json>   run every rule on a draft
 *   pnpm desk file <slug> <work.json>    check, then write the page
 *   pnpm desk hold <slug> <reason>  park a piece that is not good enough
 * work.json: { facts: [{claim, quote, url}], places: [{name, area, why, urls, details: {when, where, price, book, bestFor, lineup}, photo: {image, alt, credit, source}}],
 *   gaps: [], photo: {image, alt, credit, source}, draft: {...} }
 */
import fs from "node:fs";
import { getArticleBySlug, getArticleHref } from "../src/lib/articles";
import londonRoutes from "../src/lib/london-routes.json";
import { craftProblems, ruleProblems } from "./check";
import { CITIES, CITY_ROTATION, FORMATS, SERIES, settings } from "./config";
import { addIdeas, choose, formatNeed, openIdeas, type RawIdea } from "./plan";
import { publish } from "./publish";
import { packProblems } from "./research";
import { dueStanding } from "./standing";
import { findIdea, loadMap, saveMap } from "./state";
import { siteOf, today } from "./text";
import type { Draft, Fact, Idea, Pack, Photo, Place } from "./types";
import { linkTargets } from "./links";

export interface Work { facts: Omit<Fact, "id">[]; places: Place[]; gaps?: string[]; draft: Draft; photo?: Photo }

const isWeb = (url: string) => /^https?:\/\/[^\s]+$/.test(url) && URL.canParse(url) && siteOf(url) !== "locoweekend.com";

/** Popularity is counted here from the pages listed, one vote per website. */
export function packFrom(work: Work): Pack {
  const rejected: string[] = [];
  const facts = (work.facts ?? []).filter((f) => {
    const ok = !!f.claim?.trim() && !!f.quote?.trim() && isWeb(f.url ?? "");
    if (!ok) rejected.push(`Fact without a quote or a real source: ${f.claim}`);
    return ok;
  }).map((f, i) => ({ ...f, id: `F${i + 1}` }));
  const places = (work.places ?? []).map((p) => {
    const urls = (p.urls ?? []).filter(isWeb);
    const domains = [...new Set(urls.map(siteOf))];
    return { ...p, urls, domains, mentions: domains.length };
  }).sort((a, b) => b.mentions - a.mentions);
  return { facts, places, gaps: work.gaps ?? [], pages: [], rejected };
}

export async function deskCheck(idea: Idea, work: Work): Promise<string[]> {
  const pack = packFrom(work);
  const problems = [...pack.rejected, ...packProblems(idea, pack)];
  if (!work.draft) return [...problems, "No draft"];
  return [...problems, ...(await ruleProblems(idea, work.draft, pack, linkTargets(idea))), ...craftProblems(idea, work.draft, pack, work.photo)];
}

function brief(idea: Idea) {
  const { weekly, ...rules } = FORMATS[idea.format];
  void weekly;
  const existing = getArticleBySlug(idea.slug);
  return {
    slug: idea.slug, title: idea.title, keyword: idea.keyword, angle: idea.angle, format: idea.format, rules,
    ...(idea.series ? { series: `${idea.series}: ${SERIES[idea.series]}` } : {}), ...(idea.expires ? { expires: idea.expires } : {}),
    address: idea.slug in londonRoutes ? `/london/${londonRoutes[idea.slug as keyof typeof londonRoutes].path}` : `/articles/${idea.slug}`,
    rewriteOf: existing ? getArticleHref(existing) : undefined,
    internalLinks: linkTargets(idea).map((l) => `${l.href} (${l.title})`),
  };
}

const readJson = <T>(file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as T;

async function main() {
  const [command, first, ...rest] = process.argv.slice(2);
  const map = loadMap();
  const need = () => {
    const idea = findIdea(map, first ?? "");
    if (!idea) throw new Error(`No piece called "${first}" in the plan. Run: pnpm desk next`);
    return idea;
  };

  if (command === "next") {
    const count = first ? Number(first) : settings.piecesPerRun;
    if (!Number.isInteger(count) || count < 1 || count > 40) throw new Error("Count must be a whole number from 1 to 40");
    const standing = dueStanding(map).slice(0, Math.ceil(count / 2));
    const cities = Array.from({ length: count - standing.length }, (_, i) => CITY_ROTATION[i % CITY_ROTATION.length]);
    const fresh = choose(map, cities);
    saveMap(map);
    console.log(JSON.stringify({
      today: today(), pieces: [...standing, ...fresh].map(brief), ideasNeeded: Math.max(0, settings.minBacklog + cities.length - openIdeas(map).length),
      formatsBehind: Object.entries(formatNeed(map)).filter(([, n]) => n > 0.5).map(([f]) => f),
      alreadyPlanned: map.ideas.filter((i) => !i.standing).slice(-150).map((i) => i.title),
    }, null, 2));
  } else if (command === "ideas") {
    const added = addIdeas(map, CITY_ROTATION[0], readJson<RawIdea[]>(first));
    saveMap(map);
    console.log(`Added ${added.length}:\n${added.map((i) => `  ${i.slug} (${i.format})`).join("\n")}`);
  } else if (command === "check" || command === "file") {
    const idea = need();
    const work = readJson<Work>(rest[0]);
    const problems = await deskCheck(idea, work);
    if (problems.length) {
      console.log(`NOT READY\n${problems.map((p) => `- ${p}`).join("\n")}`);
      process.exitCode = 1;
      return;
    }
    if (command === "check") return console.log("READY");
    const file = publish(idea, work.draft, packFrom(work), work.photo!);
    Object.assign(idea, { status: "written", writtenAt: today(), heldReasons: undefined });
    saveMap(map);
    console.log(`Filed ${file}\nAddress ${getArticleHref(getArticleBySlug(idea.slug)!)}  City ${CITIES[idea.city].name}`);
  } else if (command === "hold") {
    Object.assign(need(), { status: "held", heldReasons: [rest.join(" ") || "Held"], triedAt: today() });
    saveMap(map);
    console.log("Held");
  } else throw new Error("Use: next, ideas, check, file or hold");
}

if (process.argv[1]?.endsWith("desk.ts")) main().catch((error) => { console.error((error as Error).message); process.exit(1); });
