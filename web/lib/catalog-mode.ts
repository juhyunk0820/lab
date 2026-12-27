/** Once a runtime is cut over, a read-toggle mistake must not re-expose Git content. */
export function catalogReadEnabled() {
  return process.env.LAB_CATALOG_REQUIRED === "1" || process.env.LAB_CATALOG_READ === "1";
}

/** Addresses with a page of their own in the code. A saved project or note could never be shown there. */
export const FIXED_PAGES = ["/blog/lab-updates", "/blog/lab-release-card", "/projects/kis-signals", "/projects/kis-portfolio", "/projects/lab-graph"];
