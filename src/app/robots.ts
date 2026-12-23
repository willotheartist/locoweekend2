// src/app/robots.ts
import type { MetadataRoute } from "next";

const SITE_URL = (
  "https://www.locoweekend.com"
).replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}