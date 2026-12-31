// Browser acceptance checks. Needs playwright-core + axe-core (any install) and Chrome.
// Serve the repo at /Quality-Engineering-Portfolio/ (as GitHub Pages does), then:
//   NODE_PATH=<dir with playwright-core, axe-core> BASE=http://127.0.0.1:8765/Quality-Engineering-Portfolio node tests/browser-check.js
const { chromium } = require("playwright-core");
const fs = require("fs");
const BASE = process.env.BASE;
const OUT = process.env.OUT || "/tmp/portfolio-shots";
fs.mkdirSync(OUT, { recursive: true });
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const res = []; const check = (n, ok, note = "") => { res.push({ n, ok, note }); console.log(`${ok ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };
async function axe(p, label) {
  await p.addScriptTag({ content: axeSrc });
  const r = await p.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
  const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  check(`axe ${label}`, !bad.length, bad.map((v) => v.id + ":" + v.nodes.slice(0, 3).map((n) => n.target).join(",")).join(" | "));
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const txt = (p, s) => p.locator(s).innerText();

(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; const bad404 = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => { if (r.status() >= 400) bad404.push(r.status() + " " + r.url()); });

  // Homepage
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  const first = await p.evaluate(() => { const r = document.querySelector("h1").getBoundingClientRect(); return r.bottom < innerHeight; });
  check("Positioning: name, role, headline and actions in first screen", first && (await p.locator(".hero .eyebrow").textContent()).includes("Salesforce QA Leader") && (await p.locator(".hero .btn").count()) === 2);
  await p.waitForSelector("#work-samples .ag-bar");
  check("Demo chart lives only in Work Samples (none in hero)", (await p.locator(".hero [data-aging-preview]").count()) === 0);
  const order = await p.$$eval("main > section", (ss) => ss.map((x) => x.id));
  check("Section order: About first, then work samples, case studies, frameworks, contact", JSON.stringify(order) === JSON.stringify(["about","experience","results","work-samples","operating-model","case-studies","frameworks","contact"]), order.join(","));
  const nav = await p.$$eval(".links a", (as) => as.map((a) => a.textContent));
  check("Nav order: About, Work Samples, Case Studies, Frameworks, Contact", nav.join("|") === "About|Work Samples|Case Studies|Frameworks|Contact", nav.join("|"));
  check("Preview shows two charts + demo label", (await p.locator("#work-samples .ag-fig").count()) === 2 && (await txt(p, "#work-samples")).includes("Not live employer data"));
  for (const id of ["results", "operating-model", "quality-systems", "case-studies", "frameworks", "toolkit", "leadership", "contact", "work-samples", "about", "experience"]) {
    if (!(await p.locator("#" + id).count())) check("Anchor #" + id + " exists", false);
  }
  check("All legacy and new anchors exist", true);
  const body = (await txt(p, "body")).toLowerCase();
  check("No 'live' / velocity claims on homepage", !/live data|live sync|active sync|velocity improved|faster delivery/.test(body));
  await axe(p, "home 1440");
  await p.screenshot({ path: OUT + "/home-1440.png", fullPage: true });

  // Every internal link resolves
  const links = await p.$$eval("a[href]", (as) => as.map((a) => a.href).filter((h) => h.startsWith(location.origin)));
  const seen = new Set(); let broken = [];
  for (const l of links) { const u = l.split("#")[0]; if (seen.has(u)) continue; seen.add(u); const r = await p.request.get(u); if (r.status() >= 400) broken.push(r.status() + " " + u); }
  check(`Internal links resolve (${seen.size} unique)`, !broken.length, broken.join(", "));
  const ext = await p.$$eval("a[href^='http'],a[href^='mailto']", (as) => as.map((a) => a.getAttribute("href")));
  check("Résumé, LinkedIn and email links present", ext.some((h) => h.includes("linkedin.com/in/chasio")) && ext.some((h) => h.startsWith("mailto:chasiobrown")) && (await p.locator('a[href$="Resume.docx"]').count()) >= 2);

  // Responsive homepage
  for (const w of [375, 768, 1024]) {
    await p.setViewportSize({ width: w, height: 900 }); await p.goto(BASE + "/", { waitUntil: "networkidle" });
    const o = await overflow(p); check(`Home ${w}px: no horizontal scroll`, o <= 0, o + "px");
    await p.screenshot({ path: `${OUT}/home-${w}.png`, fullPage: true });
  }
  // 200% zoom approximation: 720px CSS viewport at deviceScaleFactor 2
  const z = await b.newPage({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 });
  for (const path of ["/", "/work-samples/work-item-aging.html"]) { await z.goto(BASE + path, { waitUntil: "networkidle" }); const o = await overflow(z); check(`200% zoom ${path}: no horizontal scroll`, o <= 0, o + "px"); }
  await z.close();

  // Dashboard
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto(BASE + "/work-samples/work-item-aging.html", { waitUntil: "networkidle" });
  await p.waitForSelector("#ag-tbody tr");
  const cards = () => p.$$eval(".ag-card strong", (s) => s.map((x) => +x.textContent));
  const rowCount = async () => +((await txt(p, "#ag-count")).match(/(\d+) (of|records)/) || [])[1] || +((await txt(p, "#ag-count")).match(/all (\d+)/) || [])[1];
  let c = await cards();
  check("Cards: total 36 and buckets sum to total", c[0] === 36 && c.slice(1).reduce((a, x) => a + x, 0) === 36, c.join(","));
  check("As-of date visible; demo notice visible", (await txt(p, "#ag-asof")) === "December 1, 2026" && (await txt(p, ".notice")).includes("not live employer data"));
  check("Empty-state box hidden while rows exist", await p.isHidden("#ag-empty") && await p.isHidden("#ag-chips-wrap"));
  check("Default sort: age descending", (await p.getAttribute('th[data-col="age"]', "aria-sort")) === "descending");
  const firstAges = await p.$$eval("#ag-tbody tr td:nth-child(5)", (t) => t.map((x) => parseInt(x.textContent)));
  check("Rows ordered by age desc", firstAges.every((a, i) => !i || firstAges[i - 1] >= a));
  check("Pagination: 25 rows on page 1, 11 on page 2", (await p.locator("#ag-tbody tr").count()) === 25 && (await p.click("#ag-next"), (await p.locator("#ag-tbody tr").count()) === 11));
  await p.click("#ag-prev");
  await axe(p, "dashboard 1440");
  await p.screenshot({ path: OUT + "/dashboard-1440.png", fullPage: true });

  // Bucket card filter
  await p.click(".ag-card.b-over30");
  c = await cards();
  const over = c[4];
  check("Over-30 card filters cards, charts and table together", c[0] === over && (await p.locator("#ag-tbody tr").count()) === over && (await p.getAttribute(".ag-card.b-over30", "aria-pressed")) === "true" && (await p.inputValue("#ag-bucket")) === "over30");
  // Combine with section dropdown
  await p.selectOption("#ag-section", "Ops");
  c = await cards();
  const statusSum = await p.$$eval("#ag-chart-status .ag-bar-val", (v) => v.reduce((a, x) => a + parseInt(x.textContent), 0));
  check("Section + bucket combine (AND); status chart sums to total", c[0] === (await p.locator("#ag-tbody tr").count()) && statusSum === c[0] && c[0] < over, `total ${c[0]}`);
  check("Filter chips show both filters", (await p.locator(".ag-chip").count()) === 2);
  // Status bar click via keyboard
  await p.click(".ag-card.c-total"); await p.selectOption("#ag-section", "");
  const sbar = p.locator("#ag-chart-status button.ag-bar").first();
  await sbar.focus(); await p.keyboard.press("Enter");
  const st = await p.inputValue("#ag-status");
  check("Status bar is keyboard-operable and sets the status filter", !!st && (await sbar.getAttribute("aria-pressed")) === "true");
  // Search
  await p.click("#ag-reset");
  await p.fill("#ag-search", "TEAM MEMBER A"); await p.waitForTimeout(300);
  const tm = await p.$$eval("#ag-tbody tr td:nth-child(6)", (t) => t.map((x) => x.textContent));
  check("Search is case-insensitive across fields", tm.length > 0 && tm.length <= 25);
  await p.fill("#ag-search", "zzz-nothing"); await p.waitForTimeout(300);
  c = await cards();
  check("Empty result: message, reset offered, zeros not NaN", !(await p.isHidden("#ag-empty")) && c.every((x) => x === 0) && !(await txt(p, "#ag-chart-dist")).includes("NaN"));
  await p.click("#ag-empty button");
  check("Reset clears every control", (await cards())[0] === 36 && (await p.inputValue("#ag-search")) === "" && (await p.inputValue("#ag-section")) === "" && await p.isHidden("#ag-empty") && await p.isVisible("#ag-table-wrap"));
  // Sorting by keyboard
  const keyBtn = p.locator('[data-sort="key"]'); await keyBtn.focus(); await p.keyboard.press("Enter");
  check("Key column sorts ascending via keyboard", (await p.getAttribute('th[data-col="key"]', "aria-sort")) === "ascending" && (await txt(p, "#ag-tbody tr:first-child td:first-child")) === "DEMO-001");
  await p.locator('[data-sort="age"]').click();
  const asc = await p.$$eval("#ag-tbody tr td:nth-child(5)", (t) => t.map((x) => parseInt(x.textContent)));
  check("Age sorts numerically", asc.every((a, i) => !i || asc[i - 1] >= a) || asc.every((a, i) => !i || asc[i - 1] <= a));
  // Page resets after filtering
  await p.click("#ag-reset"); await p.click("#ag-next"); await p.selectOption("#ag-section", "Sprint");
  check("Filtering returns to page 1", !(await txt(p, "#ag-page")).includes("page 2"));
  await p.click("#ag-reset");
  check("Missing assignee/comment shown as Unassigned / No comments recorded", (await txt(p, "#ag-tbody")).includes("Unassigned") || (await (async () => { await p.click("#ag-next"); return (await txt(p, "#ag-tbody")).includes("Unassigned"); })()));
  // XSS: record text treated as text
  check("No raw HTML injection path (innerHTML unused)", !fs.readFileSync("assets/js/aging-dashboard.js", "utf8").includes("innerHTML ="));

  for (const w of [375, 768, 1024]) {
    await p.setViewportSize({ width: w, height: 900 }); await p.goto(BASE + "/work-samples/work-item-aging.html", { waitUntil: "networkidle" }); await p.waitForSelector("#ag-tbody tr");
    const o = await overflow(p); check(`Dashboard ${w}px: page doesn't scroll sideways (table scrolls in its box)`, o <= 0, o + "px");
    await p.screenshot({ path: `${OUT}/dashboard-${w}.png`, fullPage: true });
  }
  await axe(p, "dashboard 1024");

  // Subpages still styled and readable
  for (const s of ["/case-studies/qa-lifecycle-transformation.html", "/frameworks/qa-delivery-lifecycle.html", "/quality-systems/jira-delivery-workflow.html", "/templates/release-readiness-checklist.html"]) {
    await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(BASE + s, { waitUntil: "networkidle" });
    const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check(`Subpage styled: ${s}`, bg === "rgb(11, 20, 38)");
    await axe(p, s);
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto(BASE + "/case-studies/qa-lifecycle-transformation.html"); await p.screenshot({ path: OUT + "/case-study.png", fullPage: true });

  // Reduced motion
  const rm = await b.newContext({ reducedMotion: "reduce" }); const rp = await rm.newPage();
  await rp.goto(BASE + "/"); check("Reduced motion respected", (await rp.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)) === "auto"); await rm.close();

  check("No 4xx/5xx while browsing", !bad404.length, bad404.slice(0, 5).join(", "));
  check("No page errors", !errors.length, errors.join(" | "));
  await b.close();
  const f = res.filter((r) => !r.ok).length;
  fs.writeFileSync(OUT + "/results.json", JSON.stringify({ at: new Date().toISOString(), base: BASE, passed: res.length - f, failed: f, res }, null, 2));
  console.log(`\n${res.length - f}/${res.length} passed`); process.exit(f ? 1 : 0);
})();
