/* Work Item Aging — pure logic (no DOM). Works in the browser (window.AgingCore) and Node (module.exports). */
(function (root) {
  "use strict";
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var BUCKETS = [
    { id: "fresh", label: "Fresh", range: "0–7 days", min: 0, max: 7 },
    { id: "active", label: "Active", range: "8–14 days", min: 8, max: 14 },
    { id: "aging", label: "Aging", range: "15–30 days", min: 15, max: 30 },
    { id: "over30", label: "Over 30 days", range: "31+ days", min: 31, max: Infinity }
  ];
  var SECTIONS = ["Sprint", "Ops", "Backlog"];
  var PAGE_SIZE = 25;

  /** ISO date-only string -> UTC day ordinal. Throws on invalid dates (incl. 2026-02-30). */
  function dayOrdinal(iso) {
    var m = DATE_RE.exec(String(iso));
    if (!m) throw new Error("Invalid date: " + iso);
    var y = +m[1], mo = +m[2], d = +m[3];
    var t = Date.UTC(y, mo - 1, d);
    var back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) throw new Error("Invalid date: " + iso);
    return Math.round(t / 86400000);
  }
  function ageDays(created, asOf) {
    var a = dayOrdinal(created), b = dayOrdinal(asOf);
    if (a > b) throw new Error("Created date is after the as-of date: " + created);
    return b - a;
  }
  function bucketOf(age) {
    if (typeof age !== "number" || age < 0 || age % 1 !== 0) throw new Error("Invalid age: " + age);
    for (var i = 0; i < BUCKETS.length; i++) if (age >= BUCKETS[i].min && age <= BUCKETS[i].max) return BUCKETS[i].id;
  }
  var text = function (v) { return v == null ? "" : String(v); };

  /** Validate the dataset and derive age/bucket. Returns { asOfDate, rows, errors }. */
  function prepare(data) {
    var errors = [];
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.issues)) return { asOfDate: null, rows: [], errors: ["Unsupported or missing demo data."] };
    try { dayOrdinal(data.asOfDate); } catch (e) { return { asOfDate: null, rows: [], errors: ["Invalid as-of date."] }; }
    var rows = [];
    data.issues.forEach(function (it) {
      try {
        if (SECTIONS.indexOf(it.section) < 0) throw new Error("Unknown section for " + text(it.key));
        var age = ageDays(it.created, data.asOfDate);
        rows.push({
          key: text(it.key), summary: text(it.summary), issueType: text(it.issueType), section: it.section,
          status: text(it.status), created: it.created, age: age, bucket: bucketOf(age),
          assignee: it.assignee ? text(it.assignee) : "Unassigned",
          epicName: it.epicName ? text(it.epicName) : "",
          lastComment: it.lastComment ? text(it.lastComment) : "",
          lastCommentAuthor: text(it.lastCommentAuthor), lastCommentDate: text(it.lastCommentDate)
        });
      } catch (e) { errors.push(text(it && it.key) + ": " + e.message); }
    });
    return { asOfDate: data.asOfDate, rows: rows, errors: errors };
  }

  function options(rows) {
    var uniq = function (f) { return rows.map(f).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(); };
    return { sections: SECTIONS.slice(), statuses: uniq(function (r) { return r.status; }), assignees: uniq(function (r) { return r.assignee; }) };
  }

  /** AND across controls; search matches any of key, summary, assignee, epic, latest comment (case-insensitive). */
  function filter(rows, f) {
    f = f || {};
    var q = text(f.search).trim().toLowerCase();
    return rows.filter(function (r) {
      if (f.section && r.section !== f.section) return false;
      if (f.bucket && r.bucket !== f.bucket) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.assignee && r.assignee !== f.assignee) return false;
      if (q) {
        var hay = [r.key, r.summary, r.assignee, r.epicName, r.lastComment].join("\n").toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  var pct = function (n, total) { return total ? Math.round((n / total) * 100) : 0; };
  function aggregate(rows, statusList) {
    var total = rows.length;
    var buckets = BUCKETS.map(function (b) {
      var n = rows.filter(function (r) { return r.bucket === b.id; }).length;
      return { id: b.id, label: b.label, range: b.range, count: n, percent: pct(n, total) };
    });
    var statuses = (statusList || options(rows).statuses).map(function (s) {
      var n = rows.filter(function (r) { return r.status === s; }).length;
      return { status: s, count: n, percent: pct(n, total) };
    });
    return { total: total, buckets: buckets, statuses: statuses };
  }

  var COLS = ["key", "summary", "section", "status", "age", "assignee", "epicName", "lastComment"];
  /** Default: age descending, then key ascending. Age sorts numerically. Stable tie-break on key. */
  function sort(rows, by, dir) {
    by = COLS.indexOf(by) >= 0 ? by : "age"; dir = dir === "asc" ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var c = by === "age" ? a.age - b.age : a[by].localeCompare(b[by], "en", { sensitivity: "base", numeric: true });
      return c !== 0 ? c * dir : a.key.localeCompare(b.key, "en", { numeric: true });
    });
  }
  function paginate(rows, page) {
    var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    var p = Math.min(Math.max(1, page | 0 || 1), pages);
    return { page: p, pages: pages, start: rows.length ? (p - 1) * PAGE_SIZE + 1 : 0, end: Math.min(p * PAGE_SIZE, rows.length), rows: rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE) };
  }

  var api = { BUCKETS: BUCKETS, SECTIONS: SECTIONS, PAGE_SIZE: PAGE_SIZE, dayOrdinal: dayOrdinal, ageDays: ageDays, bucketOf: bucketOf, prepare: prepare, options: options, filter: filter, aggregate: aggregate, sort: sort, paginate: paginate };
  if (typeof module === "object" && module.exports) module.exports = api; else root.AgingCore = api;
})(typeof self !== "undefined" ? self : this);
