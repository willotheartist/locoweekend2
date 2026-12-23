import Image from "next/image";

type FactsProps = { name: string; when: string; where: string; price: string; href: string; bestFor?: string; lineup?: string };

/** The practical lines under each recommendation. */
export function PickFacts({ name, when, where, price, href, bestFor, lineup }: FactsProps) {
  const rows: [string, string | undefined][] = [["Best for", bestFor], ["When", when], ["Where", where], ["Line-up", lineup], ["Tickets", price]];
  return (
    <dl className="pick-facts">
      {rows.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      <div><dt>Website</dt><dd><a href={href} aria-label={`${name}: website`}>{new URL(href).hostname.replace(/^www\./, "")} <span aria-hidden="true">↗</span></a></dd></div>
    </dl>
  );
}

type TopProps = { id: string; image?: string; alt?: string; credit?: string; source?: string };

/** Where the jump list lands, and the picture that opens the entry. */
export function PickTop({ id, image, alt, credit, source }: TopProps) {
  if (!image) return <div id={id} className="pick-top" />;
  return (
    <figure id={id} className="pick-top">
      <div className="pick-photo"><Image src={image} alt={alt ?? ""} fill sizes="(min-width: 1024px) 760px, 100vw" /></div>
      <figcaption>{alt}. Photo: <a href={source}>{credit}</a></figcaption>
    </figure>
  );
}

/** "In this article": every entry, one tap away. */
export function JumpList({ items }: { items: { name: string; anchor: string; when: string }[] }) {
  return (
    <nav className="jump-list" aria-label="In this article">
      <p>In this article</p>
      <ol>{items.map((item) => <li key={item.anchor}><a href={`#${item.anchor}`}>{item.name}</a><span>{item.when}</span></li>)}</ol>
    </nav>
  );
}
