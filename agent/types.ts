import type { Format } from "./config";

export interface Idea {
  slug: string;
  city: string;
  format: Format;
  category: string;
  /** Top-level section and topic group, e.g. "Food & Drink" / "Cheap eats in south London". */
  silo: string;
  cluster: string;
  keyword: string;
  title: string;
  angle: string;
  /** Why now, or why people look for this. */
  why: string;
  /** Last date the piece is useful, for events. YYYY-MM-DD. */
  expires?: string;
  score: number;
  status: "idea" | "written" | "held";
  createdAt: string;
  writtenAt?: string;
  heldReasons?: string[];
  triedAt?: string;
  /** A permanent page, managed by standing.ts. */
  standing?: boolean;
  series?: string;
}

export interface PageMap { ideas: Idea[]; runs: number }

export interface Page { url: string; title: string; text: string }

export interface Fact { id: string; claim: string; quote: string; url: string }

/** What the reader needs to actually go. Printed as lines under the entry's heading. */
export interface PickDetails { when: string; where: string; price: string; book: string; bestFor?: string; lineup?: string }

export interface Place { name: string; area: string; why: string; urls: string[]; details?: PickDetails; photo?: Photo }

/** A picture we hold in public/, with the credit its licence requires. */
export interface Photo { image: string; alt: string; credit: string; source: string }

export interface VerifiedPlace extends Place { mentions: number; domains: string[] }

export interface Pack {
  facts: Fact[];
  places: VerifiedPlace[];
  gaps: string[];
  pages: Page[];
  rejected: string[];
}

export interface Draft {
  title: string;
  subtitle: string;
  seoTitle: string;
  seoDescription: string;
  excerpt: string;
  body: string;
  faq: { q: string; a: string }[];
  picks: string[];
}
