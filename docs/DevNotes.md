# Dev Notes

## 2026-12-30 · Redesign (Phase 3)
Built from CP's handoff package (BUILD_SPEC.md v1.0, design-tokens.css, demo-data.json). Still plain HTML/CSS/JS, no framework or build step.

- `assets/design-tokens.css` is imported by `assets/styles.css`, so every subpage picks up the new palette. Old class names are kept for the article pages.
- `assets/js/aging-core.js`: pure functions (date check, calendar-day age via UTC day numbers, buckets 0–7/8–14/15–30/31+, filter, aggregate, sort, paginate). `assets/js/aging-dashboard.js` does the rendering with textContent only, never innerHTML.
- `assets/data/aging-demo.json`: CP's synthetic records, as of 2026-12-01.
- **Kept on purpose, differs from the spec:** the spec says to add measured outcomes only after their source and period are confirmed. Chas supplied and approved these figures in this session and they're already live, so the Results section stays as is, labelled "Measured outcomes" and kept apart from Experience. Flagged for CP and Chas.
- Workflow diagram is HTML (an ordered list), not an image, so it stays readable at 200% zoom and on phones. Content comes from the Jira Delivery Workflow and Enterprise QA Lifecycle PDFs.
- Velocity and release-date charts are left out, as the spec says (no source data).

Checks:
- `node --test tests/aging-core.test.js`: 9/9 passed under UTC, America/New_York, Pacific/Kiritimati, America/Adak, Australia/Lord_Howe and Asia/Kathmandu.
- `tests/browser-check.js` (served under /Quality-Engineering-Portfolio/ like Pages): 47/47 passed. Covers axe WCAG 2.1 AA on 8 pages; 375/768/1024/1440px and 200% zoom with no sideways scroll; every interaction in the spec; 20 internal links; no 4xx errors or script errors.
- Bug found and fixed: hidden elements with their own display style still showed (the empty-state box). A global `[hidden]` rule fixes it.

## 2026-12-30 · Results update
Static site on GitHub Pages (main branch). Phase 2 adds the `#results` section in `index.html` with styles appended to `assets/styles.css` (.results, .result, .delta, .how, .facts). Figures come from Chas's own estimates given in session; the throughput totals use the low end of his ranges (1,000+ rather than 1,500+), and the rounding-defect dollar figure is labelled an estimate with its assumptions (about 700 restaurants, about 200 checks per day). Employers stay generalized. Checked locally at 1280px and 390px: no horizontal scroll, no script errors, balanced HTML.
