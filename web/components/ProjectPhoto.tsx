import { projectPhotoUrl, type ProjectPhoto as Photo } from "@/lib/catalog-media";

export function ProjectPhoto({ photo }: { photo: Photo }) {
  return <img className="project-photo" src={projectPhotoUrl(photo.id)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" />;
}
