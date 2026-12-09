import Head from "next/head";
import type { GetServerSideProps } from "next";
import { StudioLayout } from "@/components/StudioLayout";
import { ProjectsView } from "@/components/catalog/ProjectsView";
import { ProjectView } from "@/components/catalog/ProjectView";
import { BlogView } from "@/components/catalog/BlogView";
import { NoteView } from "@/components/catalog/NoteView";
import type { PublicNote, PublicProject } from "@/lib/content";
import type { StudioOwnerView } from "@/lib/studio-shell";
import { catalogReadEnabled } from "@/lib/catalog-mode";
import { PERSONAL_TRADING_SLUG } from "@/lib/trading-dashboard";
import type { TradingPublication } from "@/lib/trading-publication";
import { isTradingSnapshotStale, type TradingSnapshot } from "@/lib/trading-snapshot";
import type { KisDesk } from "@/lib/kis-desk";

type CatalogData = { projects: PublicProject[]; notes: PublicNote[] };
type Props = {
  result: "projects" | "project" | "blog" | "note" | "missing" | "unavailable";
  data: CatalogData;
  slug: string;
  owner: StudioOwnerView | null;
  loginLink: boolean;
  editor: boolean;
  trading: TradingSnapshot | null;
  tradingStale: boolean;
  tradingPublication: TradingPublication | null;
  tradingPublicationEnabled: boolean;
  kisDesk: KisDesk | null;
  kisDeskPreview: boolean;
};

const empty = { projects: [], notes: [] };

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, req, res }) => {
  const { group, slug = "" } = query;
  if (!catalogReadEnabled() || typeof slug !== "string" || (group !== "projects" && group !== "blog")) return { notFound: true };
  const { getPublicCatalog } = await import("@/lib/public-catalog-node");
  const { getOwnerSession, ownerLoginReachable, ownerMenuView } = await import("@/lib/access-node");
  const [snapshot, session, loginLink] = await Promise.all([getPublicCatalog(), getOwnerSession(req.headers.cookie ?? null),
    ownerLoginReachable(req.headers.host ?? null)]);
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Vary", "Cookie");
  const props: Props = {
    result: group === "projects" ? (slug ? "project" : "projects") : (slug ? "note" : "blog"),
    data: empty, slug, owner: ownerMenuView(session), loginLink, editor: process.env.LAB_CATALOG_EDITOR === "1",
    trading: null, tradingStale: false, tradingPublication: null, tradingPublicationEnabled: false, kisDesk: null, kisDeskPreview: false,
  };
  if (!snapshot.available) {
    res.statusCode = 503;
    res.setHeader("Retry-After", "15");
    props.result = "unavailable";
  } else if (slug && !(group === "projects" ? snapshot.projects : snapshot.notes).some(item => item.slug === slug)) {
    res.statusCode = 404;
    props.result = "missing";
  } else {
    // The snapshot contains only published content and approved badge text.
    props.data = JSON.parse(JSON.stringify({ projects: snapshot.projects, notes: snapshot.notes })) as CatalogData;
    if (props.result === "project" && slug === "kis-ai-trading") {
      const { readKisDesk } = await import("@/lib/kis-desk-node");
      const { kisDeskMode } = await import("@/lib/kis-desk");
      props.kisDesk = await readKisDesk(session !== null);
      props.kisDeskPreview = props.kisDesk !== null && kisDeskMode() === "owner";
    }
    if (props.result === "project" && slug === PERSONAL_TRADING_SLUG) {
      const { readTradingPublication, readTradingSnapshot, tradingPublicationConfigured } = await import("@/lib/trading-snapshot-node");
      props.trading = await readTradingSnapshot(false);
      props.tradingStale = isTradingSnapshotStale(props.trading);
      props.tradingPublicationEnabled = tradingPublicationConfigured();
      if (props.tradingPublicationEnabled) props.tradingPublication = await readTradingPublication(false);
    }
  }
  return { props };
};

export default function CatalogDocumentPage({ result, data, slug, owner, loginLink, editor, trading, tradingStale,
  tradingPublication, tradingPublicationEnabled, kisDesk, kisDeskPreview }: Props) {
  const project = result === "project" ? data.projects.find(item => item.slug === slug) : undefined;
  const note = result === "note" ? data.notes.find(item => item.slug === slug) : undefined;
  const title = project?.title ?? note?.title ?? (result === "projects" ? "프로젝트" : result === "blog" ? "최근 작업 기록"
    : result === "missing" ? "페이지를 찾을 수 없습니다" : "카탈로그를 잠시 볼 수 없습니다");
  const description = project?.summary ?? note?.summary;
  return <StudioLayout owner={owner} loginLink={loginLink} catalogEditor={editor} catalogRead>
    <Head><title>{`${title} · Juhkang Lab`}</title>{description && <meta name="description" content={description} />}</Head>
    {project ? <ProjectView project={project} {...data} trading={trading} tradingStale={tradingStale}
      tradingPublication={tradingPublication} tradingPublicationEnabled={tradingPublicationEnabled}
      kisDesk={kisDesk} kisDeskPreview={kisDeskPreview} /> : note ? <NoteView note={note} {...data} />
      : result === "projects" ? <ProjectsView projects={data.projects} /> : result === "blog" ? <BlogView {...data} />
      : <section className="box" aria-labelledby="catalog-response-title"><h1 id="catalog-response-title">{title}</h1>
        <p>{result === "unavailable" ? "잠시 후 다시 열어 주세요." : "주소를 확인하거나 홈으로 돌아가세요."}</p><a href="/">홈으로</a></section>}
  </StudioLayout>;
}
