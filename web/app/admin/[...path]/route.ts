import { denyUnconfiguredAdminRequest } from "../../../lib/access";
import { adminPost, adminRead } from "../../../lib/access-admin";

export const dynamic = "force-dynamic";

export const runtime = "nodejs";
export const GET = adminRead;
export const HEAD = adminRead;
export const POST = adminPost;
export const PUT = denyUnconfiguredAdminRequest;
export const PATCH = denyUnconfiguredAdminRequest;
export const DELETE = denyUnconfiguredAdminRequest;
export const OPTIONS = denyUnconfiguredAdminRequest;
