type Tagged = { tags: string[] };
export const sameTag = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const withTag = <T extends Tagged>(projects: T[], tag: string) => projects.filter(project => project.tags.some(item => sameTag(item, tag)));

/** Technologies that at least two projects share, most used first. A tag opened from a project page joins the row even when it is alone. */
export function sharedTags(projects: Tagged[], selected = "", limit = 12) {
  const tags = new Map<string, { name: string; count: number }>();
  for (const project of projects) for (const key of new Set(project.tags.map(tag => tag.trim().toLowerCase()))) {
    const entry = tags.get(key) ?? { name: project.tags.find(tag => sameTag(tag, key))!.trim(), count: 0 };
    entry.count++;
    tags.set(key, entry);
  }
  const all = [...tags.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
  const shown = all.filter(tag => tag.count > 1).slice(0, limit);
  const extra = all.find(tag => sameTag(tag.name, selected));
  return extra && !shown.includes(extra) ? [...shown, extra] : shown;
}
