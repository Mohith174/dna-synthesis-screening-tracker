# DNA Synthesis Screening Tracker

**A sourced, monthly-updated record of what commercial DNA synthesis providers publicly state about biosecurity screening of orders.**

Screening of synthetic nucleic acid orders is, in most jurisdictions, voluntary. There is no comprehensive public record of which providers say they screen, which say nothing, and which operate under any binding legal requirement. This repository is that record.

🔗 **[dnascreening.mohithkodavati.com](https://dnascreening.mohithkodavati.com)** · 📊 [providers.json](https://dnascreening.mohithkodavati.com/providers.json) · 📄 [providers.csv](https://dnascreening.mohithkodavati.com/providers.csv) · 📐 [methodology](https://dnascreening.mohithkodavati.com/methodology.html)

> **Status: verification in progress.** The provider list is published; policy cells are being verified against primary sources. Every cell currently reads `unverified`, and the site says so prominently. No claim is being made about any company until a maintainer has read that company's own published materials and recorded the source.

---

## The one rule

**If a provider does not publicly say it, the value is `not_stated` — never `no`.**

This dataset documents **disclosure**, not behavior. A company can screen rigorously and never publish a page about it. Recording `no` would assert a fact about internal practice that no external observer can support from public sources.

The rule is not a convention anyone has to remember. `scripts/validate.mjs` fails CI if a screening field is ever set to `no`, and fails CI if any cell moves off `unverified` without a `policy_url`, a `source_note` locating the claim on the page, and a `last_verified` date.

The single exception is IGSC membership, where `no` is permitted — the consortium publishes an authoritative member roster, so absence from a published list is a checkable fact rather than an inference.

---

## What's here

```
data/providers.json      the entire data layer — 24 providers, one record each
data/schema.json         JSON Schema; the precise meaning of every enum value
scripts/build.mjs        static site generator (pre-renders every row into HTML)
scripts/validate.mjs     data integrity gate — runs in CI, blocks unsourced claims
scripts/check-policies.mjs  monthly change detector for provider policy pages
src/assets/              style.css, app.js (progressive enhancement only)
site/                    built output, committed and deployable as-is
docs/launch-package.md   the launch plan, SEO/AEO strategy, and distribution playbook
```

No database, no framework, no dependencies. Node 18+ and the standard library.

```bash
npm run validate   # check data integrity
npm run build      # regenerate site/
npm run serve      # build + serve on :8000
npm run check      # fetch policy pages, diff against stored hashes
```

---

## Two design decisions worth explaining

### Every table row is pre-rendered into static HTML

The obvious build for a JSON-backed table is to `fetch()` the data and render client-side. That would quietly break the entire point of the project.

The crawlers that matter here mostly do not execute JavaScript. Googlebot renders it inconsistently and on a delay; `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and `CCBot` largely do not run it at all. A client-rendered table is, to all of them, an empty page. A dataset published to be quoted has to be *in the markup*.

So `scripts/build.mjs` writes all 24 rows into `site/index.html` at build time, and `src/assets/app.js` only adds search, filtering, and sorting on top of markup that already exists. If the script never runs, a reader still gets the complete dataset.

### Automation detects change; it never edits data

`scripts/check-policies.mjs` fetches each provider's policy page monthly, reduces it to comparable text, hashes it, and compares against the previous run. Any difference **opens a GitHub issue**. It does not touch `providers.json`.

Deciding whether a reworded paragraph constitutes a policy change is a judgement call, and it stays with a person. That separation is what makes the dataset defensible.

The non-obvious part is the text reduction. Hashing raw HTML would flag every provider every month — corporate pages embed build ids, CSRF tokens, copyright years, and cache-busting query strings that change on every request. The extractor drops non-content elements, then blanks out volatile token *shapes* (UUIDs, long hex strings, ISO timestamps, four-digit years) before hashing, so the signal is the prose and not the plumbing.

---

## Contributing a verified cell

The bar is deliberately high, and CI enforces it.

1. Find the provider's **own** public page describing its screening or biosecurity policy. Secondary reporting is never an acceptable source.
2. Set `policy_url` to that page.
3. Set `source_note` precisely enough to re-find the claim: `"Biosecurity page, para 3"`.
4. Set `last_verified` to today, `YYYY-MM-DD`.
5. Set the disclosure fields to `stated` or `not_stated` — never `no`.
6. Run `npm run validate && npm run build` and commit the regenerated `site/`.

Additions are welcome, particularly providers outside the US and EU, which are underrepresented in every existing list. Corrections are welcome from anyone, including people who work at listed providers — [open an issue](https://github.com/Mohith174/dna-synthesis-screening-tracker/issues/new) with the URL and the text.

---

## Scope: what this project does not do

This tracker records **public policy disclosure only**.

It does not test, probe, or evaluate any screening system. No sequences are submitted to any provider, no orders are placed, and no bypass of any control is attempted, demonstrated, or described. That work would be both a different project and the wrong thing to do; the contribution here is documentation of the public record.

Known limits are listed in full in the [methodology](https://dnascreening.mohithkodavati.com/methodology.html): English-language sources only, a seed rather than exhaustive provider list, and benchtop synthesis devices out of scope for this version.

---

## Background

- International Gene Synthesis Consortium — [igscteam.org](https://genesynthesisconsortium.org/)
- US HHS, *Screening Framework Guidance for Providers and Users of Synthetic Nucleic Acids*
- Accompanying essay: [Why the synthesis step is the chokepoint](https://mohithkodavati.com/writing/dna-synthesis-screening)

---

## License

Code MIT · Data [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Journalists and researchers may reuse the dataset freely with attribution; no permission request needed. See [LICENSE](LICENSE).

Maintained by [Mohith Kodavati](https://mohithkodavati.com).
