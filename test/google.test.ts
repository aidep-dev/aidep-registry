import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseGoogle } from "../src/parsers/google.ts";

const raw = readFileSync(new URL("./fixtures/google-deprecations.md", import.meta.url), "utf8");
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const rows = parseGoogle(raw, { verifiedAt: "2026-12-29" });
const warnings = warn.mock.calls.map((c) => String(c[0]));
const byId = (id: string) => rows.find((r) => r.id === id);

const table = (headers: string[], cells: string[]) =>
  `<table>\n<thead>\n<tr>\n${headers.map((h) => `<th>\n${h}\n</th>`).join("\n")}\n</tr>\n</thead>\n` +
  `<tbody>\n<tr>\n${cells.map((c) => `<th>\n${c}\n</th>`).join("\n")}\n</tr>\n</tbody>\n</table>\n`;

describe("parseGoogle", () => {
  it("retires models listed under Deprecated models", () => {
    expect(byId("google:model:gemini-2.0-flash")).toMatchObject({
      status: "retired",
      dies: "2026-06-01",
      dies_is_earliest_possible: false,
    });
  });

  it("keeps a dated model outside that section deprecated, as an earliest date", () => {
    const live = {
      status: "deprecated",
      dies: "2027-03-15",
      dies_is_earliest_possible: true,
      replacement_id: "gemini-3.1-flash-lite-image",
    };
    expect(byId("google:model:gemini-2.5-flash-image")).toMatchObject(live);
    // a passed earliest date is still not a death
    const later = parseGoogle(raw, { verifiedAt: "2027-06-01" });
    expect(later.find((r) => r.id === "google:model:gemini-2.5-flash-image")).toMatchObject(live);
  });

  it("reads replacements with an explanation, several options, or none", () => {
    const omni = byId("google:model:gemini-omni-1.1-flash")!;
    expect(omni.replacement_id).toBe("gemini-omni-1.2-flash");
    expect(omni.replacement_notes).toContain("route to gemini-omni-1.2-flash");

    const veo = byId("google:model:veo-3.0-generate-001")!;
    expect(veo.replacement_id).toBeNull();
    expect(veo.replacement_notes).toBe(
      "gemini-omni-1.2-flash or the GA models on the Gemini Enterprise Agent Platform",
    );

    expect(byId("google:model:lyria-realtime-exp")!.replacement_id).toBeNull();
  });

  it("includes shut-down agents", () => {
    expect(byId("google:model:antigravity-preview-05-2026")!.status).toBe("retired");
  });

  it("never emits a row without a shutdown date", () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.dies).not.toBeNull();
    expect(byId("google:model:gemini-4-carbon")).toBeUndefined();
  });

  it("logs a table it can't map instead of dropping it silently", () => {
    expect(warnings.some((w) => w.includes("Deprecated features and fields"))).toBe(true);
  });

  it("matches the full-output snapshot", () => {
    expect(rows).toMatchSnapshot();
  });

  it("maps columns by header name even with an inserted column", () => {
    const md =
      "### Deprecated models {#x}\n\n" +
      table(
        ["Model", "Release date", "Notes", "Shutdown date", "Recommended replacement"],
        ["`gemini-x`", "January 1, 2025", "some note", "June 1, 2026", "`gemini-y`"],
      );
    expect(parseGoogle(md, { verifiedAt: "2026-08-16" })[0]).toMatchObject({
      id: "google:model:gemini-x",
      dies: "2026-06-01",
      replacement_id: "gemini-y",
      status: "retired",
    });
  });
});
