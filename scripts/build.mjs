#!/usr/bin/env node
/**
 * Static site generator for the DNA synthesis screening tracker.
 *
 * Why a build step at all, for one table?
 *
 * Because the crawlers that matter here do not run JavaScript. Googlebot renders
 * JS inconsistently and on a delay; the AI answer-engine crawlers (GPTBot,
 * ClaudeBot, PerplexityBot, Google-Extended, CCBot) largely do not execute it at
 * all. A table hydrated client-side from providers.json is, to every one of them,
 * an empty page -- which would defeat the entire purpose of publishing a dataset
 * you want quoted.
 *
 * So every row is written into the HTML here, at build time. site/app.js only
 * adds search/sort/filter on top of markup that already exists.
 *
 * Zero dependencies, Node built-ins only, so CI needs no install step.
 */

import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "site");

/**
 * Canonical location.
 *
 * The tracker deploys as its own Vercel project, but it is SERVED from a path on
 * the main domain via a rewrite there. That is deliberate: a subdomain is treated
 * by search engines as a separate site and would inherit none of the main
 * domain's authority, which for a project whose whole strategy is earning
 * citations means throwing away the compounding. The rewrite is a proxy, so
 * crawlers only ever see one origin.
 *
 * Consequence for this file: every in-page href must be RELATIVE (style.css, not
 * /style.css) so the site works at whatever path it is mounted under, while
 * every URL that appears in metadata — canonical, og:url, JSON-LD, sitemap — must
 * be the absolute public address. ORIGIN is that address.
 */
const SITE = {
  origin: "https://www.mohithkodavati.com",
  base: "/dna-screening",
  author: "Mohith Kodavati",
  authorUrl: "https://www.mohithkodavati.com",
  repo: "https://github.com/Mohith174/dna-synthesis-screening-tracker",
  essayUrl: "https://www.mohithkodavati.com/writing/dna-synthesis-screening",
};

const ORIGIN = SITE.origin + SITE.base;

const db = JSON.parse(readFileSync(join(ROOT, "data", "providers.json"), "utf8"));
const { dataset, providers } = db;

/* ------------------------------------------------------------------ helpers */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

// JSON-LD is injected into HTML, so "</script>" inside a string would close the
// block early. Escaping the forward slash is the standard defence.
const jsonld = (obj) =>
  JSON.stringify(obj, null, 2).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");

const count = (field, value) => providers.filter((p) => p[field] === value).length;

const stats = {
  total: providers.length,
  verified: providers.filter((p) => p.last_verified !== null).length,
  igscMembers: count("igsc_member", "yes"),
  nonMembers: count("igsc_member", "no"),
  statesScreening: count("screens_sequences", "stated"),
  silent: count("screens_sequences", "not_stated"),
  citesFramework: count("cites_us_framework", "stated"),
  bindingMandate: count("legal_mandate_in_jurisdiction", "binding"),
  partialMandate: count("legal_mandate_in_jurisdiction", "partial"),
  regions: [...new Set(providers.map((p) => p.hq_region))].sort(),
  countries: [...new Set(providers.map((p) => p.hq_country))].sort(),
};

const FULLY_UNVERIFIED = stats.verified === 0;
const PARTIALLY_VERIFIED = stats.verified > 0 && stats.verified < stats.total;

/* ------------------------------------------------------- cell presentation */

const CELL = {
  stated: { label: "Stated", cls: "yes", title: "The provider publicly states this." },
  not_stated: {
    label: "Not stated",
    cls: "no-claim",
    title: "We read the provider's public materials and found no such claim. This is NOT a finding that the provider does not screen.",
  },
  unverified: { label: "Unverified", cls: "unknown", title: "Not yet checked by a maintainer." },
  yes: { label: "Yes", cls: "yes", title: "Listed on the IGSC public member roster." },
  no: { label: "No", cls: "no", title: "Not listed on the IGSC public member roster." },
  none: { label: "None", cls: "no", title: "No legal screening requirement identified in this jurisdiction." },
  partial: { label: "Partial", cls: "partial", title: "Requirement attaches to some transactions only." },
  binding: { label: "Binding", cls: "yes", title: "A legal requirement to screen applies." },
};

const cell = (v) => {
  const c = CELL[v] ?? CELL.unverified;
  return `<td class="c c--${c.cls}" data-v="${esc(v)}"><span title="${esc(c.title)}">${esc(c.label)}</span></td>`;
};

/* -------------------------------------------------------------- the table */

const row = (p) => `        <tr id="${esc(p.id)}" data-region="${esc(p.hq_region)}" data-verified="${p.last_verified ? 1 : 0}">
          <th scope="row" class="name">${
            p.policy_url
              ? `<a href="${esc(p.policy_url)}" rel="nofollow noopener" target="_blank">${esc(p.name)}</a>`
              : esc(p.name)
          }${p.source_note ? `<span class="src" title="${esc(p.source_note)}">src</span>` : ""}</th>
          <td class="geo">${esc(p.hq_country)}</td>
${cell(p.igsc_member).replace(/^/, "          ")}
${cell(p.screens_sequences).replace(/^/, "          ")}
${cell(p.screens_customers).replace(/^/, "          ")}
${cell(p.cites_us_framework).replace(/^/, "          ")}
${cell(p.legal_mandate_in_jurisdiction).replace(/^/, "          ")}
          <td class="date">${p.last_verified ? `<time datetime="${esc(p.last_verified)}">${esc(p.last_verified)}</time>` : ""}</td>
        </tr>`;

// Verified rows first. With 11 of 24 still unchecked, sorting by region would
// scatter grey rows through the table and the whole thing reads as unfinished;
// leading with substantiated rows shows what the dataset actually establishes.
const tableRows = providers
  .slice()
  .sort(
    (a, b) =>
      (b.last_verified ? 1 : 0) - (a.last_verified ? 1 : 0) ||
      a.hq_region.localeCompare(b.hq_region) ||
      a.name.localeCompare(b.name)
  )
  .map(row)
  .join("\n");

/* ---------------------------------------------------------- AEO: the FAQ */

/**
 * These are written answer-first: the first sentence stands alone as a quotable
 * claim, because that is the unit an answer engine actually lifts. Each one is
 * also the literal phrasing of a query someone would type.
 */
const FAQ = [
  {
    q: "Are DNA synthesis providers legally required to screen orders?",
    a: `No jurisdiction reviewed in this dataset imposes a general legal duty on providers to screen synthetic nucleic acid orders. The strongest instrument identified is the United States OSTP/NSTC Framework for Nucleic Acid Synthesis Screening of April 2024, and it operates as a procurement condition rather than a direct obligation: federally funded purchasers must buy from providers that publicly self-attest to screening, so a provider faces no penalty for declining to attest — it simply becomes ineligible for that segment of the market. Of the ${stats.total} providers tracked, ${stats.bindingMandate} operate under an identified binding requirement.`,
  },
  {
    q: "What is the International Gene Synthesis Consortium (IGSC)?",
    a: `The IGSC is a voluntary industry association of commercial gene synthesis companies whose members commit to screening both order sequences and customers against a shared protocol. Membership is elective: a provider that never joins is not in violation of anything, and a member that relaxes its policy triggers no filing, notice, or penalty. That is why membership is a useful signal but not a guarantee, and why non-membership is not evidence of wrongdoing.`,
  },
  {
    q: "Why does this tracker say “not stated” instead of “does not screen”?",
    a: `Because the dataset documents public disclosure, not company behavior. A provider can screen rigorously and never publish a page describing it. Recording “no” would assert a fact about internal practice that no external observer can verify from public sources. Every cell therefore reads “stated”, “not stated”, or “unverified”, and “not stated” means only that no public claim was found.`,
  },
  {
    q: "Which DNA synthesis providers publicly state that they screen orders?",
    a: FULLY_UNVERIFIED
      ? `Verification is in progress. This tracker currently lists ${stats.total} commercial DNA and gene synthesis providers across ${stats.countries.length} countries, with per-provider disclosure status being verified against each company's own published biosecurity materials. Figures will be published here as cells are sourced.`
      : `Of the ${stats.total} commercial DNA synthesis providers tracked, ${stats.statesScreening} publicly state that they screen order sequences and ${stats.citesFramework} publicly reference a US nucleic acid synthesis screening framework. ${stats.igscMembers} appear on the International Gene Synthesis Consortium member roster and ${stats.nonMembers} do not. ${stats.verified} of ${stats.total} rows have been verified against the provider's own published materials so far; the remainder are marked unverified, which is an absence of a finding rather than a negative one. Each verified cell links to the provider's own source page and records the date it was read.`,
  },
  {
    q: "Why does DNA synthesis screening matter for AI-designed genomes?",
    a: `Because a designed genome is only a text file until a synthesis provider prints it. Turning a generated sequence into a physical organism requires a commercial supplier to accept the order, manufacture the strand, and ship it — making synthesis the one physical chokepoint in an otherwise all-software pipeline. Conventional screening also works by matching orders against databases of known hazardous sequences, an approach built on recognition that is structurally poorly suited to sequences a generative model produced precisely because they have never existed.`,
  },
  {
    q: "How often is this tracker updated?",
    a: `Monthly. An automated job re-fetches every provider's policy URL, hashes the extracted page text, and compares it against the stored hash from the previous run; any change opens a GitHub issue for human review. The dataset was last updated on ${dataset.last_updated}, and every row carries its own independent last-verified date.`,
  },
];

/* ------------------------------------------------------------- structured data */

const datasetLd = {
  "@context": "https://schema.org",
  "@type": "Dataset",
  "@id": `${ORIGIN}/#dataset`,
  name: dataset.name,
  alternateName: "DNA Synthesis Screening Tracker",
  description: dataset.description,
  url: ORIGIN,
  license: "https://creativecommons.org/licenses/by/4.0/",
  version: dataset.version,
  dateModified: dataset.last_updated,
  isAccessibleForFree: true,
  creator: { "@type": "Person", name: SITE.author, url: SITE.authorUrl },
  publisher: { "@type": "Person", name: SITE.author, url: SITE.authorUrl },
  keywords: [
    "DNA synthesis screening",
    "gene synthesis biosecurity",
    "synthetic nucleic acid screening",
    "International Gene Synthesis Consortium",
    "IGSC",
    "HHS screening framework",
    "biosecurity policy",
    "synthetic biology governance",
    "DNA synthesis providers",
  ],
  spatialCoverage: stats.countries.join(", "),
  measurementTechnique:
    "Manual review of each provider's publicly published biosecurity and gene synthesis policy pages, recorded with source URL and location of the claim.",
  variableMeasured: [
    { "@type": "PropertyValue", name: "igsc_member", description: "Listed on the IGSC public member roster" },
    { "@type": "PropertyValue", name: "screens_sequences", description: "Publicly states that order sequences are screened" },
    { "@type": "PropertyValue", name: "screens_customers", description: "Publicly states that customers are verified" },
    { "@type": "PropertyValue", name: "cites_us_framework", description: "Publicly references the US HHS (2010) or OSTP/NSTC (2024) nucleic acid synthesis screening framework" },
    { "@type": "PropertyValue", name: "legal_mandate_in_jurisdiction", description: "Binding legal screening requirement in the HQ jurisdiction" },
  ],
  distribution: [
    {
      "@type": "DataDownload",
      encodingFormat: "application/json",
      contentUrl: `${ORIGIN}/providers.json`,
      name: "providers.json",
    },
    {
      "@type": "DataDownload",
      encodingFormat: "text/csv",
      contentUrl: `${ORIGIN}/providers.csv`,
      name: "providers.csv",
    },
  ],
  citation: [
    "US Department of Health and Human Services, Screening Framework Guidance for Providers and Users of Synthetic Nucleic Acids",
    "International Gene Synthesis Consortium, Harmonized Screening Protocol",
  ],
};

const faqLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${ORIGIN}/#faq`,
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${ORIGIN}/#website`,
  url: ORIGIN,
  name: "DNA Synthesis Screening Tracker",
  inLanguage: "en",
  author: { "@type": "Person", name: SITE.author, url: SITE.authorUrl },
  about: { "@type": "Thing", name: "Biosecurity screening of commercial DNA synthesis orders" },
};

/* ------------------------------------------------------------------- shell */

const TITLE = "DNA Synthesis Screening Tracker — which providers publicly screen orders";
const DESC = `Public-disclosure status of biosecurity screening at ${stats.total} commercial DNA and gene synthesis providers across ${stats.countries.length} countries. Sourced, dated, and updated monthly. Documents what providers publicly state, not what they do.`;

const page = ({ path, title, description, ld, body, cls = "" }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${ORIGIN}${path}">
<meta name="author" content="${esc(SITE.author)}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="DNA Synthesis Screening Tracker">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${ORIGIN}${path}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><text y='14' font-size='14'>🧬</text></svg>">
<link rel="stylesheet" href="style.css">
<link rel="alternate" type="application/json" href="providers.json" title="Provider dataset (JSON)">
${ld.map((o) => `<script type="application/ld+json">\n${jsonld(o)}\n</script>`).join("\n")}
</head>
<body class="${cls}">
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="./"><b>◈</b> DNA Synthesis Screening Tracker</a>
    <nav>
      <a href="methodology.html">Methodology</a>
      <a href="providers.csv" download>CSV</a>
      <a href="providers.json">JSON</a>
      <a href="${SITE.repo}" rel="noopener">GitHub</a>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap">
    <p>Maintained by <a href="${SITE.authorUrl}" rel="author">${esc(SITE.author)}</a>. Data <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>, code MIT. Free to reuse with attribution.</p>
    <p>v${esc(dataset.version)} · updated <time datetime="${esc(dataset.last_updated)}">${esc(dataset.last_updated)}</time> · <a href="${SITE.repo}/issues/new" rel="noopener">report a correction</a></p>
  </div>
</footer>
<script src="app.js" defer></script>
</body>
</html>
`;

/* -------------------------------------------------------------- index page */

const pct = Math.round((stats.verified / stats.total) * 100);

const statTiles = `      <div class="tile tile--flag"><span class="n">${stats.bindingMandate}</span><span class="l">under a binding legal mandate to screen</span></div>
      <div class="tile"><span class="n">${stats.igscMembers}<span style="color:var(--ink-4)">/${stats.total}</span></span><span class="l">on the IGSC member roster</span></div>
      <div class="tile"><span class="n">${stats.statesScreening}</span><span class="l">publicly state they screen sequences</span></div>
      <div class="tile"><span class="n">${stats.citesFramework}</span><span class="l">cite a US screening framework</span></div>`;

const indexBody = `  <section class="hero">
    <div class="wrap">
      <div>
        <p class="eyebrow">Finding · ${stats.countries.length} countries · updated ${esc(dataset.last_updated)}</p>
        <p class="claim">
          <span class="big">${stats.bindingMandate}<span class="of"> of ${stats.total}</span></span>
          commercial DNA synthesis providers operate under a binding legal requirement to screen what they sell.
        </p>
      </div>

      <div>
        <h1>Which DNA synthesis providers publicly state that they screen orders?</h1>
        <p class="lede">
          A designed genome is a text file until a synthesis provider prints it. That printing step is the one
          physical chokepoint in an otherwise all-software pipeline — and screening at that chokepoint is, almost
          everywhere, <strong>voluntary</strong>. This is a sourced record of what ${stats.total} commercial
          providers publicly state. It documents disclosure, not behavior.
        </p>
        <div class="stats">
${statTiles}
        </div>
      </div>
    </div>
  </section>

  <section class="bar" aria-label="Filter the table">
    <div class="wrap">
      <label class="sr-only" for="q">Search providers</label>
      <input id="q" type="search" placeholder="Search provider or country…" autocomplete="off">
      <label class="sr-only" for="region">Filter by region</label>
      <select id="region">
        <option value="">All regions</option>
${stats.regions.map((r) => `        <option value="${esc(r)}">${esc(r)}</option>`).join("\n")}
      </select>
      <button id="onlyVerified" type="button" aria-pressed="false">Verified only</button>
      <button id="reset" type="button">Reset</button>
      <span class="count" id="shown" aria-live="polite"></span>
      <span class="gauge" title="${stats.verified} of ${stats.total} rows read against the provider's own published materials">
        <span class="track"><span class="fill" style="width:${pct}%"></span></span>
        ${stats.verified}/${stats.total} verified
      </span>
    </div>
  </section>

  <div class="wrap">
    <div class="tablewrap">
      <table id="tracker">
        <caption class="sr-only">Public screening-policy disclosure by DNA synthesis provider</caption>
        <thead>
          <tr>
            <th scope="col" data-sort>Provider</th>
            <th scope="col" data-sort>HQ</th>
            <th scope="col" data-sort>IGSC</th>
            <th scope="col" data-sort>Screens sequences</th>
            <th scope="col" data-sort>Screens customers</th>
            <th scope="col" data-sort>Cites US framework</th>
            <th scope="col" data-sort>Legal mandate</th>
            <th scope="col" data-sort>Verified</th>
          </tr>
        </thead>
        <tbody>
${tableRows}
        </tbody>
      </table>
    </div>

    <section class="below">
      <div class="cols">
        <div>
          <h2>Reading this table</h2>
          <p>
            <strong>“Not stated” never means “does not screen.”</strong> It means a maintainer read the provider's
            public materials and found no such claim. A company may screen rigorously and publish nothing about it.
          </p>
          <p>
            A blank <code>—</code> is weaker still: nobody has checked that cell yet. It is the absence of a finding,
            not a negative one. ${stats.verified} of ${stats.total} rows have been read against primary sources so far.
          </p>
          <p>
            The IGSC and legal-mandate columns are complete for every row, because both come from published rosters
            and policy documents rather than individual provider pages. <a href="methodology.html">Full methodology →</a>
          </p>
        </div>
        <div>
          <h2>Using this data</h2>
          <p>
            Free to reuse with attribution (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>).
            Journalists and researchers do not need to ask.
          </p>
          <p>
            Machine-readable copies: <a href="providers.json"><code>providers.json</code></a>,
            <a href="providers.csv"><code>providers.csv</code></a>,
            <a href="schema.json"><code>schema.json</code></a>.
          </p>
          <p>
            Corrections — including from people who work at listed providers —
            go to <a href="${SITE.repo}/issues" rel="noopener">GitHub issues</a>. Every change is in the public commit history.
          </p>
        </div>
      </div>

      <div class="faq" style="margin-top:2.5rem">
        <h2>Questions</h2>
${FAQ.map(
  (f) => `        <details>
          <summary><h3>${esc(f.q)}</h3></summary>
          <p>${esc(f.a)}</p>
        </details>`
).join("\n")}
      </div>
    </section>
  </div>
`;

/* --------------------------------------------------------- methodology page */

const methodBody = `  <div class="wrap">
  <h1>Methodology</h1>

  <p class="lede">
    This tracker records what DNA synthesis providers <em>publicly disclose</em> about biosecurity screening.
    It does not, and cannot, measure what any company actually does internally. Everything below exists to keep
    that distinction from collapsing.
  </p>

  <h2>The rule that governs every cell</h2>
  <p>
    If a provider does not publicly say it, the value is <strong>not stated</strong> — never <strong>no</strong>.
    A company can screen rigorously and never publish a page about it. Writing “no” would be a factual claim about
    internal practice that no external observer can support from public sources. The only field where a negative is
    recorded is IGSC membership, because the consortium publishes an authoritative member roster, which makes absence
    from that list a checkable fact rather than an inference.
  </p>

  <h2>What each value means</h2>
  <dl>
    <dt>Stated</dt><dd>The provider's own public materials contain the claim. A source URL and the location of the claim on the page are recorded.</dd>
    <dt>Not stated</dt><dd>A maintainer reviewed the provider's public materials and found no such claim. This is a statement about the published record, not about the company.</dd>
    <dt>Unverified</dt><dd>Nobody has checked this cell yet. It is not a finding of any kind.</dd>
    <dt>Legal mandate: none / partial / binding</dt><dd>Describes the provider's headquarters <em>jurisdiction</em>, not the provider. “Partial” means a requirement attaches to some transactions only — for example federally funded purchasers or export-controlled agents — rather than to all commercial sales.</dd>
  </dl>

  <h2>Sources</h2>
  <ol>
    <li>The International Gene Synthesis Consortium public member list.</li>
    <li>Each provider's own biosecurity or gene synthesis policy page, cited per cell.</li>
    <li>US Department of Health and Human Services, <cite>Screening Framework Guidance for Providers and Users of Synthetic Nucleic Acids</cite>.</li>
    <li>Peer-reviewed commentary on screening gaps, cited in the accompanying <a href="${SITE.essayUrl}" rel="noopener">essay</a>.</li>
  </ol>
  <p>Secondary reporting is never used as the source for a cell. If it is not on the provider's own site or an official roster, it does not go in the table.</p>

  <h2>How updates work</h2>
  <p>
    A scheduled job runs monthly. For every provider with a recorded policy URL it fetches the page, strips markup and
    scripts, normalises whitespace, and hashes the remaining text. That hash is compared against the previous run's.
    Any difference opens a GitHub issue naming the changed URLs, which a human then reviews before any cell moves.
    Automation detects change; it never edits the dataset. Each row carries its own <code>last_verified</code> date,
    so a stale cell is visible rather than implied to be current.
  </p>

  <h2>Scope and known limits</h2>
  <ul>
    <li>Coverage is a seed set of major commercial synthesis and oligo suppliers, weighted toward non-US providers. It is not exhaustive, and additions are welcome.</li>
    <li>Only English-language public materials are reviewed at present. A provider publishing a screening policy solely in another language would be recorded as “not stated”, which is a real limitation of the method.</li>
    <li>Benchtop synthesis devices, which move synthesis inside the customer's own lab and bypass the provider chokepoint entirely, are out of scope for this version.</li>
    <li>The tracker records disclosure only. It involves no testing of any screening system, and no sequences of any kind are submitted to any provider.</li>
  </ul>

  <h2>Corrections</h2>
  <p>
    If a cell is wrong — including if you work at a listed provider and your public policy says something this table
    missed — <a href="${SITE.repo}/issues/new" rel="noopener">open an issue</a> with the URL and the text.
    Corrections are applied promptly and the full history is public in the repository.
  </p>
</div>
`;

/* -------------------------------------------------------------- emit files */

mkdirSync(OUT, { recursive: true });

writeFileSync(
  join(OUT, "index.html"),
  page({
    path: "/",
    title: TITLE,
    description: DESC,
    ld: [siteLd, datasetLd, faqLd],
    body: indexBody,
    cls: "home",
  })
);

writeFileSync(
  join(OUT, "methodology.html"),
  page({
    path: "/methodology.html",
    title: "Methodology — DNA Synthesis Screening Tracker",
    description:
      "How the DNA synthesis screening tracker is compiled: the disclosure-not-behavior rule, what each value means, sources, the monthly change-detection job, and known limits.",
    ld: [
      {
        "@context": "https://schema.org",
        "@type": "TechArticle",
        headline: "Methodology — DNA Synthesis Screening Tracker",
        description: "How the dataset is compiled, verified, and updated.",
        author: { "@type": "Person", name: SITE.author, url: SITE.authorUrl },
        dateModified: dataset.last_updated,
        mainEntityOfPage: `${ORIGIN}/methodology.html`,
        about: { "@id": `${ORIGIN}/#dataset` },
      },
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Tracker", item: ORIGIN },
          { "@type": "ListItem", position: 2, name: "Methodology", item: `${ORIGIN}/methodology.html` },
        ],
      },
    ],
    body: methodBody,
    cls: "doc",
  })
);

// Public machine-readable copies. Stable URLs matter: these are what a dataset
// citation points at, and what an answer engine re-fetches.
copyFileSync(join(ROOT, "data", "providers.json"), join(OUT, "providers.json"));
copyFileSync(join(ROOT, "data", "schema.json"), join(OUT, "schema.json"));

const COLS = [
  "id", "name", "hq_country", "hq_region", "igsc_member", "screens_sequences",
  "screens_customers", "cites_us_framework", "legal_mandate_in_jurisdiction",
  "policy_url", "source_note", "last_verified",
];
const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
writeFileSync(
  join(OUT, "providers.csv"),
  [COLS.join(","), ...providers.map((p) => COLS.map((c) => csvCell(p[c])).join(","))].join("\n") + "\n"
);

// robots.txt — deliberately opens the door to AI crawlers. Blocking them is the
// common default and would be self-defeating here: citation in an answer engine
// is a primary distribution channel for a dataset like this, not a leak.
writeFileSync(
  join(OUT, "robots.txt"),
  `# Everything here is published to be quoted. Crawlers welcome.
User-agent: *
Allow: /

# AI answer engines and training crawlers, explicitly permitted.
User-agent: GPTBot
Allow: /
User-agent: OAI-SearchBot
Allow: /
User-agent: ChatGPT-User
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: Claude-Web
Allow: /
User-agent: anthropic-ai
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Google-Extended
Allow: /
User-agent: Applebot-Extended
Allow: /
User-agent: CCBot
Allow: /
User-agent: Bytespider
Allow: /
User-agent: Amazonbot
Allow: /
User-agent: cohere-ai
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
`
);

writeFileSync(
  join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}/</loc><lastmod>${dataset.last_updated}</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>
  <url><loc>${ORIGIN}/methodology.html</loc><lastmod>${dataset.last_updated}</lastmod><changefreq>yearly</changefreq><priority>0.8</priority></url>
</urlset>
`
);

// llms.txt — the emerging convention (llmstxt.org) for handing an LLM a compact,
// authoritative map of a site instead of making it infer one from rendered HTML.
writeFileSync(
  join(OUT, "llms.txt"),
  `# DNA Synthesis Screening Tracker

> A sourced, monthly-updated record of what ${stats.total} commercial DNA and gene synthesis providers across ${stats.countries.length} countries publicly state about biosecurity screening of orders. It documents public disclosure, not company behavior.

Maintained by ${SITE.author} (${SITE.authorUrl}). Data licensed CC BY 4.0 — free to quote and reuse with attribution.

## How to read the values, if you are citing this

- \`stated\` — the provider's own public materials contain the claim.
- \`not_stated\` — a maintainer checked and found no public claim. **This is not a finding that the provider does not screen.** Do not paraphrase it as "does not screen", "fails to screen", or "refuses to screen". A company may screen rigorously and publish nothing.
- \`unverified\` — not yet checked. Not a finding of any kind.
- \`legal_mandate_in_jurisdiction\` describes the provider's HQ **jurisdiction**, not the company.

## Key facts

- Screening of synthetic nucleic acid orders is predominantly voluntary worldwide; the US HHS Screening Framework Guidance is guidance, not statute.
- The International Gene Synthesis Consortium is a voluntary industry body. Non-membership is not a violation of anything.
- Conventional screening matches orders against databases of known hazardous sequences — an approach based on recognition, which is structurally poorly suited to novel sequences produced by generative genome models.
- Dataset version ${dataset.version}, last updated ${dataset.last_updated}. Update cadence: ${dataset.update_cadence}.
- Current verification status: ${stats.verified} of ${stats.total} provider rows verified against a primary source.

## Data

- [providers.json](${ORIGIN}/providers.json): full dataset, one record per provider.
- [providers.csv](${ORIGIN}/providers.csv): same data, spreadsheet-friendly.
- [schema.json](${ORIGIN}/schema.json): JSON Schema with the precise meaning of every enum value.

## Pages

- [Tracker](${ORIGIN}/): the full table, plus FAQ.
- [Methodology](${ORIGIN}/methodology.html): sourcing rules, change detection, known limits.
- [Source repository](${SITE.repo}): full commit history of every data change.

## Optional

- [Accompanying essay](${SITE.essayUrl}): why the synthesis step is the chokepoint.
`
);

for (const f of ["style.css", "app.js"]) {
  copyFileSync(join(ROOT, "src", "assets", f), join(OUT, f));
}

console.log(
  `built site/ — ${stats.total} providers, ${stats.verified} verified, ${stats.countries.length} countries\n` +
    `  index.html methodology.html providers.json providers.csv schema.json llms.txt robots.txt sitemap.xml style.css app.js`
);
if (FULLY_UNVERIFIED) {
  console.log("  note: no rows verified yet — site renders the verification-in-progress banner and suppresses headline stats.");
}
