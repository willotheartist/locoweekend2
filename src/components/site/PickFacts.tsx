type Props = { name: string; when: string; where: string; price: string; href: string };

/** The practical strip under each recommendation. */
export function PickFacts({ name, when, where, price, href }: Props) {
  return (
    <dl className="pick-facts">
      <div><dt>When</dt><dd>{when}</dd></div>
      <div><dt>Where</dt><dd>{where}</dd></div>
      <div><dt>Price</dt><dd>{price}</dd></div>
      <div className="pick-facts-link"><dt className="sr-only">Details</dt><dd><a href={href} aria-label={`${name}: details and booking`}>Details <span aria-hidden="true">↗</span></a></dd></div>
    </dl>
  );
}
