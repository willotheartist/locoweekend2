import londonRoutes from "../src/lib/london-routes.json";
import type { Format } from "./config";
import { daysAgo, today } from "./text";
import type { Idea, PageMap } from "./types";

/** Permanent London pages: one address each, rewritten on a rhythm. Listed in order of importance. */
interface Standing { slug: string; format: Format; category: string; keyword: string; title: string; angle: string; everyDays: number }

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const capital = (value: string) => value[0].toUpperCase() + value.slice(1);

export function standingPages(now = new Date()): Standing[] {
  const month = now.getUTCMonth();
  const daysLeft = new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).getUTCDate() - now.getUTCDate();
  // From three weeks out, next month matters more than what is left of this one.
  const offset = daysLeft <= 21 ? 1 : 0;
  const target = new Date(Date.UTC(now.getUTCFullYear(), month + offset, 1));
  const monthName = MONTHS[target.getUTCMonth()];
  const festivalYear = month >= 9 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();

  return [
    { slug: "things-to-do-in-london-this-weekend", format: "weekend", category: "Culture", everyDays: 6, keyword: "things to do in london this weekend",
      title: "Things to Do in London This Weekend", angle: "The Sauce: a tight edit of what is worth leaving the house for on the coming Friday, Saturday and Sunday." },
    { slug: "london-gigs-this-week", format: "gigs", category: "Music", everyDays: 6, keyword: "london gigs this week",
      title: "The Best London Gigs This Week", angle: "Small rooms first. Include acts worth seeing before they get big." },
    { slug: `things-to-do-in-london-in-${monthName}`, format: "weekend", category: "Culture", everyDays: 10, keyword: `things to do in london in ${monthName}`,
      title: `Things to Do in London in ${capital(monthName)} ${target.getUTCFullYear()}`, angle: "The whole month in one page: dated events, last chances and what to book now." },
    { slug: "london-festivals", format: "festivals", category: "Music", everyDays: 21, keyword: `london festivals ${festivalYear}`,
      title: `London Festivals ${festivalYear}`, angle: "Every London festival worth knowing about, with confirmed dates, line-ups so far and ticket prices. Say plainly what is not announced yet." },
    { slug: "free-things-to-do-in-london", format: "weekend", category: "Culture", everyDays: 14, keyword: "free things to do in london",
      title: "Free Things to Do in London", angle: "Actually free, not free with a drink. Mix dated events with places that are always free." },
    { slug: "new-restaurants-and-bars-in-london", format: "openings", category: "Food & Drink", everyDays: 14, keyword: "new restaurants and bars london",
      title: "New Restaurants and Bars in London", angle: "Just Opened: what is new, who is behind it, what it costs and whether the critics agree." },
    { slug: "london-date-ideas", format: "best-places", category: "Culture", everyDays: 60, keyword: "london date ideas",
      title: "London Date Ideas That Aren't Just Dinner", angle: "Sorted by budget and nerve: first date, fifth date, skint date." },
    ...Object.entries(londonRoutes).filter(([, route]) => route.path.startsWith("areas/")).map(([slug, route]) => ({
      slug, format: "neighbourhood" as const, category: "Travel", everyDays: 90, keyword: `things to do in ${route.label.toLowerCase()}`,
      title: `Things to Do in ${route.label}`, angle: `${route.label} as a place people use: where to eat, drink, hear music and shop, street by street, with prices.`,
    })),
  ];
}

/** Puts every permanent page that is due back in the queue, most important first. */
export function dueStanding(map: PageMap, now = new Date()): Idea[] {
  const due: Idea[] = [];
  for (const { everyDays, ...page } of standingPages(now)) {
    let idea = map.ideas.find((i) => i.slug === page.slug);
    if (idea?.writtenAt && daysAgo(idea.writtenAt) < everyDays) continue;
    // Give a page that failed its checks two days before spending on it again.
    if (idea?.status === "held" && idea.triedAt && daysAgo(idea.triedAt) < 2) continue;
    if (!idea) {
      idea = { ...page, city: "london", silo: "London", cluster: "Permanent pages", why: "Permanent page", score: 100, status: "idea", createdAt: today() };
      map.ideas.push(idea);
    }
    Object.assign(idea, page, { standing: true, status: "idea", expires: undefined });
    due.push(idea);
  }
  return due;
}
