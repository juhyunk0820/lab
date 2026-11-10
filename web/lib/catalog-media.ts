export type ProjectPhoto = { id: string; alt: string; width: number; height: number };
export const catalogPhotosEnabled = () => Boolean(process.env.LAB_CATALOG_MEDIA_DIR);
export const projectPhotoUrl = (id: string) => "/project-media/" + encodeURIComponent(id);
