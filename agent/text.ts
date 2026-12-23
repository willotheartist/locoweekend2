export function slugify(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
}

/** Lower-case, accent-free, punctuation-free, single spaces. For comparing text, never for display. */
export function norm(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9£€$%]+/g, " ").trim();
}

export function contains(haystack: string, needle: string): boolean {
  const n = norm(needle);
  return n.length > 0 && ` ${norm(haystack)} `.includes(` ${n} `);
}

export function canonicalUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
    return `${url.host.replace(/^www\./, "").toLowerCase()}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch {
    return null;
  }
}

/** Good enough to stop one publisher counting twice (uk.example.com, www.example.com). */
export function siteOf(raw: string): string {
  const host = new URL(raw).hostname.toLowerCase().split(".");
  const secondLevel = host.length > 2 && ["co", "com", "org", "gov", "ac", "net"].includes(host[host.length - 2]) && host[host.length - 1].length === 2;
  return host.slice(secondLevel ? -3 : -2).join(".");
}

export function words(value: string): string[] {
  const n = norm(value);
  return n ? n.split(" ") : [];
}

export function shingles(value: string, size: number): Set<string> {
  const w = words(value);
  const out = new Set<string>();
  for (let i = 0; i + size <= w.length; i++) out.add(w.slice(i, i + size).join(" "));
  return out;
}

/** Visible words only: link targets and table rules are not prose. */
export function prose(markdown: string): string {
  return markdown.replace(/\]\([^)]*\)/g, "]").replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "").replace(/[*_`#>|[\]]/g, " ");
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysAgo(date: string): number {
  return (Date.now() - new Date(date).getTime()) / 86_400_000;
}
