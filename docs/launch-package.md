# Launch package: DNA synthesis screening tracker + first post

Working document. Sections 0–1 describe what has been built; sections 2–7 are the plan.

---

## 0. Where it lives

mohithkodavati.com is already the portfolio, so don't touch it. Add:

- `mohithkodavati.com/writing` — the blog index
- `mohithkodavati.com/writing/dna-synthesis-screening` — this post
- `dnascreening.mohithkodavati.com` — the tracker (separate deploy, own repo)

Then add one line to the portfolio nav: "Writing." That's it. The portfolio now shows you build things AND think about them, which is a better hiring signal than either alone.

### ⚠️ One correction to the above, on SEO grounds

**A subdomain is treated by search engines as a separate site.** `dnascreening.mohithkodavati.com` starts from zero authority and shares none of the trust `mohithkodavati.com` has accumulated. Every link the tracker earns builds a property that does not lift the main domain, and vice versa. For a project whose entire strategy is *earning citations*, that is throwing away the compounding.

The subdomain was chosen for deploy independence — separate repo, separate build, separate release cycle. You can keep all of that and still get the SEO consolidation, because the two concerns are unrelated. Deploy the tracker exactly as planned, then put a rewrite in the portfolio's `vercel.json`:

```json
{
  "rewrites": [
    { "source": "/dna-screening", "destination": "https://dnascreening.mohithkodavati.com/" },
    { "source": "/dna-screening/:path*", "destination": "https://dnascreening.mohithkodavati.com/:path*" }
  ]
}
```

The tracker is now served at `mohithkodavati.com/dna-screening` from the main domain — same deploy pipeline, one origin for search purposes. Set the canonical URL in `scripts/build.mjs` (`SITE.origin`) to the path form, and 301 the bare subdomain to it so there is exactly one indexable address.

**Decide this before launch, not after.** Changing a canonical URL once links exist means losing most of what those links were worth.

---

## 1. The build — status: done

Repo: `github.com/Mohith174/dna-synthesis-screening-tracker`

### Data schema — `data/providers.json`

```json
{
  "id": "twist-bioscience",
  "name": "Twist Bioscience",
  "hq_country": "United States",
  "hq_region": "North America",
  "igsc_member": "yes | no | unverified",
  "screens_sequences": "stated | not_stated | unverified",
  "screens_customers": "stated | not_stated | unverified",
  "cites_hhs_framework": "stated | not_stated | unverified",
  "legal_mandate_in_jurisdiction": "none | partial | binding | unverified",
  "policy_url": "https://...",
  "source_note": "Biosecurity page, para 3",
  "last_verified": "2026-08-09"
}
```

`unverified` is a third state, distinct from `not_stated`, and the distinction matters: `not_stated` is a finding (someone looked and found nothing), `unverified` is an absence of one (nobody has looked). Collapsing them would let unchecked cells masquerade as findings.

### The one rule that makes this credible

If a provider does not publicly say it, the value is `not_stated` — never `no`. You are documenting **disclosure**, not behavior. A company can screen rigorously and never publish a page about it. If you write "no" you are making a factual claim you cannot support and someone will correctly destroy you for it.

That rule is stated visibly on the site, in the methodology, in `llms.txt`, and in the README. It is also **mechanically enforced**: `scripts/validate.mjs` fails CI if a screening field is ever `no`, and fails CI if any cell moves off `unverified` without a `policy_url`, a `source_note`, and a `last_verified` date. A rule enforced only by memory breaks on a tired Sunday.

### Providers covered (24, seed set)

**US/Canada:** Twist Bioscience, IDT, Thermo Fisher (GeneArt), Azenta/GENEWIZ, Aldevron, Ansa Biotechnologies, Telesis Bio, ATUM, Bio-Synthesis, Gene Universal, VectorBuilder, Biomatik, Bio Basic

**Europe:** Eurofins Genomics, BioCat, Kaneka Eurogentec, ProteoGenix

**Asia-Pacific:** GenScript, Synbio Technologies, Sangon Biotech, Tsingke, Molecular Cloud, Bioneer, Macrogen

Weighted toward non-US providers on purpose. The US ones mostly have polished biosecurity pages; the interesting gaps are elsewhere, and that's where the story is. Expand the list as you find providers — particularly Indian and Southeast Asian ones, which are missing here and underrepresented in every existing list.

### Sources

1. International Gene Synthesis Consortium member list
2. Each provider's own biosecurity / gene synthesis policy page
3. HHS *Screening Framework Guidance for Providers and Users of Synthetic Nucleic Acids* (2023 revision)
4. Inglesby & Hanke commentary, *Science*, 6 Aug 2026 — **verify citation before publishing**
5. King et al., "Generative design of bacteriophages with genome language models," *Science*, DOI 10.1126/science.aec2657 — **verify DOI and author list before publishing**

### Stack

Static site. Zero dependencies, Node built-ins only. `providers.json` is the entire data layer — no database. Deploy: Cloudflare Pages or Vercel, free tier. `site/` is committed, so it deploys with no build step.

Features shipped: search, region filter, sortable columns, CSV + JSON download, methodology page, per-row last-verified dates, FAQ.

### The part that makes it an asset instead of a one-off

`scripts/check-policies.mjs`, on a monthly GitHub Actions cron:

1. Fetch each `policy_url`
2. Reduce the page to comparable text, hash it
3. Compare against the stored hash
4. Open a GitHub issue listing any URLs whose content changed

That diff feed is your recurring content. "Three providers quietly changed their screening language this quarter" is a post you can write four times a year that literally nobody else can write, because nobody else is watching. It's also the reason a journalist bookmarks the site instead of screenshotting it once.

The non-obvious engineering: hashing raw HTML would flag all 24 providers every single month, because corporate pages embed build ids, session tokens, copyright years, and cache-busting strings that change per request. The extractor drops non-content elements and blanks out volatile token *shapes* before hashing. Without that, the alert is noise by run two and you stop reading it.

**Automation detects change; it never edits the dataset.** Deciding whether a reworded paragraph is a policy change stays with a person.

### What's left

Data collection. Every cell reads `unverified` and the site says so in a banner. Budget ~5 hours to work through 24 providers' public pages. **Do not launch before this is done** — the `[YOUR DATA]` paragraph is the only reason anyone links to any of it.

---

## 2. SEO and AEO

Two different games. Worth being explicit about which is which, because they reward different things and the second one is where this project actually wins.

**SEO** optimizes for a ranked blue link. The reader clicks through to you.
**AEO** (answer engine optimization) optimizes for being *extracted and cited inside someone else's answer* — ChatGPT, Claude, Perplexity, Google AI Overviews. The reader may never click. You are competing to be the source a model reaches for.

For a niche policy dataset, AEO is the higher-leverage game by a wide margin. Nobody is going to out-rank Nature on "synthetic biology." But when someone asks an assistant *"are DNA synthesis companies required to screen orders?"*, there is currently no canonical structured source — and that is a gap a small, well-formed, well-sourced dataset can actually own.

### 2a. What's already built in

| Lever | Where | Why |
|---|---|---|
| **Server-rendered table** | `scripts/build.mjs` | The single most important one. See below. |
| `Dataset` JSON-LD | every page | Feeds Google Dataset Search; tells models this is a citable dataset with a license, a version, and a modification date |
| `FAQPage` JSON-LD | `index.html` | Six question-shaped Q&As matching real query phrasings |
| `TechArticle` + `BreadcrumbList` | `methodology.html` | Provenance signals; models weight methodology disclosure heavily |
| `llms.txt` | site root | Compact authoritative site map for LLMs — including explicit instructions on how *not* to paraphrase `not_stated` |
| Stable data URLs | `/providers.json`, `/providers.csv`, `/schema.json` | What a dataset citation points at and what an engine re-fetches |
| AI crawlers explicitly allowed | `robots.txt` | Blocking them is the common default and would be self-defeating here |
| Canonical, OG, Twitter cards, sitemap | every page | Table stakes |
| Per-row `last_verified` | the table | Freshness and provenance are the two strongest trust signals for both games |

### 2b. The pre-rendering decision, in one paragraph

The obvious build for a JSON-backed table is `fetch('providers.json')` and render client-side. **That would have silently killed the project.** Googlebot renders JavaScript inconsistently and on a delay; `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and `CCBot` largely do not execute it at all. Every one of them would have fetched your page and seen an empty `<table>`. A dataset published to be quoted has to be *in the markup*. So the build writes all 24 rows into static HTML, and JS only adds search/sort/filter on top. Verify this at any time with `curl -s <url> | grep -c '<tr id='` — if that number isn't 24, something regressed.

### 2c. Writing for extraction

The unit an answer engine lifts is **a self-contained sentence**, not a paragraph and not a page. Rules that follow from that:

- **Answer in the first sentence.** Never build to a conclusion. "In most jurisdictions, no." then the elaboration.
- **Make each claim survive removal from context.** "It is voluntary in most countries" is useless quoted alone. "Screening of synthetic nucleic acid orders is predominantly governed by voluntary industry commitment rather than binding law" is quotable as-is.
- **Name entities in full, every time.** "International Gene Synthesis Consortium (IGSC)" not "the consortium." Retrieval is matching on entities; pronouns and shorthand are invisible to it.
- **Bind numbers to their scope.** "Of the 24 providers tracked, N publicly state…" — a bare "N of them" gets miscited the moment it's extracted.
- **Use question-shaped headings.** The `<h1>` is literally *"Which DNA synthesis providers publicly state that they screen orders?"* because that is the query.
- **Date everything visibly.** Models and rankers both discount undated claims.

### 2d. Query targets

Primary — the tracker page should own these:

- `which DNA synthesis providers screen orders`
- `is DNA synthesis screening legally required`
- `DNA synthesis provider biosecurity policies`
- `gene synthesis screening list`
- `IGSC member companies list`

Secondary — the essay:

- `AI designed virus DNA synthesis screening`
- `Evo genome language model biosecurity`
- `synthetic nucleic acid screening framework HHS`
- `why DNA synthesis is the chokepoint`

Do not write for these. Write the honest thing and make sure the honest thing uses these words, because they are the words the subject is actually made of.

### 2e. Essay ↔ tracker linking

They rank together or not at all.

- Essay links the tracker **three times minimum**: once in the data paragraph, once mid-essay, once at the close. Vary the anchor text — "tracker of where every major synthesis provider stands", "the full table", "which providers publicly state they screen".
- Tracker links the essay from the methodology page and the footer.
- Never link with "click here" or a bare URL. Anchor text is a ranking signal you get for free.
- The essay page needs its own `Article` JSON-LD with `author`, `datePublished`, and `about` pointing at `https://dnascreening.mohithkodavati.com/#dataset` — that `@id` is already defined in the tracker's `Dataset` block, so the two pages become one connected entity graph rather than two unrelated documents.

### 2f. Getting into the retrieval corpus

Ranking is not the same as being *retrievable*. These put the dataset where models and researchers already look:

1. **Zenodo** — deposit `providers.json` + `providers.csv`. You get a **DOI**, which makes the dataset formally citable in academic writing and dramatically raises how a model weights it. Highest-value item on this list. Redeposit each quarter; Zenodo versions DOIs properly.
2. **Google Dataset Search** — no submission needed. The `Dataset` JSON-LD is the submission. Confirm indexing ~2 weeks post-launch.
3. **Hugging Face Datasets** — heavily crawled, and increasingly where models look for structured data.
4. **Data Is Plural** (Jeremy Singer-Vine's newsletter) — the single best distribution channel that exists for a dataset like this. Submissions are read. Editorially selective, so lead with the methodology, not the pitch.
5. **Wikidata** — an item for the dataset, linked to the provider companies that already have items. Cheap, and it wires you into the knowledge graph.
6. **Wikipedia** — the *Gene synthesis*, *Synthetic biology*, and *Biosecurity* articles are thin on the screening-governance question. Adding the tracker as a citation is legitimate if you follow COI rules: disclose on the talk page that you maintain it, propose rather than insert, let someone else make the edit. Do not skip that step; being seen astroturfing Wikipedia would cost more than the link is worth.
7. **GitHub topics** — `biosecurity`, `synthetic-biology`, `open-data`, `policy`, `dna-synthesis`. GitHub search and every code-trained model index these.
8. **awesome-* lists** — `awesome-biosecurity`, `awesome-public-datasets`, `awesome-bioinformatics`. One PR each.

### 2g. Post-launch verification

Within a week:

```bash
curl -s https://<url>/ | grep -c '<tr id='          # expect 24
curl -s https://<url>/robots.txt                     # AI agents allowed
curl -s https://<url>/llms.txt | head -20
```

- Google Rich Results Test → `Dataset` and `FAQPage` both detected
- Schema.org validator → no errors
- Search Console: submit `sitemap.xml`, request indexing on both pages
- **Ask the answer engines directly.** Query ChatGPT, Claude, and Perplexity with *"are DNA synthesis providers legally required to screen orders?"* Note whether you're cited. Re-check monthly — this is your actual AEO metric, and almost nobody measures it.

### 2h. What not to bother with

No keyword-density tooling. No backlink-buying, ever — one *Science* journalist citing you outweighs a thousand directory links, and paid links are the fastest way to get the domain penalized. No AI-generated companion posts to "build topical authority"; thin content around a good dataset makes the good dataset look worse. No obsessing over Core Web Vitals — the site is static HTML with one stylesheet and 3KB of JS, and it will pass everything without you thinking about it.

---

## 3. The post

Target 1000–1200 words. Markers in brackets are yours to fill after you read the sources and build the table.

### Draft

**[HEADLINE — pick from section 4]**

Last week a genome language model wrote a virus that worked.

Researchers at Stanford and the Arc Institute used Evo — a model trained on DNA the way GPT was trained on text — to generate bacteriophage genomes from scratch. They synthesized about 300 of the designs, dropped them into E. coli, and 16 of them booted up: functional, replicating viruses with no ancestor in nature. Several outcompeted the wild ΦX174 they were modeled on. The work appeared in *Science* on August 6th, after a year as a preprint. `[verify: institutions, count synthesized, count viable, journal date]`

The coverage has been about the viruses. I want to talk about the order form.

**These are not the viruses you're worried about.**

Bacteriophages infect bacteria. They cannot infect you. Every one of these organisms was designed to attack E. coli, tested in a dish, and none has been near a patient. The models involved were trained with human-infecting viral sequences excluded, and the genome length any of these systems can currently write tops out around the size of a small phage — orders of magnitude below a bacterium, further below anything that infects humans. `[verify: the training exclusion claim specifically — this is the load-bearing one]`

So the pandemic framing is wrong, and if that's all you took from the headlines you can stop worrying about that specific thing.

Here's what I think you should worry about instead.

**A designed genome is just a file until someone prints it.**

The lab did not grow these viruses from an ancestor. They ordered DNA. A designed genome is a text file; turning it into a physical organism requires a commercial synthesis provider to accept the order, manufacture the strand, and ship it.

That step is the chokepoint. It is the one place in the entire pipeline where a human institution stands between a sequence and a living thing. Everything upstream — the model, the training, the generation — is software, and software diffuses. The synthesis step is physical, industrial, and concentrated among a few dozen companies worldwide. If you wanted to design a control point for synthetic biology, you would design that one.

We have that chokepoint. What we don't have is a working lock on it.

**Two problems, and the second is worse.**

The first is technical. Screening at synthesis providers works by comparison: an incoming order is matched against databases of known hazardous sequences. That is a sensible design against a threat model where dangerous sequences are things that already exist and are already catalogued. It is exactly the wrong design against a generative model, whose entire function is producing sequences that have never existed. Novelty is not an edge case here — it's the product. A screen built on recognition cannot see a thing built to be unrecognized. Biosecurity researchers at Johns Hopkins published this warning alongside the paper itself, which is not a subtle way of raising an alarm.

The second problem is that the screening is voluntary.

`[YOUR DATA GOES HERE — the paragraph the whole post exists for. Something like: I went through the public policies of [N] DNA synthesis providers worldwide. [X] are members of the International Gene Synthesis Consortium. [Y] publicly state that they screen sequences. [Z] say nothing at all. And the number operating under a binding legal requirement to screen anything, in any jurisdiction, is [N]. Link the tracker here.]`

The International Gene Synthesis Consortium is an industry body. Its members commit to screening because they chose to. That commitment is real and the members who make it appear to take it seriously — but it is a promise, not a law, and it binds only the companies who joined. A provider that never joins is not in violation of anything. A member that quietly relaxes its policy triggers no filing, no notice, no penalty.

**The asymmetry is the story.**

Design capability is improving on the curve you'd expect from machine learning: fast, funded, published, open-weighted. `[verify on HuggingFace that the fine-tuned models were released publicly before asserting]` Screening capability is improving on the curve you'd expect from voluntary industry self-governance, which is to say roughly not at all. Those two lines were never parallel and the gap between them is the actual risk surface.

Which points at what the fix isn't. The instinct after a story like this is to reach for the model — restrict who can train genome models, or what they can generate. I think that's the wrong lever, and not only for the usual reasons about open science. The models are already released. The weights are downloadable. The capability doesn't un-exist because a policy says it should, and the marginal person you stop is a graduate student, not a determined actor.

The synthesis providers are a different kind of target. There are a few dozen of them. They are corporations with addresses, customers, and export exposure. They already screen — voluntarily, imperfectly, but the machinery exists and the norm exists. Making it mandatory is a regulatory problem, not a scientific one, and unlike restricting models it is actually enforceable.

**What would need to happen.**

Two things, roughly. Screening becomes a legal requirement for anyone selling synthetic nucleic acids, rather than a courtesy extended by the well-behaved. And the screening method shifts from database matching to something that evaluates what a sequence would *do* — function rather than resemblance — because the sequences that matter from here forward will not resemble anything.

Neither is exotic. Both have been proposed for years. The reason this week matters is that the argument for them stopped being hypothetical: sixteen working organisms nothing had ever seen, and a checkpoint that would not have recognized any of them.

I built a tracker of where every major synthesis provider stands. `[Link.]` It updates monthly.

### Notes on the draft

- Verify every factual claim against the primary sources before publishing. This is written from press coverage and secondary reporting; you should be publishing from the paper and the commentary. Where it says `[verify]`, that's not optional.
- The `[YOUR DATA]` paragraph is the reason anyone links to this. If it's thin, the post is just another take.
- Do not soften the conclusion into "we need a balanced conversation." Take the position. You can be wrong in public; you cannot be interesting while hedging.
- Add `Article` JSON-LD to the post page (§2e). The essay is the half of this that most needs the structured data, because it has no table to speak for it.

---

## 4. Hooks

### Headlines (pick one, don't A/B agonize)

1. **The virus wasn't the breakthrough. The order form was.** — best. Reframes immediately.
2. **AI can now write a genome. Nothing is legally required to read it.**
3. **Sixteen viruses nothing had ever seen, and a checkpoint built entirely on recognition**
4. **The DNA screening layer is one industry promise deep**

Note the SEO tension: #1 is the best headline and contains none of the target keywords. Resolve it the normal way — headline stays clever, `<title>` and `<h1>` carry the keywords, meta description carries both. Do not sacrifice the headline for the keyword; a headline nobody clicks ranks for nothing.

### Hacker News title

`Show HN: A tracker of which DNA synthesis providers screen orders`

Not the essay title. Not clever. HN punishes cleverness and rewards "here is a thing I made that does X." Post the tracker, link the essay from the tracker.

### X thread opener

> Stanford used AI to design 16 working viruses. That's not the scary part.
>
> The scary part: turning a designed genome into a real organism requires ordering DNA from a company. Screening that order is voluntary. Worldwide.
>
> I checked all [N] major providers 👇

Then 4–5 posts walking the data, last post links the tracker.

### LinkedIn opener

> Everyone shared the AI-designed-viruses story this week. Almost nobody covered the part that actually matters.
>
> A designed genome is a text file. It becomes an organism only when a synthesis company prints it. That's the chokepoint — and I couldn't find a single jurisdiction where screening at that chokepoint is legally required.
>
> So I built a tracker.

### Reddit

Title: `I compiled every major DNA synthesis provider's public screening policy into one table`

Body: three sentences, methodology-forward, no "check out my blog." Link the tracker only. Let them find the essay.

### Journalist email — highest-leverage thing in this document

> Subject: Data on synthesis provider screening policies, if useful
>
> Hi [name],
>
> I read your piece on the Evo phage paper. The Inglesby commentary raised the screening gap but I couldn't find anyone who'd actually catalogued where providers stand, so I put it together: [link].
>
> [N] providers, public policy sources for every cell, methodology noted. [One genuinely interesting finding — e.g. "X of them say nothing publicly at all."] It updates monthly and I'll flag changes.
>
> Free to use, no attribution needed. Happy to answer questions on how I compiled it.
>
> — Mohith

Send to three or four reporters who actually covered this. One citation beats every upvote you'll get.

---

## 5. Where to cross-post

Ordered by expected value, not by effort. The top tier is worth more than everything below it combined.

### Tier 1 — do these, they are the whole launch

| Where | What to post | Timing | Notes |
|---|---|---|---|
| **Journalist emails** | Tracker link, 4 sentences | Mon afternoon | 3–4 reporters who covered the Evo paper. *STAT News*, *Science* news desk, *MIT Tech Review*, *Endpoints*, *Nature* news. One citation outranks every other line in this table. |
| **Hacker News** | `Show HN:` the tracker | Tue–Thu, 8–10am ET | Never Monday (queue is full) or weekends (traffic is thin). Post it yourself, then answer every comment for the first three hours. Do not ask anyone to upvote — it is detectable and it gets you banned. |
| **Data Is Plural** | Dataset submission | Any time | Jeremy Singer-Vine's newsletter, read by exactly the data journalists you want. Lead with method and source, not with yourself. |
| **Zenodo** | Deposit the data, get a DOI | Before launch | Makes the dataset academically citable. Ten minutes of work, permanent payoff. |
| **LessWrong / EA Forum** | The essay, full text | Launch day | Biosecurity is a core topic for both, and the audience is unusually literate on exactly this. Cross-post the full essay with a canonical link back. Expect substantive, occasionally brutal, comments — that's the value. |

### Tier 2 — real reach, low cost

| Where | What | Notes |
|---|---|---|
| **r/biotech** | Tracker, methodology-forward | Read the self-promo rules first; some weeks are stricter. |
| **r/synthbio** | Tracker | Small but precisely the right people. |
| **r/bioinformatics** | Tracker | Receptive to open datasets. |
| **r/labrats** | Tracker | These are the people who actually place synthesis orders. |
| **Bluesky** | The thread | Academic and science communities have largely relocated here. Better engagement per follower than X for this topic. Tag `#biosecurity` `#synbio`. |
| **X/Twitter** | The thread | Post the thread with the tracker link in the *last* post, not the first — link-in-first-post suppresses reach. |
| **LinkedIn** | The opener + tracker | Genuinely the best channel for the recruiter-adjacent audience. Native text, link in the first comment. |
| **Mastodon** | Thread | `fediscience.org`, `genomic.social`, `mstdn.science`. Small, high signal, and heavily indexed. |
| **Hugging Face Datasets** | The dataset | Costs one upload, gets you into a corpus that models and researchers search. |
| **GitHub topics + awesome lists** | Repo | `awesome-biosecurity`, `awesome-public-datasets`. One PR each. |

### Tier 3 — worth a shot

- **Lobste.rs** — better technical discussion than HN, but invite-only. Skip unless you already have an account.
- **Newsletter pitches** — *Import AI* (Jack Clark), *Exponential View*, *The Algorithm*, *Global Biodefense*. One-paragraph email, tracker link, no attachment.
- **Biosecurity institutions** — Johns Hopkins Center for Health Security, NTI | bio, Blueprint Biosecurity, Global BioLabs. Not a pitch: "I built this, it may be useful, corrections welcome." These are the people most likely to actually *use* it, and their newsletters reach policy staff.
- **Dev.to / Hashnode** — *not* the essay. A separate technical post: "Why I pre-rendered a 24-row table" or "Detecting policy-page changes without drowning in false positives." Different audience, different value, and it links back.
- **Wikipedia / Wikidata** — §2f. Follow the COI rules or don't do it.

### Do not

- **Don't post the essay to HN.** The tracker goes to HN. The essay is downstream. HN rejects opinion pieces from unknown authors and accepts tools.
- **Don't post everywhere the same hour.** Stagger over 48 hours. Simultaneous identical posts across ten sites reads as spam to humans and to spam filters.
- **Don't cross-post to Medium without `rel=canonical`.** You will outrank yourself with a copy you don't own.
- **Don't repost to the same subreddit after a flop.** Improve the artifact and post in a month.
- **Don't DM strangers the link.** Journalist email is different — it's a professional offer of material. Cold DMs are not.

### Canonical hygiene

Every republished copy — LessWrong, EA Forum, dev.to, Medium — needs `rel="canonical"` pointing at your original, or at minimum a visible "originally published at [link]" in the first paragraph. Otherwise you split your own ranking signal across copies you don't control. Every platform in Tier 1 and 2 supports this; use it.

---

## 6. Launch sequence

1. **Fri–Sat:** collect provider data into `providers.json`. `npm run validate` must pass.
2. **Sat:** deploy the tracker. Set up the rewrite (§0). Deposit to Zenodo.
3. **Sun:** write the post from primary sources, publish at mohithkodavati.com/writing. Add `Article` JSON-LD.
4. **Sun evening:** submit sitemap to Search Console. Run the §2g checks.
5. **Tue ~8am ET:** Show HN with the tracker. Stay available to reply for three hours.
6. **Tue midday:** Bluesky, X, LinkedIn.
7. **Tue afternoon:** journalist emails. Data Is Plural submission.
8. **Wed:** subreddits, Mastodon, LessWrong / EA Forum.
9. **Thu:** Hugging Face, awesome-list PRs, GitHub topics.
10. **Then stop.** Don't refresh analytics. Start reading for post two.
11. **+2 weeks:** run the §2g answer-engine check. Log which engines cite you. That's your baseline.

---

## 7. What not to do

- **Don't test whether generated sequences evade screening.** Don't order anything, don't run sequences against screening tools, don't demonstrate a bypass. This is the direction the story invites and it is the one that ends your credibility with exactly the audience you're courting — and worse than that, it's genuinely the wrong thing to do. Your contribution is documenting public policy disclosure. Stay entirely on that side.
- **Don't mark a provider "does not screen."** Covered above. `not_stated` or nothing. CI will stop you, but don't rely on that.
- **Don't name and shame individual companies in the essay.** Let the table speak. Neutral tone is what makes it citable.
- **Don't wait for the tracker to be perfect.** 20 providers with sourced cells beats 40 with guesses.
- **Don't launch with the `unverified` banner still up.** It is the honest state to publish in, and it is the wrong state to *promote*. Fill the cells first.

---

## 8. Realistic expectations

A few hundred views, maybe a thousand if HN cooperates, a handful of subscribers. That is a normal, non-failing first launch. The reason to do it this way is that the tracker keeps existing — it accrues search traffic, it gives you a monthly post you're uniquely positioned to write, and it's a portfolio piece that shows judgment rather than just React.

The AEO payoff is slower and larger. Answer engines take weeks to months to pick up a new source, and when they do it doesn't show up in your analytics at all — you find it by asking them. A dataset that becomes the thing models reach for on a question nobody else has structured is worth considerably more over two years than any launch-day spike.

Post one is not supposed to work. It's supposed to exist so posts two through six have somewhere to land.
