type Photo = { id: string; width: number; height: number };
// Same address as projectPhotoUrl in catalog-media; kept import-free so Node tests can load it.
const photoUrl = (id: string) => "/project-media/" + encodeURIComponent(id);

/** What the home card's square tile shows: the project's cover photo, or the title's first letter. */
export type ProjectTile = { kind: "photo"; src: string; wide: boolean } | { kind: "letter"; letter: string };

/**
 * Lab covers are wide (16:10) with the project icon centered on a soft backdrop, so a wide cover
 * is drawn zoomed to its middle. A square-ish photo such as a logo is drawn whole.
 */
export function projectTile(title: string, cover?: Photo): ProjectTile {
  if (cover && cover.width > 0 && cover.height > 0) {
    return { kind: "photo", src: photoUrl(cover.id), wide: cover.width / cover.height >= 1.3 };
  }
  return { kind: "letter", letter: Array.from(title.trim())[0] ?? "" };
}
