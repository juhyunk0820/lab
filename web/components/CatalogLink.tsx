import type { AnchorHTMLAttributes } from "react";

export function CatalogLink({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...props} />;
}
