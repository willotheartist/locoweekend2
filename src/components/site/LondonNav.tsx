import Link from "next/link";
import { getArticleBySlug } from "@/lib/articles";
import routes from "@/lib/london-routes.json";

/** Links to the permanent London pages that exist so far. Renders nothing until the first is published. */
export function LondonNav() {
  const live = Object.entries(routes).filter(([slug]) => getArticleBySlug(slug)).map(([, route]) => route);
  if (!live.length) return null;
  const groups = [
    ["Plan", live.filter((route) => !route.path.startsWith("areas/"))],
    ["Areas", live.filter((route) => route.path.startsWith("areas/"))],
  ] as const;
  return (
    <nav className="london-nav" aria-label="London guides">
      {groups.map(([label, items]) => items.length > 0 && (
        <div key={label}>
          <span className="eyebrow">{label}</span>
          {items.map((route) => <Link key={route.path} href={`/london/${route.path}`}>{route.label}</Link>)}
        </div>
      ))}
    </nav>
  );
}
