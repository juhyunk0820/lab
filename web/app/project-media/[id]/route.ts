import { catalogPhotosEnabled } from "@/lib/catalog-media";
import { UUID } from "@/lib/catalog-editor-form";
import { photoResponse, type StoredPhoto } from "@/lib/catalog-media-store";
import { catalogReadEnabled } from "@/lib/catalog-mode";
import { getPublicPool } from "@/lib/public-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const status = (code: number) => new Response(null,{ status:code, headers:{
  "Cache-Control":"private, no-store, max-age=0",
  ...(code===503 ? { "Retry-After":"15" } : {}),
} });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!catalogReadEnabled() || !catalogPhotosEnabled() || !UUID.test(id)) return status(404);
  try {
    const { rows } = await (await getPublicPool()).query<StoredPhoto>(
      "SELECT id,digest,bytes FROM published.catalog_media_files WHERE id=$1",[id]);
    return rows[0] ? await photoResponse(request,rows[0]) : status(404);
  } catch { return status(503); }
}

export const HEAD = GET;
