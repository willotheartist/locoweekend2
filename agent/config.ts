/** Everything you are likely to tune lives here. */

export type Format =
  | "gigs" | "festivals" | "openings" | "best-places" | "neighbourhood" | "weekend" | "news" | "trending" | "feature";

export interface FormatSpec {
  /** Pieces we aim for in any 7 days. The planner fills the emptiest format first. */
  weekly: number;
  minWords: number;
  maxWords: number;
  /** Verified facts the research must produce before we are allowed to write. */
  minFacts: number;
  /** Different websites the piece must cite. */
  minDomains: number;
  /** Named places/events that must survive verification (0 = not a list piece). */
  minPlaces: number;
  /** Different websites that must name a place before it counts as popular. */
  minMentions: number;
  category: string;
  brief: string;
}

export const FORMATS: Record<Format, FormatSpec> = {
  gigs: {
    weekly: 10, minWords: 600, maxWords: 1300, minFacts: 10, minDomains: 3, minPlaces: 4, minMentions: 1, category: "Music",
    brief: "Upcoming gigs worth leaving the house for: one scene, venue type, neighbourhood or stretch of dates. Say who each night suits and why it made the cut. Dates, venue and price for each, where sourced.",
  },
  festivals: {
    weekly: 4, minWords: 700, maxWords: 1600, minFacts: 10, minDomains: 3, minPlaces: 3, minMentions: 1, category: "Music",
    brief: "Upcoming festivals (music, film, food, books, art). What each is actually for, what it costs, how to get there, and who should skip it.",
  },
  openings: {
    weekly: 8, minWords: 450, maxWords: 1000, minFacts: 8, minDomains: 2, minPlaces: 1, minMentions: 2, category: "Food & Drink",
    brief: "New places: restaurants, bars, shops, galleries, venues opened in roughly the last three months or with a confirmed opening date. What is new about it, who is behind it, what to order or see, what it costs.",
  },
  "best-places": {
    weekly: 14, minWords: 1000, maxWords: 2400, minFacts: 16, minDomains: 5, minPlaces: 5, minMentions: 3, category: "Food & Drink",
    brief: "Best places for one specific need (a cheap lunch in Peckham, a first date in Malasaña). Start from what is popular across many independent sources, then choose and argue. Include a comparison table: place, area, go for, price, plan around.",
  },
  neighbourhood: {
    weekly: 4, minWords: 1000, maxWords: 2400, minFacts: 14, minDomains: 5, minPlaces: 5, minMentions: 2, category: "Travel",
    brief: "Best neighbourhoods for one kind of person or day, or one neighbourhood in depth. What it costs, how to get there, where to eat and drink, what has changed, and who would hate it.",
  },
  weekend: {
    weekly: 3, minWords: 700, maxWords: 1500, minFacts: 12, minDomains: 4, minPlaces: 5, minMentions: 1, category: "Culture",
    brief: "What to do this weekend in the city: a tight edit across music, film, art, food and free things. Exact dates for everything. This page keeps one URL and is rewritten each week.",
  },
  news: {
    weekly: 14, minWords: 300, maxWords: 700, minFacts: 6, minDomains: 2, minPlaces: 0, minMentions: 0, category: "Culture",
    brief: "City news people act on: a line-up or tour announced, tickets going on sale, a venue closing or saved, something changing. Lead with what happened and what the reader should do about it. Short.",
  },
  trending: {
    weekly: 5, minWords: 600, maxWords: 1300, minFacts: 8, minDomains: 3, minPlaces: 0, minMentions: 0, category: "Culture",
    brief: "Something people are talking about now, in culture, film, style, technology or city life. Explain what happened, then add the angle nobody else has bothered with.",
  },
  feature: {
    weekly: 3, minWords: 1100, maxWords: 2400, minFacts: 14, minDomains: 5, minPlaces: 0, minMentions: 0, category: "Affairs",
    brief: "A VICE-style explainer on a system, subculture or argument: how it works, who benefits, what it costs. Built only from public reporting and documents. Attribute every opinion that is not ours.",
  },
};

export interface City {
  name: string;
  country: string;
  timezone: string;
  hub: string;
  languages: string;
  weekendSlug: string;
}

export const CITIES: Record<string, City> = {
  london: { name: "London", country: "GB", timezone: "Europe/London", hub: "/london", languages: "English", weekendSlug: "things-to-do-in-london-this-weekend" },
  madrid: { name: "Madrid", country: "ES", timezone: "Europe/Madrid", hub: "/madrid", languages: "Spanish and English", weekendSlug: "things-to-do-in-madrid-this-weekend" },
  lisbon: { name: "Lisbon", country: "PT", timezone: "Europe/Lisbon", hub: "/lisbon", languages: "Portuguese and English", weekendSlug: "things-to-do-in-lisbon-this-weekend" },
};

/** London only for now. Add "madrid" or "lisbon" here to bring them back. */
export const CITY_ROTATION = ["london"];

/** Recurring series readers can recognise. A piece only carries the name if it fits the idea exactly. */
export const SERIES: Record<string, string> = {
  "London After Dark": "Nightlife and late-night discoveries.",
  "The £30 Night": "A whole night out for £30 or less in one area, added up from published prices with every price linked.",
  "Before They Blow": "Emerging musicians with an upcoming date in a small London venue.",
  "One Street": "A complete guide to one London street.",
  "Just Opened": "New restaurants, bars and cultural spaces.",
  "Last Chance": "Exhibitions and shows about to finish.",
  "Sunday Service": "Markets, roasts, jazz, galleries and slower Sundays.",
  "Worth the Hype?": "A verdict on something viral, from what named critics and public reviews actually say and what it costs.",
};

/** Categories the site already knows how to file (src/lib/sections.ts). */
export const CATEGORIES = [
  "Culture", "Music", "Art", "Movies & Series", "Technology", "Affairs", "Politics", "Style", "Food & Drink", "Drinks", "Travel",
];

const num = (name: string, fallback: number) => {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number, got "${raw}"`);
  return value;
};

export const settings = {
  model: process.env.MAGAZINE_MODEL?.trim() || "claude-sonnet-5-6",
  piecesPerRun: num("MAGAZINE_PIECES", 8),
  /** The run stops starting new model calls once its estimated spend passes this. */
  budgetUsd: num("MAGAZINE_BUDGET_USD", 15),
  /** USD per million tokens, for the estimate only. Set these to your model's list price. */
  priceIn: num("MAGAZINE_PRICE_IN", 3),
  priceOut: num("MAGAZINE_PRICE_OUT", 15),
  /** Clusters the planner keeps ready per city before it stops researching new ones. */
  minBacklog: 20,
  maxRepairs: 2,
  minQuality: 7,
  refreshAfterDays: 90,
  author: "LocoWeekend",
};
