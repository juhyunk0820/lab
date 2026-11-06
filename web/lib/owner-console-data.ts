import "server-only";
import { accessError, requireOwner } from "./access";
import { readOwnerLogSnapshot } from "./access-logs";
import { buildOwnerConsoleData, OwnerConsoleQueryError, parseOwnerConsoleFilters, type OwnerConsoleData } from "./owner-console-core";
import { readPublicDatabaseReadiness } from "./public-db";

export type { OwnerConsoleData, OwnerConsoleEvent, OwnerConsoleFilters } from "./owner-console-core";

/** The only I/O entry point. Both overview and log screens consume this owner-checked DTO. */
export async function readOwnerConsoleData(request: Request): Promise<OwnerConsoleData | Response> {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  try {
    const filters = parseOwnerConsoleFilters(new URL(request.url));
    const snapshot = await readOwnerLogSnapshot(request);
    if (snapshot instanceof Response) return snapshot;
    // Validate revision/page too before any DB I/O. A disconnected event source
    // is still a valid DTO and must not suppress this independent SQL probe.
    buildOwnerConsoleData(snapshot, filters);
    const database = await readPublicDatabaseReadiness();
    // Recheck the server session after a bounded DB wait; an expired/revoked
    // session must not receive private state from an earlier authorization.
    const currentOwner = await requireOwner(request);
    if (currentOwner instanceof Response) return currentOwner;
    return buildOwnerConsoleData(snapshot, filters, Date.now(), database);
  } catch (error) {
    if (error instanceof OwnerConsoleQueryError) return accessError(request, error.status, error.code, error.message);
    return accessError(request, 503, "OWNER_CONSOLE_UNAVAILABLE", "운영 조회를 일시적으로 사용할 수 없습니다.");
  }
}
