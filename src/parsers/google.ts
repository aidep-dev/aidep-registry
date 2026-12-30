import { load } from "cheerio";
import type { Parser, RegistryRow } from "../schema.ts";
import { validateRows, sortRows } from "../schema.ts";
import { parseDateCell } from "../dates.ts";
import { codeSpans, plainText } from "../tables.ts";

const SOURCE_URL = "https://aistudio.google.com/docs/deprecations";

/**
 * Parse https://aistudio.google.com/docs/deprecations.md: markdown headings with
 * HTML tables between them, ids in backticks. The page without ".md" is a JS
 * shell with no tables in it.
 * Only rows with an announced shutdown date become registry rows: active models
 * with "No shutdown date announced" would alert on everything current.
 */
export const parseGoogle: Parser = (raw, opts) => {
  const rows: RegistryRow[] = [];
  let heading = "";

  for (const block of raw.matchAll(/^#{2,3} (.+)$|<table[^>]*>[\s\S]*?<\/table>/gm)) {
    if (block[1] !== undefined) {
      heading = block[1];
      continue;
    }
    const $ = load(block[0]);
    // Map columns by header name, never by position: an inserted column would
    // otherwise silently shift model/date/replacement into the wrong fields.
    const headers = $("thead th")
      .map((_, th) => $(th).text().trim())
      .get();
    const modelIdx = headers.findIndex((h) => /^(model|agent)$/i.test(h));
    const diesIdx = headers.findIndex((h) => /shutdown/i.test(h));
    const replIdx = headers.findIndex((h) => /replacement/i.test(h));
    if (modelIdx === -1 || diesIdx === -1 || replIdx === -1) {
      console.warn(`google: skipped table under "${heading}" with columns ${headers.join(", ")}`);
      continue;
    }
    // "Already-shutdown models and agents are listed under the Deprecated models
    // and Deprecated agents sections."
    const shutdownSection = /^deprecated (models|agents)\b/i.test(heading);

    $("tbody tr").each((_, tr) => {
      // the first body row uses th cells, the rest td
      const cells = $(tr)
        .children("td, th")
        .map((_, c) => $(c).text().replace(/\s+/g, " ").trim())
        .get();
      const model = codeSpans(cells[modelIdx] ?? "")[0];
      if (!model) return;

      const dies = parseDateCell(cells[diesIdx] ?? "");
      if (dies === null) return; // no shutdown date announced -> still active, skip

      // Shutdown dates are the *earliest possible*, so a passed date alone does
      // not mean retired; being listed as already shut down does.
      const retired = shutdownSection && dies < opts.verifiedAt;

      // "`x`", "`x` (why)", "`x` or the GA models on [...](...)", "None (why)"
      const cell = cells[replIdx] ?? "";
      const single = cell.match(/^`([^`]+)`(?:\s*\((.*)\))?$/);

      rows.push({
        id: `google:model:${model.toLowerCase()}`,
        provider: "google",
        surface: "model",
        api_ids: [model],
        status: retired ? "retired" : "deprecated",
        announced: null, // the page lists release dates, not announcement dates
        dies,
        dies_is_earliest_possible: !retired,
        replacement_id: single ? single[1] : null,
        replacement_notes: plainText(single ? (single[2] ?? "") : cell) || null,
        migration_url: null,
        source_url: SOURCE_URL,
        verified_at: opts.verifiedAt,
        platform: "first-party",
      });
    });
  }

  return sortRows(validateRows(rows));
};
