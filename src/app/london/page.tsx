import type { Metadata } from "next";
import Link from "next/link";
import { LondonNav } from "@/components/site/LondonNav";
import { SectionPage } from "@/components/site/SectionPage";
import { londonArticles } from "@/lib/article-collections";

const description = "London. What’s worth doing. Gigs, openings, neighbourhoods and plans you can send to the group chat.";

export const metadata: Metadata = {
  title: "Things to Do in London",
  description,
  alternates: { canonical: "/london" },
  openGraph: { title: "London · LocoWeekend", description, url: "https://www.locoweekend.com/london", siteName: "LocoWeekend", type: "website" },
  twitter: { card: "summary", title: "London · LocoWeekend", description },
};

export default function LondonPage() {
  return (
    <SectionPage
      intro={<LondonNav />}
      title="London"
      description={description}
      articles={londonArticles()}
      breadcrumb={<nav aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true"> / </span><span aria-current="page">London</span></nav>}
    />
  );
}
