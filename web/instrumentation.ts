/** Background checks belong to the editor process. The public web only reads what they stored. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.LAB_CATALOG_EDITOR === "1") {
    (await import("./lib/editor-watch")).startEditorWatch();
  }
}
