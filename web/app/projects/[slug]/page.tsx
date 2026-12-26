import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicCatalog } from "@/lib/public-catalog";
import { renderMarkdown } from "@/lib/markdown";
import { shareMeta, toMetadata } from "@/lib/page-meta";
import { ProjectView } from "@/components/catalog/ProjectView";
import { PERSONAL_TRADING_SLUG } from "@/lib/trading-dashboard";
import { isTradingSnapshotStale } from "@/lib/trading-snapshot";
import { readKisDesk } from "@/lib/kis-desk-node";
import { readTradingPublication, readTradingSnapshot, tradingPublicationConfigured } from "@/lib/trading-snapshot-node";

type Props = { params: Promise<{ slug: string }> };
// Resolve unknown slugs through the publication filter and the site's 404 UI.
export const dynamicParams = true;
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const project = (await getPublicCatalog()).projects.find(item => item.slug === slug);
  return project ? toMetadata(shareMeta(`/projects/${slug}`, project)) : { title: "프로젝트를 찾을 수 없습니다" };
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const { projects, notes: catalogNotes, available } = await getPublicCatalog();
  if (!available) return <h1>카탈로그를 잠시 볼 수 없습니다</h1>;
  const project = projects.find(item => item.slug === slug);
  if (!project) notFound();
  const trading = project.slug === PERSONAL_TRADING_SLUG ? await readTradingSnapshot(false) : null;
  const tradingPublicationEnabled = project.slug === PERSONAL_TRADING_SLUG && tradingPublicationConfigured();
  const tradingPublication = tradingPublicationEnabled ? await readTradingPublication(false) : null;
  // This route has no owner session, so only LAB_KIS_DESK=public shows live data here.
  const kisDesk = project.slug === "kis-ai-trading" ? await readKisDesk(false) : null;
  return <ProjectView project={project} projects={projects} notes={catalogNotes} trading={trading} tradingStale={isTradingSnapshotStale(trading)}
    tradingPublication={tradingPublication} tradingPublicationEnabled={tradingPublicationEnabled} kisDesk={kisDesk}
    bodyHtml={project.bodyMarkdown ? renderMarkdown(project.bodyMarkdown) : undefined} />;
}
