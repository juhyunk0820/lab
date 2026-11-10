import type { Metadata } from "next";
import { BlogView } from "@/components/catalog/BlogView";
import { getPublicCatalog } from "@/lib/public-catalog";

export const metadata: Metadata = { title: "최근 작업 기록", description: "개발 기록과 다양한 이야기를 읽어보세요." };

export default async function BlogPage() {
  const { notes, projects, available } = await getPublicCatalog();
  if (!available) return <h1>카탈로그를 잠시 볼 수 없습니다</h1>;
  return <BlogView projects={projects} notes={notes} />;
}
