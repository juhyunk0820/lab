import type { Metadata } from "next";
import { projectPhotoUrl } from "./catalog-media";
import { PUBLIC_ORIGIN } from "./site-origin";

export const SITE_NAME = "Juhkang Lab";
export const SITE_DESCRIPTION = "개발자 강주현이 만든 프로젝트와 홈 서버에서 돌아가는 서비스를 소개합니다.";
type Shared = { title: string; summary: string; coverPhoto?: { id: string }; publishedAt?: string };
export type ShareMeta = { title: string; description: string; url: string; image: string | null; type: "website" | "article" };

/** Share-card values for both routers. */
export function shareMeta(path: string, item?: Shared, title = item?.title ?? SITE_NAME): ShareMeta {
  const cover = item?.coverPhoto;
  return { title, description: (item?.summary ?? SITE_DESCRIPTION).slice(0, 200),
    url: PUBLIC_ORIGIN + path, image: cover ? PUBLIC_ORIGIN + projectPhotoUrl(cover.id) : null,
    type: item?.publishedAt ? "article" : "website" };
}

export function toMetadata(meta: ShareMeta): Metadata {
  return { title: meta.title === SITE_NAME ? { absolute: SITE_NAME } : meta.title, description: meta.description,
    alternates: { canonical: meta.url },
    openGraph: { title: meta.title, description: meta.description, siteName: SITE_NAME, locale: "ko_KR", type: meta.type, url: meta.url,
      ...(meta.image ? { images: [meta.image] } : {}) },
    twitter: { card: meta.image ? "summary_large_image" : "summary", title: meta.title, description: meta.description } };
}
