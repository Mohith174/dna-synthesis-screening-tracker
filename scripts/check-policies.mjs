#!/usr/bin/env node
/**
 * Monthly change detector for provider policy pages.
 *
 * Fetches every provider's policy_url, reduces the page to its meaningful text,
 * hashes it, and compares against the hash stored from the previous run.
 * Anything that moved gets reported so a human can look at it.
 *
 * This script NEVER edits providers.json. Automation's job is to notice that a
 * page changed; deciding what the change means -- and whether a cell should move
 * from "not_stated" to "stated" -- is a judgement call that stays with a person.
 * That separation is the whole reason the dataset can be trusted.
 *
 * Zero dependencies (Node 18+ for global fetch).
 *
 *   node scripts/check-policies.mjs           # check, write report, update hashes
 *   node scripts/check-policies.mjs --dry-run # check without writing hashes
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HASHES = join(ROOT, "data", ".policy-hashes.json");
const REPORT = join(ROOT, "data", ".last-check-report.md");

const DRY = process.argv.includes("--dry-run");
const TIMEOUT_MS = 30_000;
const CONCURRENCY = 4;          // polite: these are other people's servers
const UA =
  "dna-synthesis-screening-tracker/0.1 (+https://github.com/Mohith174/dna-synthesis-screening-tracker; policy change monitor; contact via GitHub issues)";

/* ------------------------------------------------------------ extraction */

/**
 * Reduce HTML to comparable text.
 *
 * The hard part is not stripping tags, it is avoiding false positives. Most
 * corporate pages embed something that changes on every request -- a build id,
 * a CSRF token, a copyright year, a "last updated" clock, a cache-busting query
 * string. Hashing raw HTML would flag all 24 providers every single month and
 * the alert would become noise within two runs.
 *
 * So: drop non-content elements entirely, strip tags, then blank out the
 * volatile token shapes before hashing.
 */
export function extractText(html) {
  let t = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(head|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  // Decode the entities common enough to matter; anything else is noise.
  t = t
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&[a-z]+;/gi, " ");

  // Volatile shapes -> constant placeholders.
  t = t
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "«uuid»")
    .replace(/\b[0-9a-f]{32,}\b/gi, "«hash»")
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, "«ts»")
    .replace(/\b(19|20)\d{2}\b/g, "«year»")
    .replace(/\b\d{6,}\b/g, "«num»");

  return t.replace(/\s+/g, " ").trim().toLowerCase();
}

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/* ---------------------------------------------------------------- fetching */

async function fetchPolicy(provider) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(provider.policy_url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
    });
    if (!res.ok) return { id: provider.id, status: "error", detail: `HTTP ${res.status}` };

    const text = extractText(await res.text());
    if (text.length < 200) {
      // Almost always a JS-only page or a bot wall, not a real policy change.
      return { id: provider.id, status: "error", detail: `thin response (${text.length} chars) — likely JS-rendered or blocked` };
    }
    return { id: provider.id, status: "ok", hash: sha(text), length: text.length };
  } catch (err) {
    const detail = err.name === "AbortError" ? `timeout after ${TIMEOUT_MS / 1000}s` : err.message;
    return { id: provider.id, status: "error", detail };
  } finally {
    clearTimeout(timer);
  }
}

async function pool(items, limit, worker) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) out.push(await worker(items[i++]));
    })
  );
  return out;
}

/* -------------------------------------------------------------------- main */

const db = JSON.parse(readFileSync(join(ROOT, "data", "providers.json"), "utf8"));
const byId = new Map(db.providers.map((p) => [p.id, p]));

const tracked = db.providers.filter((p) => p.policy_url);
const untracked = db.providers.filter((p) => !p.policy_url);

const prev = existsSync(HASHES) ? JSON.parse(readFileSync(HASHES, "utf8")) : { checked_at: null, hashes: {} };

if (tracked.length === 0) {
  const msg =
    `No provider has a \`policy_url\` yet, so there is nothing to watch.\n\n` +
    `Add policy URLs to \`data/providers.json\` as you verify each provider; ` +
    `this monitor starts covering a provider the moment its URL is filled in. ` +
    `(${untracked.length} provider${untracked.length === 1 ? "" : "s"} currently awaiting a URL.)\n`;
  writeFileSync(REPORT, msg);
  console.log(msg);
  console.log("::notice::no policy URLs recorded yet — nothing to check");
  process.exit(0);
}

console.log(`checking ${tracked.length} policy URL(s) at concurrency ${CONCURRENCY}…`);
const results = await pool(tracked, CONCURRENCY, fetchPolicy);

const changed = [];
const added = [];
const errors = [];
const unchanged = [];
const next = { ...prev.hashes };

for (const r of results) {
  if (r.status === "error") {
    errors.push(r);
    continue;
  }
  const before = prev.hashes[r.id];
  if (!before) added.push(r);
  else if (before !== r.hash) changed.push(r);
  else unchanged.push(r);
  next[r.id] = r.hash;
}

/* ------------------------------------------------------------------ report */

const today = new Date().toISOString().slice(0, 10);
const line = (r) => {
  const p = byId.get(r.id);
  return `- **${p.name}** (${p.hq_country}) — [policy page](${p.policy_url})${r.detail ? ` — ${r.detail}` : ""}`;
};

let report = `## Policy check — ${today}\n\n`;
report += `Checked ${results.length} policy page${results.length === 1 ? "" : "s"}. `;
report += `**${changed.length} changed**, ${added.length} newly tracked, ${unchanged.length} unchanged, ${errors.length} unreachable.\n\n`;

if (changed.length) {
  report += `### Changed since last check\n\nThese pages' text differs from the stored hash. Review each one and update \`data/providers.json\` if the disclosure actually moved — a wording tweak is not a policy change.\n\n`;
  report += changed.map(line).join("\n") + "\n\n";
}
if (added.length) {
  report += `### Newly tracked\n\nFirst successful fetch; baseline hash recorded. No comparison possible yet.\n\n`;
  report += added.map(line).join("\n") + "\n\n";
}
if (errors.length) {
  report += `### Unreachable\n\nNot necessarily a problem — bot walls and JS-only pages look like this. Worth a manual look if one persists across several runs.\n\n`;
  report += errors.map(line).join("\n") + "\n\n";
}
if (untracked.length) {
  report += `### Awaiting a policy URL (${untracked.length})\n\nNot yet monitored: ${untracked.map((p) => p.name).join(", ")}.\n\n`;
}
report += `---\n<sub>Generated by \`scripts/check-policies.mjs\`. Automation detects change only; it never edits the dataset.</sub>\n`;

writeFileSync(REPORT, report);

if (!DRY) {
  writeFileSync(HASHES, JSON.stringify({ checked_at: today, hashes: next }, null, 2) + "\n");
}

console.log(report);

// Consumed by the workflow to decide whether to open an issue.
if (process.env.GITHUB_OUTPUT) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `changed=${changed.length}\nerrors=${errors.length}\nchecked=${results.length}\n`
  );
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}
