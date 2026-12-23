import { FORMATS } from "./config";
import type { Idea, Pack } from "./types";
import { siteOf } from "./text";

/** Returns the reasons this pack is too thin to write from. Empty means go. */
export function packProblems(idea: Idea, pack: Pack): string[] {
  const spec = FORMATS[idea.format];
  const problems: string[] = [];
  const domains = new Set(pack.facts.map((f) => siteOf(f.url))).size;
  const strong = pack.places.filter((p) => p.mentions >= spec.minMentions).length;
  if (pack.facts.length < spec.minFacts) problems.push(`Only ${pack.facts.length} verified facts (needs ${spec.minFacts})`);
  if (domains < spec.minDomains) problems.push(`Only ${domains} source websites (needs ${spec.minDomains})`);
  if (strong < spec.minPlaces) problems.push(`Only ${strong} places or events with enough sources (needs ${spec.minPlaces})`);
  return problems;
}
