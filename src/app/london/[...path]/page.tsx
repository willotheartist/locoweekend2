import { notFound } from "next/navigation";
import { ArticlePageView, buildMetadataForArticle } from "@/components/site/ArticlePageView";
import { getArticleBySlug } from "@/lib/articles";
import routes from "@/lib/london-routes.json";

type Props = { params: Promise<{ path: string[] }> };

export const dynamicParams = false;

// Only pages that have been written: the rest of london-routes.json is the plan.
export function generateStaticParams() {
  return Object.entries(routes)
    .filter(([slug]) => getArticleBySlug(slug))
    .map(([, route]) => ({ path: route.path.split("/") }));
}

async function articleFor(params: Props["params"]) {
  const wanted = (await params).path.join("/");
  const entry = Object.entries(routes).find(([, route]) => route.path === wanted);
  const article = entry ? getArticleBySlug(entry[0]) : undefined;
  if (!article) notFound();
  return article;
}

export async function generateMetadata({ params }: Props) {
  return buildMetadataForArticle(await articleFor(params));
}

export default async function LondonArticle({ params }: Props) {
  return <ArticlePageView article={await articleFor(params)} />;
}
