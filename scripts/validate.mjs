#!/usr/bin/env node
/**
 * Data integrity gate. Runs in CI on every push and PR.
 *
 * The project's credibility rests on one promise: no cell asserts anything that
 * isn't backed by a dated, located, public source. A promise enforced only by
 * the maintainer's memory is a promise that breaks on a tired Sunday. So it is
 * enforced here instead, and a violation fails the build.
 *
 * The rules that matter most:
 *   - any cell that has moved off "unverified" must carry a policy_url,
 *     a source_note, and a last_verified date;
 *   - screening fields may never be "no" -- only stated / not_stated /
 *     unverified. Recording "no" would assert a fact about internal company
 *     practice that no public source can support, which is exactly the error
 *     that would make this dataset indefensible.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = JSON.parse(readFileSync(join(ROOT, "data", "providers.json"), "utf8"));

const ENUMS = {
  igsc_member: ["yes", "no", "unverified"],
  screens_sequences: ["stated", "not_stated", "unverified"],
  screens_customers: ["stated", "not_stated", "unverified"],
  cites_hhs_framework: ["stated", "not_stated", "unverified"],
  legal_mandate_in_jurisdiction: ["none", "partial", "binding", "unverified"],
};
const REGIONS = ["North America", "Europe", "Asia-Pacific", "Latin America", "Middle East", "Africa"];
const DISCLOSURE_FIELDS = ["screens_sequences", "screens_customers", "cites_hhs_framework"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const errors = [];
const warnings = [];
const seenIds = new Set();
const seenNames = new Set();

const fail = (p, msg) => errors.push(`${p.id || "(no id)"}: ${msg}`);
const warn = (p, msg) => warnings.push(`${p.id || "(no id)"}: ${msg}`);

for (const p of db.providers) {
  if (!p.id || !/^[a-z0-9-]+$/.test(p.id)) fail(p, `id must be kebab-case, got ${JSON.stringify(p.id)}`);
  if (seenIds.has(p.id)) fail(p, "duplicate id");
  seenIds.add(p.id);

  const nameKey = String(p.name || "").trim().toLowerCase();
  if (!nameKey) fail(p, "missing name");
  if (seenNames.has(nameKey)) fail(p, `duplicate provider name "${p.name}"`);
  seenNames.add(nameKey);

  if (!REGIONS.includes(p.hq_region)) fail(p, `hq_region "${p.hq_region}" is not one of: ${REGIONS.join(", ")}`);
  if (!p.hq_country) fail(p, "missing hq_country");

  for (const [field, allowed] of Object.entries(ENUMS)) {
    if (!allowed.includes(p[field])) {
      fail(p, `${field} = ${JSON.stringify(p[field])} — must be one of: ${allowed.join(" | ")}`);
    }
  }

  // The core rule, mechanised.
  for (const field of DISCLOSURE_FIELDS) {
    if (p[field] === "no") {
      fail(p, `${field} may never be "no" — use "not_stated". This dataset records disclosure, not behavior.`);
    }
  }

  const asserted = [
    ...DISCLOSURE_FIELDS.filter((f) => p[f] !== "unverified"),
    ...(p.igsc_member !== "unverified" ? ["igsc_member"] : []),
    ...(p.legal_mandate_in_jurisdiction !== "unverified" ? ["legal_mandate_in_jurisdiction"] : []),
  ];

  if (asserted.length > 0) {
    if (!p.last_verified) fail(p, `asserts ${asserted.join(", ")} but has no last_verified date`);
    else if (!ISO_DATE.test(p.last_verified)) fail(p, `last_verified "${p.last_verified}" is not YYYY-MM-DD`);

    // A jurisdiction finding is sourced from law, not from the company's site,
    // so it is the one assertion that does not require a policy_url.
    const needsSource = asserted.some((f) => f !== "legal_mandate_in_jurisdiction");
    if (needsSource) {
      if (!p.policy_url) fail(p, `asserts ${asserted.join(", ")} but has no policy_url`);
      if (!p.source_note) fail(p, `asserts ${asserted.join(", ")} but has no source_note saying where on the page it appears`);
    }
  }

  if (p.policy_url && !/^https:\/\//.test(p.policy_url)) fail(p, "policy_url must be https");
  if (p.last_verified && ISO_DATE.test(p.last_verified)) {
    const ageDays = (Date.now() - Date.parse(p.last_verified)) / 86_400_000;
    if (ageDays > 400) warn(p, `last verified ${Math.round(ageDays)} days ago — stale`);
  }
}

if (!ISO_DATE.test(db.dataset?.last_updated || "")) errors.push("dataset.last_updated must be YYYY-MM-DD");
if (!db.dataset?.version) errors.push("dataset.version is required");

/* ------------------------------------------------------------------ output */

const verified = db.providers.filter((p) => p.last_verified).length;
console.log(`validating ${db.providers.length} providers (${verified} verified)…\n`);

for (const w of warnings) console.log(`  warn  ${w}`);
for (const e of errors) console.error(`  ERROR ${e}`);

if (errors.length) {
  console.error(`\n✗ ${errors.length} error(s). Fix data/providers.json.`);
  process.exit(1);
}
console.log(`\n✓ data valid${warnings.length ? ` (${warnings.length} warning(s))` : ""}`);
