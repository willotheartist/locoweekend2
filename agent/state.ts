import fs from "node:fs";
import path from "node:path";
import type { Idea, PageMap } from "./types";

export const ROOT = process.cwd();
export const MAP_FILE = path.join(ROOT, "agent/state/page-map.json");

export function loadMap(): PageMap {
  if (!fs.existsSync(MAP_FILE)) return { ideas: [], runs: 0 };
  return JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) as PageMap;
}

export function saveMap(map: PageMap) {
  fs.mkdirSync(path.dirname(MAP_FILE), { recursive: true });
  fs.writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
}

export function findIdea(map: PageMap, slug: string): Idea | undefined {
  return map.ideas.find((idea) => idea.slug === slug);
}
