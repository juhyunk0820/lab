/** Once a runtime is cut over, a read-toggle mistake must not re-expose Git content. */
export function catalogReadEnabled() {
  return process.env.LAB_CATALOG_REQUIRED === "1" || process.env.LAB_CATALOG_READ === "1";
}
