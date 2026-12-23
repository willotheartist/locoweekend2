import fs from "node:fs";
import path from "node:path";
import type { Llm } from "./llm";
import { siteOf } from "./text";

const CLIENT = "LocoWeekendMagazine/1.0 (+https://locoweekend.com)";
const LICENCE = /^(cc0|public domain|cc by(-sa)? [1-4]\.0)/i;

export interface Photo { image: string; credit: string }

interface CommonsPage {
  imageinfo?: { width: number; height: number; mime: string; thumburl?: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[];
}

const plain = (html = "") => html.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&[#\w]+;/g, " ").replace(/[<>{}[\]()*_`]/g, "").replace(/\s+/g, " ").trim();

/** A freely licensed Wikimedia Commons photo, credited. Returns null rather than something that does not fit. */
export async function findPhoto(llm: Llm, slug: string, queries: string[], subject: string, fetcher: typeof fetch = fetch): Promise<Photo | null> {
  for (const query of queries.slice(0, 4)) {
    const params = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", generator: "search", gsrnamespace: "6", gsrlimit: "8",
      gsrsearch: `${query} filetype:bitmap`, prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1600",
    });
    const response = await fetcher(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": CLIENT }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) continue;
    const data = (await response.json()) as { query?: { pages?: CommonsPage[] } };
    let looked = 0;
    for (const page of data.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      const licence = plain(info?.extmetadata?.LicenseShortName?.value);
      if (!info?.thumburl || info.mime !== "image/jpeg" || info.width < 1400 || info.width <= info.height || !LICENCE.test(licence)) continue;
      if (siteOf(info.thumburl) !== "wikimedia.org" || looked++ >= 3) continue;
      if (!(await llm.looksRight(info.thumburl, subject))) continue;

      const file = await fetcher(info.thumburl, { headers: { "User-Agent": CLIENT }, signal: AbortSignal.timeout(30_000) });
      if (!file.ok) continue;
      const image = `/images/agent/${slug}.jpg`;
      const target = path.join(process.cwd(), "public", image);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(await file.arrayBuffer()));
      const author = plain(info.extmetadata?.Artist?.value).slice(0, 80) || "Unknown";
      const source = new URL(info.descriptionurl).href.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\*/g, "%2A");
      return { image, credit: `Photo: ${author}, ${licence}, via [Wikimedia Commons](${source}). Resized.` };
    }
  }
  return null;
}
