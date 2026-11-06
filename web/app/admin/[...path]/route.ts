import { denyUnconfiguredAdminRequest } from "../../../lib/access";
import { adminRead } from "../../../lib/access-admin";

export const dynamic = "force-dynamic";

export const runtime = "nodejs";
export const GET = adminRead;
export const HEAD = adminRead;
export const POST = denyUnconfiguredAdminRequest;
export const PUT = denyUnconfiguredAdminRequest;
export const PATCH = denyUnconfiguredAdminRequest;
export const DELETE = denyUnconfiguredAdminRequest;
export const OPTIONS = denyUnconfiguredAdminRequest;
