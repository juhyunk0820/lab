import "server-only";
import { createGitHubActivityLoader } from "./github-activity-core";

// Process-local, bounded, single-flight cache; no build-time snapshot or disk state.
export const getGitHubActivity = createGitHubActivityLoader();
