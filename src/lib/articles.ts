import fs from "fs";
import madridBars from "./madrid-bars.json";
import londonRoutes from "./london-routes.json";
import watchRoutes from "./watch-routes.json";
import { getArticleSection } from "./sections";
import path from "path";

export interface ArticleMeta {
  slug: string;
  title: string;
  subtitle?: string;
  seoTitle?: string;
  seoDescription?: string;
  excerpt: string;
  city: string;
  category: string;
  author: string;
  date: string;
  updatedAt?: string;
  readTime: string;
  image?: string;
  imageAlt?: string;
  /** Photographer and licence, shown under the picture. */
  imageCredit?: string;
  imageCreditUrl?: string;
  featured?: boolean;
  /** Short label for breadcrumbs and hub listings. Falls back to `title`. */
  shortTitle?: string;
  /** Article-specific meta keywords. Falls back to category/section terms. */
  keywords?: string[];
  /** Hub listing copy (e.g. the Netflix hub). Falls back to a generic eyebrow / the excerpt. */
  hubEyebrow?: string;
  hubBlurb?: string;
  hubCta?: string;
  /** Drafts render in `pnpm dev` but are excluded from production builds, sitemap and hubs. */
  draft?: boolean;
  /** Last useful day (YYYY-MM-DD) for dated events. After it the page stays up but leaves search. */
  expires?: string;
  /** Recurring series the piece belongs to, e.g. "The £30 Night". */
  series?: string;
}

const ARTICLES_DIR = path.join(process.cwd(), "src/content/articles");
const SITE_URL = "https://www.locoweekend.com";

const BUSINESS_TOPIC_DEFINITIONS = [
  {
    id: "mvp",
    terms: [
      " mvp ",
      " minimum viable product ",
      " prototype ",
      " proof of concept ",
      " freelancer vs agency ",
    ],
  },
  {
    id: "saas",
    terms: [" saas ", " software as a service ", " multi tenant ", " multi tenancy "],
  },
  {
    id: "ai",
    terms: [
      " ai ",
      " artificial intelligence ",
      " llm ",
      " rag ",
      " agentic ",
      " generative ai ",
    ],
  },
  {
    id: "web-apps",
    terms: [" web app ", " web apps ", " web application ", " web applications "],
  },
  {
    id: "custom-software",
    terms: [" custom software ", " bespoke software ", " software development company "],
  },
  {
    id: "apps",
    terms: [
      " app development ",
      " mobile app ",
      " mobile apps ",
      " react native ",
      " ios app ",
      " android app ",
    ],
  },
  {
    id: "marketplaces",
    terms: [" marketplace ", " marketplaces ", " two sided platform ", " two sided marketplace "],
  },
  {
    id: "digital-products",
    terms: [" digital product ", " product company ", " product studio ", " product development "],
  },
] as const;

function extractMeta(source: string): Record<string, unknown> | null {
  const match = source.match(
    /export\s+const\s+meta\s*=\s*(\{[\s\S]*?\})\s*;?/m
  );
  if (!match) return null;

  try {
    return new Function(`return ${match[1]}`)() as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normaliseAuthor(author?: string): string {
  if (!author) return "LocoWeekend";
  return author === "Wills Mayani" ? "Patrick Duroy" : author;
}

function normaliseTopicText(article: Pick<ArticleMeta, "slug" | "title" | "subtitle" | "excerpt">) {
  return ` ${`${article.slug} ${article.title} ${article.subtitle ?? ""} ${article.excerpt}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

export function getBusinessTopics(
  article: Pick<ArticleMeta, "slug" | "title" | "subtitle" | "excerpt">
): string[] {
  const text = normaliseTopicText(article);

  return BUSINESS_TOPIC_DEFINITIONS.filter(({ terms }) =>
    terms.some((term) => text.includes(term))
  ).map(({ id }) => id);
}

export function getAllArticles(): ArticleMeta[] {
  const articles: ArticleMeta[] = [];

  if (!fs.existsSync(ARTICLES_DIR)) return articles;

  const entries = fs.readdirSync(ARTICLES_DIR, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const cityDir = path.join(ARTICLES_DIR, entry.name);
    const files = fs.readdirSync(cityDir);

    for (const file of files) {
      if (!file.endsWith(".mdx")) continue;

      const raw = fs.readFileSync(path.join(cityDir, file), "utf-8");
      const meta = extractMeta(raw);

      if (!meta || !meta.title) continue;
      if (meta.draft === true && process.env.NODE_ENV === "production") continue;

      articles.push({
        slug: (meta.slug as string) || path.basename(file, ".mdx"),
        title: meta.title as string,
        subtitle: (meta.subtitle as string) || undefined,
        seoTitle: (meta.seoTitle as string) || undefined,
        seoDescription: (meta.seoDescription as string) || undefined,
        excerpt: (meta.excerpt as string) || "",
        city: (meta.city as string) || entry.name,
        category: (meta.category as string) || "Culture",
        author: normaliseAuthor(meta.author as string | undefined),
        date: (meta.date as string) || "2026-01-01",
        updatedAt: (meta.updatedAt as string) || undefined,
        readTime: (meta.readTime as string) || "5 min",
        image: (meta.image as string) || undefined,
        imageAlt: (meta.imageAlt as string) || undefined,
        imageCredit: (meta.imageCredit as string) || undefined,
        imageCreditUrl: (meta.imageCreditUrl as string) || undefined,
        featured: meta.featured === true,
        shortTitle: (meta.shortTitle as string) || undefined,
        hubEyebrow: (meta.hubEyebrow as string) || undefined,
        hubBlurb: (meta.hubBlurb as string) || undefined,
        hubCta: (meta.hubCta as string) || undefined,
        draft: meta.draft === true,
        expires: (meta.expires as string) || undefined,
        series: (meta.series as string) || undefined,
        keywords: Array.isArray(meta.keywords)
          ? (meta.keywords as unknown[]).filter((k): k is string => typeof k === "string")
          : undefined,
      });
    }
  }

  return articles.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

/** True once a dated event piece is over. Evaluated at build time, so it updates with each deploy. */
export function isExpired(article: Pick<ArticleMeta, "expires">): boolean {
  return !!article.expires && article.expires < new Date().toISOString().slice(0, 10);
}

export function getArticleBySlug(slug: string): ArticleMeta | undefined {
  return getAllArticles().find((a) => a.slug === slug);
}

export function getArticlePath(slug: string): string | null {
  if (!fs.existsSync(ARTICLES_DIR)) return null;

  const entries = fs.readdirSync(ARTICLES_DIR, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const cityDir = path.join(ARTICLES_DIR, entry.name);
    const files = fs.readdirSync(cityDir);

    for (const file of files) {
      if (!file.endsWith(".mdx")) continue;
      const fileSlug = path.basename(file, ".mdx");

      if (fileSlug === slug) return `${entry.name}/${file}`;

      const raw = fs.readFileSync(path.join(cityDir, file), "utf-8");
      const meta = extractMeta(raw);
      if (meta && meta.slug === slug) return `${entry.name}/${file}`;
    }
  }

  return null;
}

export function isBusinessArticle(article: Pick<ArticleMeta, "category">): boolean {
  const category = article.category.toLowerCase();
  return category === "business" || category === "tech";
}

export function getArticleHref(article: Pick<ArticleMeta, "slug" | "category">): string {
  const watchPath = watchRoutes[article.slug as keyof typeof watchRoutes];
  if (watchPath) return `/movies-series/${watchPath}`;
  const london = londonRoutes[article.slug as keyof typeof londonRoutes];
  if (london) return `/london/${london.path}`;
  const barSlug = madridBars[article.slug as keyof typeof madridBars];
  if (barSlug) return `/madrid/bars/${barSlug}`;
  return isBusinessArticle(article)
    ? `/business/${article.slug}`
    : `/articles/${article.slug}`;
}

export function getArticleParent(article: ArticleMeta) {
  const watchPath = watchRoutes[article.slug as keyof typeof watchRoutes];
  if (watchPath?.startsWith("netflix/")) return { title: "Netflix", href: "/movies-series/netflix" };
  if (article.slug in londonRoutes) return { title: "London", href: "/london" };
  if (article.slug in madridBars) {
    return { title: "Bars", href: "/madrid/bars" };
  }
  return getArticleSection(article);
}

/** Every article routed under /movies-series/<prefix>/…, newest first. */
export function getWatchHubArticles(prefix: string): ArticleMeta[] {
  return getAllArticles().filter((article) =>
    watchRoutes[article.slug as keyof typeof watchRoutes]?.startsWith(`${prefix}/`)
  );
}

export function getArticleUrl(slug: string): string {
  const article = getArticleBySlug(slug);
  const href = article ? getArticleHref(article) : `/articles/${slug}`;
  return `${SITE_URL}${href}`;
}

export function getAbsoluteImageUrl(image?: string): string | undefined {
  if (!image) return undefined;
  if (image.startsWith("http://") || image.startsWith("https://")) return image;
  return `${SITE_URL}${image}`;
}

// Words that appear in almost every listicle headline. Matching on them made
// "Best Wine Bars in Madrid" look related to "Best Horror Movies on Netflix".
const GENERIC_TERMS = new Set([
  "best", "right", "with", "your", "that", "this", "from", "what", "when", "where",
  "which", "have", "into", "than", "then", "them", "they", "their", "there", "these",
  "those", "will", "still", "more", "most", "much", "some", "every", "about", "guide",
  "guides", "world", "time", "worth", "really", "actually", "weekend", "locoweekend",
]);

// Which sections make a sensible "Read next" when the current section runs dry.
const SECTION_AFFINITY: Record<string, string[]> = {
  "movies-series": ["culture", "technology"],
  culture: ["movies-series", "style"],
  technology: ["business", "movies-series"],
  business: ["technology", "affairs"],
  affairs: ["business", "culture"],
  style: ["culture", "food-drink"],
  "food-drink": ["travel", "style"],
  travel: ["food-drink", "culture"],
};

// Subject vocabulary per section, so a film piece filed under Culture still beats a bookshop list.
const SECTION_TOPIC_TERMS: Record<string, string[]> = {
  "movies-series": ["film", "cinema", "cinephile", "movie", "television", "netflix", "box set"],
};

function relatedScore(current: ArticleMeta, article: ArticleMeta) {
  let score = 0;
  const currentSectionId = getArticleSection(current).id;
  const articleSectionId = getArticleSection(article).id;
  const currentIsBusiness = currentSectionId === "business";

  if (articleSectionId === currentSectionId) score += 30;
  const affinity = SECTION_AFFINITY[currentSectionId]?.indexOf(articleSectionId) ?? -1;
  if (affinity === 0) score += 12;
  if (affinity === 1) score += 8;
  if (article.category === current.category) score += 4;
  if (!currentIsBusiness && article.city === current.city) score += 3;

  if (currentIsBusiness && getArticleSection(article).id === "business") {
    score += 8;

    const currentTopics = new Set(getBusinessTopics(current));
    const articleTopics = getBusinessTopics(article);
    const sharedTopics = articleTopics.filter((topic) => currentTopics.has(topic));

    score += sharedTopics.length * 14;

    const currentIsComparison = current.slug.startsWith("best-");
    const articleIsComparison = article.slug.startsWith("best-");
    if (currentIsComparison === articleIsComparison) score += 1;

    const currentIsCost = current.slug.includes("how-much") || current.slug.includes("cost");
    const articleIsCost = article.slug.includes("how-much") || article.slug.includes("cost");
    if (currentIsCost === articleIsCost) score += 1;
  }

  const currentTerms = Array.from(
    new Set(
      `${current.title} ${current.subtitle ?? ""} ${current.excerpt}`
        .toLowerCase()
        .split(/[^a-z0-9£]+/i)
        .filter((term) => term.length > 3 && !/^\d+$/.test(term) && !GENERIC_TERMS.has(term))
    )
  );

  const articleText = `${article.title} ${article.subtitle ?? ""} ${article.excerpt}`.toLowerCase();

  const topicTerms = SECTION_TOPIC_TERMS[currentSectionId] ?? [];
  if (articleSectionId !== currentSectionId && topicTerms.some((term) => articleText.includes(term))) score += 10;

  for (const term of currentTerms) {
    if (articleText.includes(term)) score += 0.35;
  }

  return score;
}

export function getRelatedArticles(
  current: ArticleMeta,
  limit = 4
): ArticleMeta[] {
  const all = getAllArticles().filter(
    (article) =>
      article.slug !== current.slug &&
      getArticleSection(article).id === getArticleSection(current).id
  );

  return all
    .map((article) => ({ article, score: relatedScore(current, article) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.article.date).getTime() - new Date(a.article.date).getTime();
    })
    .slice(0, limit)
    .map((item) => item.article);
}

export function getRecommendedArticles(
  current: ArticleMeta,
  limit = 4
): ArticleMeta[] {
  const relatedSlugs = new Set(getRelatedArticles(current, limit).map((a) => a.slug));

  return getAllArticles()
    .filter((a) => a.slug !== current.slug && !relatedSlugs.has(a.slug))
    .map((article) => ({ article, score: relatedScore(current, article) }))
    .sort((a, b) =>
      b.score !== a.score
        ? b.score - a.score
        : new Date(b.article.date).getTime() - new Date(a.article.date).getTime()
    )
    .map((item) => item.article)
    .slice(0, limit);
}

/** Social/JSON-LD image: the article photo if there is one, else the generated card. */
export function getArticleSocialImageUrl(article: Pick<ArticleMeta, "slug" | "image">): string {
  return getAbsoluteImageUrl(article.image) ?? `${SITE_URL}/og/${article.slug}`;
}

export function buildArticleKeywords(article: ArticleMeta): string[] {
  if (article.keywords?.length) return article.keywords;
  const section = getArticleSection(article).title.toLowerCase();
  const category = article.category.toLowerCase();
  const city = article.city.toLowerCase();
  return Array.from(new Set([category, section, city, "locoweekend"])).filter(
    (term) => term && !term.includes("edition")
  );
}

export function buildArticleTitle(article: ArticleMeta): string {
  return article.subtitle ? `${article.title}: ${article.subtitle}` : article.title;
}

export function buildArticleDescription(article: ArticleMeta): string {
  return article.excerpt;
}
