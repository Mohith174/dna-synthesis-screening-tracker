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
  cites_us_framework: ["stated", "not_stated", "unverified"],
  legal_mandate_in_jurisdiction: ["none", "partial", "binding", "unverified"],
};
const REGIONS = ["North America", "Europe", "Asia-Pacific", "Latin America", "Middle East", "Africa"];

/**
 * Two kinds of cell, with different evidence requirements.
 *
 * DISCLOSURE fields are claims the PROVIDER makes on its own site. Asserting one
 * requires that provider's URL, a note locating the claim, and the date someone
 * read it.
 *
 * EXTERNAL fields are not about what the provider published at all — IGSC
 * membership comes from the consortium's roster, and the legal mandate is a fact
 * about a jurisdiction. Demanding a provider policy_url for those was a modelling
 * error: it would force a fake citation onto a fact the provider never stated.
 * They are instead sourced once, at dataset level, in dataset.sources.
 */
const DISCLOSURE_FIELDS = ["screens_sequences", "screens_customers", "cites_us_framework"];
const EXTERNAL_FIELDS = ["igsc_member", "legal_mandate_in_jurisdiction"];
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

  const disclosed = DISCLOSURE_FIELDS.filter((f) => p[f] !== "unverified");

  if (disclosed.length > 0) {
    if (!p.policy_url) fail(p, `asserts ${disclosed.join(", ")} but has no policy_url`);
    if (!p.source_note) fail(p, `asserts ${disclosed.join(", ")} but has no source_note saying where on the page it appears`);
    if (!p.last_verified) fail(p, `asserts ${disclosed.join(", ")} but has no last_verified date`);
    else if (!ISO_DATE.test(p.last_verified)) fail(p, `last_verified "${p.last_verified}" is not YYYY-MM-DD`);
  } else if (p.last_verified) {
    // last_verified means "a human read this provider's page". Setting it while
    // every disclosure cell is unverified overstates how much checking happened.
    fail(p, "has last_verified but no verified disclosure cell — last_verified tracks reading the provider's page");
  }

  if (p.policy_url && !/^https:\/\//.test(p.policy_url)) fail(p, "policy_url must be https");
  if (p.last_verified && ISO_DATE.test(p.last_verified)) {
    const ageDays = (Date.now() - Date.parse(p.last_verified)) / 86_400_000;
    if (ageDays > 400) warn(p, `last verified ${Math.round(ageDays)} days ago — stale`);
  }
}

if (!ISO_DATE.test(db.dataset?.last_updated || "")) errors.push("dataset.last_updated must be YYYY-MM-DD");
if (!db.dataset?.version) errors.push("dataset.version is required");

// Externally-sourced columns carry no per-row citation, so the dataset-level
// source is the only thing standing behind them. If any row asserts one of these
// fields, the source entry must exist and be dated.
for (const field of EXTERNAL_FIELDS) {
  const anyAsserted = db.providers.some((p) => p[field] !== "unverified");
  if (!anyAsserted) continue;
  const src = db.dataset?.sources?.[field];
  if (!src) errors.push(`rows assert ${field} but dataset.sources.${field} is missing`);
  else {
    if (!src.url) errors.push(`dataset.sources.${field} has no url`);
    if (!ISO_DATE.test(src.retrieved || "")) errors.push(`dataset.sources.${field}.retrieved must be YYYY-MM-DD`);
  }
}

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
