// Run: node --test tests/aging-core.test.js   (also run under several TZ values; see docs/DevNotes.md)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../assets/js/aging-core.js");
const data = require("../assets/data/aging-demo.json");

test("bucket boundaries map exactly once", () => {
  const expect = { 0: "fresh", 7: "fresh", 8: "active", 14: "active", 15: "aging", 30: "aging", 31: "over30", 400: "over30" };
  for (const [age, b] of Object.entries(expect)) {
    assert.equal(C.bucketOf(+age), b);
    assert.equal(C.BUCKETS.filter((x) => +age >= x.min && +age <= x.max).length, 1);
  }
  assert.throws(() => C.bucketOf(-1));
  assert.throws(() => C.bucketOf(1.5));
});

test("calendar-day age: leap day, DST-adjacent, year boundary", () => {
  assert.equal(C.ageDays("2024-02-28", "2024-03-01"), 2);   // leap year
  assert.equal(C.ageDays("2026-02-28", "2026-03-01"), 1);   // non-leap
  assert.equal(C.ageDays("2026-03-07", "2026-03-09"), 2);   // US DST start 2026-03-08
  assert.equal(C.ageDays("2026-10-31", "2026-11-02"), 2);   // US DST end 2026-11-01
  assert.equal(C.ageDays("2025-12-31", "2026-01-01"), 1);
  assert.equal(C.ageDays("2026-12-01", "2026-12-01"), 0);
});

test("invalid and future dates are rejected", () => {
  assert.throws(() => C.ageDays("2026-02-30", "2026-03-01"));
  assert.throws(() => C.ageDays("12/01/2026", "2026-12-01"));
  assert.throws(() => C.ageDays("2026-12-02", "2026-12-01"), /after the as-of/);
  const p = C.prepare({ ...data, issues: [...data.issues, { ...data.issues[0], key: "BAD-1", created: "2027-01-01" }, { ...data.issues[0], key: "BAD-2", created: "nope" }] });
  assert.equal(p.rows.length, data.issues.length);
  assert.equal(p.errors.length, 2);
  assert.equal(C.prepare({ schemaVersion: 2 }).errors.length, 1);
});

test("demo data: every record valid; dataset hits each boundary", () => {
  const p = C.prepare(data);
  assert.deepEqual(p.errors, []);
  assert.equal(p.rows.length, 36);
  const ages = new Set(p.rows.map((r) => r.age));
  for (const a of [0, 7, 8, 14, 15, 30, 31]) assert.ok(ages.has(a), "missing age " + a);
  assert.ok(p.rows.some((r) => r.assignee === "Unassigned"));
  assert.ok(p.rows.some((r) => r.lastComment === ""));
});

test("aggregates sum to the filtered total; percent never NaN", () => {
  const rows = C.prepare(data).rows;
  const statuses = C.options(rows).statuses;
  for (const f of [{}, { section: "Ops" }, { bucket: "over30" }, { search: "zzz-no-match" }]) {
    const a = C.aggregate(C.filter(rows, f), statuses);
    assert.equal(a.buckets.reduce((s, b) => s + b.count, 0), a.total);
    assert.equal(a.statuses.reduce((s, b) => s + b.count, 0), a.total);
    assert.equal(a.buckets.length, 4); // zero buckets stay visible
    for (const b of a.buckets.concat(a.statuses)) assert.ok(Number.isFinite(b.percent));
  }
  assert.ok(C.aggregate([], statuses).buckets.every((b) => b.percent === 0));
});

test("filters combine with AND; search covers all text fields, case-insensitive", () => {
  const rows = C.prepare(data).rows;
  const ops = C.filter(rows, { section: "Ops" });
  const opsOld = C.filter(rows, { section: "Ops", bucket: "over30" });
  assert.ok(opsOld.length < ops.length && opsOld.every((r) => r.section === "Ops" && r.bucket === "over30"));
  assert.equal(C.filter(rows, { search: "demo-001" })[0].key, "DEMO-001");
  assert.ok(C.filter(rows, { search: "TEAM MEMBER A" }).length > 0);
  assert.ok(C.filter(rows, { search: "triage" }).every((r) => r.lastComment.toLowerCase().includes("triage") || r.summary.toLowerCase().includes("triage") || r.epicName.toLowerCase().includes("triage")));
  assert.ok(C.filter(rows, { search: "crm quality" }).length > 0); // epic name
  assert.equal(C.filter(rows, {}).length, 36);
});

test("sorting: default age desc then key; numeric age; text sort", () => {
  const rows = C.prepare(data).rows;
  const s = C.sort(rows);
  for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].age > s[i].age || (s[i - 1].age === s[i].age && s[i - 1].key < s[i].key));
  const asc = C.sort(rows, "age", "asc");
  assert.equal(asc[0].age, 0);
  const k = C.sort(rows, "key", "asc");
  assert.equal(k[0].key, "DEMO-001");
  assert.equal(C.sort(rows, "bogus").length, rows.length);
});

test("pagination: 25 per page, clamps, empty set", () => {
  const rows = C.prepare(data).rows;
  assert.deepEqual([C.paginate(rows, 1).rows.length, C.paginate(rows, 2).rows.length, C.paginate(rows, 9).page], [25, 11, 2]);
  assert.deepEqual(C.paginate([], 1), { page: 1, pages: 1, start: 0, end: 0, rows: [] });
});

test("time-zone independence", () => {
  assert.equal(C.ageDays("2026-11-01", "2026-12-01"), 30);
  assert.equal(C.prepare(data).rows.find((r) => r.key === "DEMO-014").age, 30);
});
