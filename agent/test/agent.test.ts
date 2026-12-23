import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { before, test } from "node:test";
import type { Draft, Idea, Page, PageMap } from "../types";

// Work in a copy of the articles so a test can never write into the real site.
const repo = process.cwd();
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "magazine-"));
fs.cpSync(path.join(repo, "src/content/articles"), path.join(sandbox, "src/content/articles"), { recursive: true });
process.chdir(sandbox);

type Mods = typeof import("../research") & typeof import("../check") & typeof import("../plan") & typeof import("../publish")
  & typeof import("../run") & typeof import("../llm") & typeof import("../text") & typeof import("../write") & typeof import("../photo") & typeof import("../events");
let m: Mods;
before(async () => {
  m = Object.assign({}, await import("../research"), await import("../check"), await import("../plan"), await import("../publish"),
    await import("../run"), await import("../llm"), await import("../text"), await import("../write"), await import("../photo"), await import("../events")) as Mods;
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const NAMES = ["Alder Cafe", "Birch Kitchen", "Cedar Rooms", "Dogwood Bakery", "Elder Counter"];
const SITES = ["https://one.example.com/a", "https://www.two.org/list", "https://three.co.uk/eat", "https://four.net/guide", "https://five.eu/food"];

function pages(): Page[] {
  return SITES.map((url, s) => ({ url, title: `Site ${s}`, text: NAMES.map((name, i) =>
    `${name} serves a plate of the day number${s}${i} for £${11 + i}.50 at ${20 + i} Orchard Street since ${1990 + s}.`).join("\n") }));
}
function rawPack() {
  return {
    facts: SITES.flatMap((url, s) => NAMES.map((name, i) => ({ claim: `${name} price`, url,
      quote: `${name} serves a plate of the day number${s}${i} for £${11 + i}.50 at ${20 + i} Orchard Street since ${1990 + s}` }))),
    places: NAMES.map((name) => ({ name, area: "Peckham", why: "lunch" })), gaps: ["opening hours"],
  };
}
function idea(over: Partial<Idea> = {}): Idea {
  return { slug: "cheap-lunch-in-peckham", city: "london", format: "best-places", category: "Food & Drink", silo: "Food", cluster: "Cheap eats", keyword: "cheap lunch peckham",
    title: "Cheap Lunch in Peckham", angle: "a", why: "b", score: 80, status: "idea", createdAt: day(0), ...over };
}
/** Distinct filler words, so length checks pass without tripping the originality ones. */
function filler(count: number, seed: string) {
  return Array.from({ length: count }, (_, i) => `${seed}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}`).join(" ");
}
function draft(over: Partial<Draft> = {}): Draft {
  const links = SITES.map((u, i) => `[Source ${["A", "B", "C", "D", "E"][i]}](${u})`).join(" and ");
  return {
    title: "Cheap Lunch in Peckham", subtitle: "Five rooms", seoTitle: "Cheap Lunch in Peckham", seoDescription: "Where to eat for less.", excerpt: "Lunch, sorted.",
    body: `Start at ${NAMES.join(", ")}. The first costs £11.50. ${links}.\n\n## Where first\n\n${filler(500, "alpha")}\n\nSee [London](/london) and [our pubs](/articles/top-30-pubs-in-london).\n\n## Where next\n\n${filler(500, "beta")}\n\n## How we chose\n\nResearched from published sources, checked today.`,
    faq: [{ q: "What does lunch cost?", a: "From £11.50." }], picks: NAMES, ...over,
  };
}
const LINKS = [{ href: "/london", title: "London" }, { href: "/articles/top-30-pubs-in-london", title: "Pubs" }];
const check = (over: Partial<Draft>) => m.ruleProblems(idea(), draft(over), m.verifyPack(rawPack(), pages()), LINKS);

test("facts survive only if their quote is on a page we opened", () => {
  const raw = rawPack();
  raw.facts.push({ claim: "invented", url: SITES[0], quote: "Alder Cafe won three Michelin stars last year" });
  raw.facts.push({ claim: "never opened", url: "https://elsewhere.com/x", quote: "Alder Cafe serves a plate of the day" });
  raw.places.push({ name: "Phantom Diner", area: "Peckham", why: "made up" });
  const pack = m.verifyPack(raw, pages());
  assert.equal(pack.facts.length, 25);
  assert.equal(pack.rejected.length, 3);
  assert.ok(!pack.places.some((p) => p.name === "Phantom Diner"));
});

test("popularity counts websites, not pages, and ignores our own site", () => {
  const p = [...pages().slice(0, 1), { url: "https://blog.example.com/b", title: "", text: "Alder Cafe again" }, { url: "https://locoweekend.com/x", title: "", text: "Alder Cafe" }];
  assert.equal(m.verifyPack(rawPack(), p).places[0].mentions, 1);
});

test("a thin pack is refused before anything is written", () => {
  assert.equal(m.packProblems(idea(), m.verifyPack(rawPack(), pages())).length, 0);
  assert.equal(m.packProblems(idea(), m.verifyPack(rawPack(), pages().slice(0, 1))).length, 3);
});

test("a clean draft passes", async () => assert.deepEqual(await check({}), []));

for (const [name, bad, expected] of [
  ["code in MDX", { body: "x {process.env.SECRET} y" }, /code or HTML/],
  ["an import line", { body: "import fs from 'fs'" }, /code or HTML/],
  ["HTML", { excerpt: "<script>x</script>" }, /code or HTML/],
  ["thin content", { body: "Short." }, /Too thin/],
  ["an unopened source", { excerpt: "See [this](https://evil.example.org/x)." }, /not in the fact pack/],
  ["a javascript link", { excerpt: "See [this](javascript:alert)." }, /not in the fact pack/],
  ["a dead internal link", { excerpt: "See [this](/nope)." }, /does not exist/],
  ["an invented price", { excerpt: "Lunch is £9.75." }, /£9.75/],
  ["an invented visit", { excerpt: "We ate there twice." }, /first-hand/],
  ["an unbacked pick", { picks: [...NAMES, "Phantom Diner"] }, /enough independent sources/],
] as [string, Partial<Draft>, RegExp][]) {
  test(`rejects ${name}`, async () => assert.match((await check(bad)).join("\n"), expected));
}

test("rejects text copied from a source or from our own site", async () => {
  const lifted = "Alder Cafe serves a plate of the day number00 for £11.50 at 20 Orchard Street since 1990";
  assert.match((await check({ body: `${draft().body}\n\n${lifted}` })).join("\n"), /word for word/);
  const own = fs.readFileSync("src/content/articles/madrid/best-bookshops-in-madrid.mdx", "utf8").split("};")[1].replace(/\]\([^)]*\)/g, "]").replace(/[[\]]/g, "");
  assert.match((await check({ body: own })).join("\n"), /Repeats our own article "Best Bookshops in Madrid"/);
});

test("the planner drops duplicates, past events and undated gigs", () => {
  const map: PageMap = { ideas: [], runs: 0 };
  const base = { format: "best-places" as const, category: "Culture", silo: "s", cluster: "c", angle: "a", why: "w", score: 50 };
  const added = m.addIdeas(map, "madrid", [
    { ...base, title: "Best Bookshops in Madrid", keyword: "bookshops" },
    { ...base, title: "Cheap Vermouth in Lavapiés", keyword: "vermouth lavapies" },
    { ...base, title: "Another Vermouth Piece", keyword: "Vermouth Lavapiés" },
    { ...base, title: "Old gig", keyword: "old", format: "gigs", expires: day(-1) },
    { ...base, title: "Undated gig", keyword: "undated", format: "gigs" },
    { ...base, title: "This weekend", keyword: "weekend", format: "weekend", expires: day(3) },
  ]);
  assert.deepEqual(added.map((i) => i.slug), ["cheap-vermouth-in-lavapies", "things-to-do-in-madrid-this-weekend"]);
});

test("permanent pages are queued in order, on a rhythm, and rolled to the month ahead", async () => {
  const { dueStanding, standingPages } = await import("../standing");
  const map: PageMap = { ideas: [], runs: 0 };
  const first = dueStanding(map, new Date("2026-12-23T12:00:00Z"));
  assert.equal(first[0].slug, "things-to-do-in-london-this-weekend");
  assert.ok(first.some((i) => i.title === "Things to Do in London in January 2027"));
  assert.ok(first.some((i) => i.title === "London Festivals 2027"));
  Object.assign(first[0], { status: "written", writtenAt: day(-1) });
  Object.assign(first[1], { status: "held", triedAt: day(0) });
  const second = dueStanding(map, new Date("2026-12-23T12:00:00Z")).map((i) => i.slug);
  assert.ok(!second.includes(first[0].slug) && !second.includes(first[1].slug));
  const routes = (await import("../../src/lib/london-routes.json")).default;
  for (const now of ["2027-01-02", "2027-06-15", "2027-11-30"]) for (const p of standingPages(new Date(now))) assert.ok(p.slug in routes, p.slug);
  assert.equal(m.openIdeas(map, "london").length, 0);
});

test("a run spreads itself across formats", () => {
  const ideas = Array.from({ length: 6 }, (_, i) => idea({ slug: `g${i}`, format: "gigs", expires: day(9), score: 90 }))
    .concat([idea({ slug: "o", format: "openings", score: 60 }), idea({ slug: "n", format: "neighbourhood", score: 60 })]);
  assert.ok(new Set(m.choose({ ideas, runs: 0 }, ["london", "london", "london"]).map((i) => i.format)).size > 1);
});

test("event feed becomes verifiable source text and never leaks the key", async () => {
  process.env.TICKETMASTER_API_KEY = "sekrit";
  const city = { name: "London", country: "GB", timezone: "", hub: "", languages: "", weekendSlug: "" };
  const ok = async () => Response.json({ _embedded: { events: [{ name: "Band", url: "https://tm.com/1", dates: { start: { localDate: "2027-01-09", localTime: "19:30:00" } }, _embedded: { venues: [{ name: "EartH" }] } }] } });
  assert.match((await m.ticketmasterPages(city, 60, ok as typeof fetch))[0].text, /Band, Saturday,? 9 January 2027, 19:30, EartH/);
  await assert.rejects(m.ticketmasterPages(city, 60, (async () => new Response("", { status: 401 })) as typeof fetch), (e: Error) => !e.message.includes("sekrit"));
  delete process.env.TICKETMASTER_API_KEY;
});

/** A stand-in for the API that speaks its real response shapes. */
function fakeClient(answers: Record<string, unknown[]>) {
  const calls: string[] = [];
  const usage = { input_tokens: 1000, output_tokens: 500, server_tool_use: { web_search_requests: 1, web_fetch_requests: 5 } };
  let paused = false;
  const client = { messages: {
    create: async () => ({ content: [{ type: "text", text: "YES" }], usage, stop_reason: "end_turn" }),
    stream: (params: { tools: { name: string }[]; messages: unknown[] }) => ({ finalMessage: async () => {
      const name = params.tools[0].name;
      const fetched = name === "submit_pack" ? pages().map((p, i) => ({ type: "web_fetch_tool_result", tool_use_id: `f${i}`,
        content: { type: "web_fetch_result", url: p.url, retrieved_at: null, content: { type: "document", title: p.title, citations: null, source: { type: "text", media_type: "text/plain", data: p.text } } } })) : [];
      if (name === "submit_pack" && !paused) { paused = true; return { content: fetched, usage, stop_reason: "pause_turn" }; }
      calls.push(name);
      return { content: [{ type: "tool_use", id: "t", name, input: answers[name].shift() }], usage, stop_reason: "tool_use" };
    } }),
  } };
  return { client: client as never, calls };
}
const photoFetch = (async (url: string) => String(url).includes("api.php")
  ? Response.json({ query: { pages: [{ title: "File:x", imageinfo: [{ width: 3000, height: 2000, mime: "image/jpeg", thumburl: "https://upload.wikimedia.org/t.jpg",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Rye_Lane_(Peckham).jpg", extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" }, Artist: { value: "<a href='x'>Jo {Smith}</a>" } } }] }] } })
  : new Response("jpeg")) as typeof fetch;

test("whole pipeline: rejects a bad draft, repairs it, files a page that compiles and loads", async () => {
  const good = { unsupported: [], quality: 8, notes: [] };
  const { client, calls } = fakeClient({ submit_pack: [rawPack()], submit_draft: [draft({ excerpt: "We ate there." }), draft()], submit_verdict: [good] });
  const result = await m.producePiece(m.createLlm(client), idea(), [], photoFetch);
  assert.ok(!Array.isArray(result), String(result));
  assert.deepEqual(calls, ["submit_pack", "submit_draft", "submit_draft", "submit_verdict"]);
  const mdx = fs.readFileSync("src/content/articles/london/cheap-lunch-in-peckham.mdx", "utf8");
  await (await import("@mdx-js/mdx")).compile(mdx);
  assert.match(mdx, /Photo: Jo Smith, CC BY-SA 4\.0, via \[Wikimedia Commons\]\(https:\/\/commons\.wikimedia\.org\/wiki\/File:Rye_Lane_%28Peckham%29\.jpg\)/);
  const { getArticleBySlug } = await import("../../src/lib/articles");
  assert.equal(getArticleBySlug("cheap-lunch-in-peckham")?.title, "Cheap Lunch in Peckham");
  assert.match(m.report([result], [], 1), /\/articles\/cheap-lunch-in-peckham/);
});

test("a piece the editor keeps rejecting is held, not filed", async () => {
  const bad = { unsupported: [{ sentence: "x", reason: "y" }], quality: 4, notes: [] };
  const { client } = fakeClient({ submit_pack: [rawPack()], submit_draft: [draft(), draft(), draft()], submit_verdict: [bad, bad, bad] });
  const result = await m.producePiece(m.createLlm(client), idea({ slug: "held-piece" }), [], photoFetch);
  assert.ok(Array.isArray(result));
  assert.ok(!fs.existsSync("src/content/articles/london/held-piece.mdx"));
});

test("the chat desk counts one vote per website and refuses unsourced work", async () => {
  const { deskCheck, packFrom } = await import("../desk");
  const raw = rawPack();
  const work = { ...raw, places: raw.places.map((p) => ({ ...p, urls: SITES })), draft: draft() };
  assert.deepEqual(await deskCheck(idea(), work), []);
  const weak = { ...work, places: work.places.map((p) => ({ ...p, urls: [SITES[0], "https://blog.example.com/z", "https://www.locoweekend.com/x"] })) };
  assert.equal(packFrom(weak).places[0].mentions, 1);
  assert.match((await deskCheck(idea(), weak)).join("\n"), /enough/);
  assert.match((await deskCheck(idea(), { ...work, facts: [{ claim: "x", quote: "", url: "nope" }] })).join("\n"), /without a quote/);
});
