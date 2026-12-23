// src/app/sitemap.ts
import type { MetadataRoute } from "next";
import { getAllArticles, getArticleHref, isExpired } from "@/lib/articles";

const SITE_URL = (
  "https://www.locoweekend.com"
).replace(/\/+$/, "");

const now = new Date();

const staticRoutes: Array<{
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
}> = [
  { path: "", priority: 1, changeFrequency: "daily" },
  { path: "/magazine", priority: 0.95, changeFrequency: "daily" },
  { path: "/business", priority: 0.9, changeFrequency: "daily" },
  { path: "/the-sauce", priority: 0.9, changeFrequency: "daily" },
  { path: "/picks", priority: 0.85, changeFrequency: "daily" },

  { path: "/culture", priority: 0.8, changeFrequency: "weekly" },
  { path: "/affairs", priority: 0.8, changeFrequency: "weekly" },
  { path: "/style", priority: 0.8, changeFrequency: "weekly" },
  { path: "/technology", priority: 0.8, changeFrequency: "weekly" },
  { path: "/food-drink", priority: 0.8, changeFrequency: "weekly" },
  { path: "/travel", priority: 0.8, changeFrequency: "weekly" },
  { path: "/guides", priority: 0.8, changeFrequency: "weekly" },
  { path: "/politics", priority: 0.75, changeFrequency: "weekly" },

  { path: "/art", priority: 0.7, changeFrequency: "weekly" },
  { path: "/drinks", priority: 0.7, changeFrequency: "weekly" },
  { path: "/movies-series", priority: 0.9, changeFrequency: "weekly" },
  { path: "/movies-series/netflix", priority: 0.85, changeFrequency: "weekly" },
  { path: "/movies-series/how-we-rate", priority: 0.6, changeFrequency: "monthly" },
  { path: "/grub", priority: 0.7, changeFrequency: "weekly" },
  { path: "/dead-stock", priority: 0.7, changeFrequency: "weekly" },

  { path: "/london", priority: 0.85, changeFrequency: "daily" },
  { path: "/lisbon", priority: 0.8, changeFrequency: "weekly" },
  { path: "/madrid/bars", priority: 0.8, changeFrequency: "weekly" },
  { path: "/madrid", priority: 0.8, changeFrequency: "weekly" },
  {
    path: "/authors/patrick-duroy",
    priority: 0.65,
    changeFrequency: "weekly",
  },

  { path: "/subscribe", priority: 0.5, changeFrequency: "monthly" },
  { path: "/shop", priority: 0.4, changeFrequency: "monthly" },
];

function toAbsoluteUrl(path: string) {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

function getArticleLastModified(article: {
  date?: string;
  publishedAt?: string;
  updatedAt?: string;
  lastModified?: string;
}) {
  const raw =
    article.updatedAt ||
    article.lastModified ||
    article.publishedAt ||
    article.date;

  const parsed = raw ? new Date(raw) : now;
  return Number.isNaN(parsed.getTime()) ? now : parsed;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: toAbsoluteUrl(route.path || "/"),
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const articleEntries: MetadataRoute.Sitemap = getAllArticles()
    .filter((article) => article.slug && !isExpired(article))
    .map((article) => ({
      url: toAbsoluteUrl(getArticleHref(article)),
      lastModified: getArticleLastModified(article),
      changeFrequency: getArticleHref(article).startsWith("/london/") ? ("weekly" as const) : ("monthly" as const),
      priority: getArticleHref(article).startsWith("/london/") ? 0.9 : 0.7,
    }));

  return [...staticEntries, ...articleEntries];
}
