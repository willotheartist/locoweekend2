import type { City } from "./config";
import type { Page } from "./types";

interface TicketmasterEvent {
  name: string;
  url?: string;
  dates?: { start?: { localDate?: string; localTime?: string } };
  priceRanges?: { min?: number; max?: number; currency?: string }[];
  classifications?: { genre?: { name?: string } }[];
  _embedded?: { venues?: { name?: string }[] };
}

/** Upcoming events as source pages, so they pass through the same verification as any other source. */
export async function ticketmasterPages(city: City, days = 60, fetcher: typeof fetch = fetch): Promise<Page[]> {
  const key = process.env.TICKETMASTER_API_KEY?.trim();
  if (!key) return [];
  const stamp = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
  const query = new URLSearchParams({
    apikey: key, city: city.name, countryCode: city.country, size: "100", sort: "date,asc",
    startDateTime: stamp(0), endDateTime: stamp(days),
  });
  const response = await fetcher(`https://app.ticketmaster.com/discovery/v2/events.json?${query}`, { signal: AbortSignal.timeout(20_000) });
  // The request URL holds the key, so report the status only.
  if (!response.ok) throw new Error(`Ticketmaster answered ${response.status}`);
  const data = (await response.json()) as { _embedded?: { events?: TicketmasterEvent[] } };

  return (data._embedded?.events ?? []).filter((e) => e.url && e.dates?.start?.localDate).map((e) => {
    const price = e.priceRanges?.[0];
    const date = new Date(`${e.dates!.start!.localDate}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const text = [
      e.name, date, e.dates!.start!.localTime?.slice(0, 5), e._embedded?.venues?.[0]?.name, e.classifications?.[0]?.genre?.name,
      price?.min !== undefined ? `from ${price.min} ${price.currency ?? ""}` : undefined,
    ].filter(Boolean).join(", ");
    return { url: e.url!, title: e.name, text };
  });
}
