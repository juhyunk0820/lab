import { publishedReleases } from '@/lib/release-notes';
import { releaseCardSvg } from '@/lib/release-notes-core.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET() {
  const { releases } = await publishedReleases();
  return new Response(releaseCardSvg(releases[0] ?? null), { headers: {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'no-cache, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'none'; sandbox",
    'X-Robots-Tag': 'noindex, nofollow',
  } });
}
export async function HEAD() { const response = await GET(); return new Response(null, { headers: response.headers }); }
