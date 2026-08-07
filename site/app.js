/**
 * Progressive enhancement only.
 *
 * Every row of the table is already in index.html when this file loads --
 * see scripts/build.mjs for why. Nothing here fetches, renders, or is required
 * for the page to be complete. If this script fails or never runs, a reader
 * (or a crawler that does not execute JS) still gets the full dataset; they
 * just lose search, filtering, and sorting.
 *
 * The `js` class on <body> is what reveals the controls, so they are never
 * shown in a state where clicking them would do nothing.
 */
(() => {
  "use strict";

  const table = document.getElementById("tracker");
  if (!table) return;

  document.body.classList.add("js");

  const tbody = table.tBodies[0];
  const rows = Array.from(tbody.rows);
  const q = document.getElementById("q");
  const region = document.getElementById("region");
  const reset = document.getElementById("reset");
  const shown = document.getElementById("shown");

  // Precompute the searchable text once. Re-reading textContent on every
  // keystroke is the usual way these tables get sluggish.
  const haystack = new WeakMap();
  for (const r of rows) haystack.set(r, r.textContent.toLowerCase().replace(/\s+/g, " "));

  const onlyVerified = document.getElementById("onlyVerified");
  let verifiedOnly = false;

  const apply = () => {
    const term = (q?.value || "").trim().toLowerCase();
    const reg = region?.value || "";
    let visible = 0;

    for (const r of rows) {
      const match =
        (!term || haystack.get(r).includes(term)) &&
        (!reg || r.dataset.region === reg) &&
        (!verifiedOnly || r.dataset.verified === "1");
      r.hidden = !match;
      if (match) visible++;
    }

    if (shown) {
      shown.textContent =
        visible === rows.length ? `${rows.length} providers` : `${visible} of ${rows.length} providers`;
    }
  };

  /* -------------------------------------------------------------- sorting */

  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

  // Sort by the semantic value where one exists (data-v on status cells), so
  // "Stated" and "Not stated" group by meaning rather than by rendered label.
  const keyOf = (row, i) => {
    const cellEl = row.cells[i];
    if (!cellEl) return "";
    return (cellEl.dataset.v || cellEl.textContent).trim().toLowerCase();
  };

  const headers = Array.from(table.tHead.rows[0].cells);
  headers.forEach((th, i) => {
    if (!th.dataset.sort) return;
    th.tabIndex = 0;
    th.setAttribute("role", "button");

    const sort = () => {
      const asc = th.getAttribute("aria-sort") !== "ascending";
      for (const h of headers) h.removeAttribute("aria-sort");
      th.setAttribute("aria-sort", asc ? "ascending" : "descending");

      rows
        .slice()
        .sort((a, b) => (asc ? 1 : -1) * collator.compare(keyOf(a, i), keyOf(b, i)))
        .forEach((r) => tbody.appendChild(r));
    };

    th.addEventListener("click", sort);
    th.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        sort();
      }
    });
  });

  /* --------------------------------------------------------------- wiring */

  q?.addEventListener("input", apply);
  region?.addEventListener("change", apply);

  // Lets a reader collapse the table to only what is actually substantiated,
  // which is the view a journalist checking a claim wants.
  onlyVerified?.addEventListener("click", () => {
    verifiedOnly = !verifiedOnly;
    onlyVerified.setAttribute("aria-pressed", String(verifiedOnly));
    apply();
  });

  reset?.addEventListener("click", () => {
    if (q) q.value = "";
    if (region) region.value = "";
    verifiedOnly = false;
    onlyVerified?.setAttribute("aria-pressed", "false");
    apply();
    q?.focus();
  });

  // Deep links like /#genscript should survive a filtered view.
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ block: "center" });
  }

  apply();
})();
