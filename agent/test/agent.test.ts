import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { before, test } from "node:test";
import type { Draft, Idea, PageMap, Photo } from "../types";
import type { Work } from "../desk";

// Work in a copy of the articles so a test can never write into the real site.
const repo = process.cwd();
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "magazine-"));
fs.cpSync(path.join(repo, "src/content/articles"), path.join(sandbox, "src/content/articles"), { recursive: true });
process.chdir(sandbox);

type Mods = typeof import("../research") & typeof import("../check") & typeof import("../plan") & typeof import("../publish") & typeof import("../desk");
let m: Mods;
before(async () => {
  fs.mkdirSync("public/images/london", { recursive: true });
  for (const f of ["x", ...Array(10).keys()]) fs.writeFileSync(`public/images/london/${f}.jpg`, "jpeg");
  m = Object.assign({}, await import("../research"), await import("../check"), await import("../plan"), await import("../publish"), await import("../desk")) as Mods;
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const NAMES = ["Alder Cafe", "Birch Kitchen", "Cedar Rooms", "Dogwood Bakery", "Elder Counter", "Fir Canteen", "Gorse Grill", "Hazel House", "Ivy Oven", "Juniper Stand"];
const SITES = ["https://one.example.com/a", "https://www.two.org/list", "https://three.co.uk/eat", "https://four.net/guide", "https://five.eu/food"];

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
    body: `Start at ${NAMES.join(", ")}. The first costs £11.50. ${links}. ${filler(100, "intro")}.\n\n## Where first\n\n${filler(700, "alpha")}\n\nSee [London](/london) and [our pubs](/articles/top-30-pubs-in-london).\n\n## Where next\n\n${filler(700, "beta")}\n\n## How we chose\n\nResearched from published sources, checked today.`,
    faq: [{ q: "What does lunch cost?", a: "From £11.50." }], picks: NAMES, ...over,
  };
}
const PHOTO: Photo = { image: "/images/london/x.jpg", alt: "A cafe", credit: "Jo, CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:X.jpg" };
function work(over: Partial<Work> = {}): Work {
  return { ...rawPack(), photo: PHOTO, draft: draft(), places: NAMES.map((name) => ({ name, area: "Peckham", why: "lunch", urls: SITES,
    details: { when: "Daily", where: "20 Orchard Street", price: "£11.50", book: SITES[0], bestFor: "a quick lunch" }, photo: { ...PHOTO, image: `/images/london/${NAMES.indexOf(name)}.jpg` } })), ...over };
}
const pack = (over: Partial<Work> = {}) => m.packFrom(work(over));
const LINKS = [{ href: "/london", title: "London" }, { href: "/articles/top-30-pubs-in-london", title: "Pubs" }];
const check = (over: Partial<Draft>) => m.ruleProblems(idea(), draft(over), pack(), LINKS);

test("a thin pack is refused", () => {
  assert.equal(m.packProblems(idea(), pack()).length, 0);
  assert.equal(m.packProblems(idea(), m.packFrom({ ...work(), facts: rawPack().facts.slice(0, 5) })).length, 2);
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

test("rejects a rewrite of our own article", async () => {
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

/** A draft that also satisfies the craft rules. */
function crafted(over: Partial<Draft> = {}): Draft {
  const base = draft();
  const picks = NAMES.map((name, i) => `### ${name}\n\n[[pick: ${name}]]\n\n${filler(100, `pick${"abcdefghij"[i]}`)}`).join("\n\n");
  return { ...base, body: base.body.replace("See [London]", "There is plenty more in our wider guide to [London]").replace("Researched from published sources, checked today.", "Researched today from the published pages of each place.").replace("## Where next", `${picks}\n\n## Where next`), ...over };
}
const craft = (d: Partial<Draft> = {}, w: Partial<Work> = {}) => m.craftProblems(idea(), crafted(d), pack(w), "photo" in w ? w.photo : PHOTO).join("\n");
const withDetails = (details: object) => ({ places: work().places.map((p) => ({ ...p, details: { ...p.details!, ...details } })) });

test("a crafted draft passes every rule", async () => assert.deepEqual(await m.deskCheck(idea(), work({ draft: crafted() })), []));
test("no photo, no piece", () => assert.match(craft({}, { photo: undefined }), /No photo/));
test("a pick needs a real price", () => assert.match(craft({}, withDetails({ price: "Check with the venue" })), /no actual price/));
test("an unannounced price is fine when it is said plainly, but not for most of the list", () => {
  const places = (n: number) => ({ places: work().places.map((p, i) => i < n ? { ...p, details: { ...p.details!, price: "Not announced yet" } } : p) });
  assert.equal(craft({}, places(4)), "");
  assert.match(craft({}, places(6)), /no price. Over half/);
});
test("thin entries, missing photos and repeated openings are caught", () => {
  const thin = crafted().body.replace(filler(100, "picka"), filler(60, "picka"));
  assert.match(craft({ body: thin }), /Alder Cafe: only 60 words/);
  assert.match(craft({}, { places: work().places.map(({ photo, ...p }) => { void photo; return p; }) }), /Only 0 entries have a photo/);
  assert.match(craft({}, { places: work().places.map((p) => ({ ...p, photo: PHOTO })) }), /same photo/);
  assert.match(craft({}, withDetails({ bestFor: "" })), /best for/);
  assert.match(craft({ body: crafted().body.replaceAll(/pick[a-j](\w\w) pick[a-j](\w\w) /g, "same words $1 $2 ") }), /opens the same way/);
});
test("a pick must link past the round-ups", () => {
  const w = work(); const urls = [...SITES, "https://londonist.com/x"];
  assert.match(craft({}, { places: w.places.map((p) => ({ ...p, urls, details: { ...p.details!, book: "https://londonist.com/x" } })) }), /round-up/);
  assert.match(craft({}, withDetails({ book: "https://never-opened.com" })), /not a page you opened/);
});
test("passing the work to the reader and verbal tics are caught", () => {
  assert.match(craft({ excerpt: "Check with the venue for prices." }), /Passes the work/);
  assert.match(craft({ body: `${crafted().body}\n\nIf you like it, stay. If you hate it, leave. If you must, run. If you can, sing. If you dare, dance.` }), /Tic: 5 sentences starting/);
  assert.match(craft({ body: `${crafted().body}\n\nYou know who you are.` }), /one-line paragraphs/);
});
test("one vote per website, and no unsourced facts", async () => {
  const urls = [SITES[0], "https://blog.example.com/z", "https://www.locoweekend.com/x"];
  assert.equal(pack({ places: work().places.map((p) => ({ ...p, urls })) }).places[0].mentions, 1);
  assert.match((await m.deskCheck(idea(), work({ facts: [{ claim: "x", quote: "", url: "nope" }] }))).join("\n"), /without a quote/);
});
test("the page it writes compiles, loads and carries the credit", async () => {
  const mdx = m.toMdx(idea(), crafted(), pack(), PHOTO);
  await (await import("@mdx-js/mdx")).compile(mdx);
  assert.equal((mdx.match(/<PickFacts /g) ?? []).length, 10);
  assert.equal((mdx.match(/<PickTop /g) ?? []).length, 10);
  assert.ok(mdx.indexOf("<JumpList ") < mdx.indexOf("<PickTop ") && mdx.includes('"anchor":"alder-cafe"'));
  m.publish(idea(), crafted(), pack(), PHOTO);
  const { getArticleBySlug } = await import("../../src/lib/articles");
  assert.equal(getArticleBySlug("cheap-lunch-in-peckham")?.imageCredit, "Jo, CC BY 4.0");
});
