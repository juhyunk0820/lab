import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { TradingDashboard } from "@/components/catalog/TradingDashboard";
import { matchesOwnerLoopback, requireOwner } from "@/lib/access-node";
import { readCatalogItem } from "@/lib/catalog-editor-db";
import { CATALOG_PATH, UUID } from "@/lib/catalog-editor-form";
import { PERSONAL_TRADING_SLUG } from "@/lib/trading-dashboard";
import { readTradingPublication, tradingPublicationConfigured } from "@/lib/trading-snapshot-node";

export const dynamic = "force-dynamic";
export const metadata = { title: "KIS 모의 계좌 성과 미리보기", robots: { index: false, follow: false } };

export default async function PrivateTradingPreview({ params }: { params: Promise<{ id: string }> }) {
  const origin = process.env.LAB_CATALOG_EDITOR_ORIGIN;
  const { id } = await params;
  if (process.env.LAB_CATALOG_EDITOR !== "1" || !origin || !UUID.test(id) || !tradingPublicationConfigured()) notFound();
  const request = new Request(origin, { headers: await headers() });
  if (!await matchesOwnerLoopback(request, origin) || (await requireOwner(request)) instanceof Response) notFound();
  const item = await readCatalogItem(id);
  if (!item || item.archived || item.slug !== PERSONAL_TRADING_SLUG) notFound();
  const publication = await readTradingPublication(true);
  if ((await requireOwner(request)) instanceof Response) notFound();
  const back = `${CATALOG_PATH}/${id}?view=preview`;
  return <>
    <p><a className="button" href={back}>카탈로그 미리보기로 돌아가기</a></p>
    <h1>모의 계좌 성과 미리보기</h1>
    <p>로그인한 오너에게만 표시됩니다.</p>
    <TradingDashboard initial={publication} refresh previewEndpoint={back} />
  </>;
}
