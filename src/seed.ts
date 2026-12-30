import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Provider } from "./schema.ts";
import { runPoller, SOURCES } from "./poller.ts";

/**
 * Run the poller's own merge on the checked-in fixtures. Writing the parse
 * straight to registry/*.json would drop the rows that are gone from their page.
 */
const FIXTURE_FILES: Record<Provider, string> = {
  openai: "openai-deprecations-2026-12.md",
  anthropic: "anthropic-deprecations-2026-12.md",
  google: "google-deprecations.md",
};

const root = fileURLToPath(new URL("..", import.meta.url));
const { diff, anomalies } = await runPoller({
  fetchImpl: (async (input: unknown) => {
    const src = SOURCES.find((s) => s.url === String(input))!;
    return new Response(
      readFileSync(join(root, "test", "fixtures", FIXTURE_FILES[src.provider]), "utf8"),
    );
  }) as typeof fetch,
  registryDir: join(root, "registry"),
  stateDir: join(root, "state"),
  verifiedAt: process.argv[2] ?? "2026-12-29",
});
if (anomalies.length) throw new Error(anomalies.join("\n"));
console.log(
  `${diff.added.length} added, ${diff.changed.length} changed, ${diff.gone.length} gone from page`,
);
