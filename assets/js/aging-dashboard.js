/* Work Item Aging — DOM rendering. All record text is written with textContent (never innerHTML). */
(function () {
  "use strict";
  var C = window.AgingCore;
  var el = function (tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  };
  var clear = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var fmtDate = function (iso) {
    var p = iso.split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
  };
  var BUCKET_LABEL = {}; C.BUCKETS.forEach(function (b) { BUCKET_LABEL[b.id] = b.label + " (" + b.range + ")"; });

  function load(src) {
    return fetch(src, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function showError(root, msg) {
    clear(root);
    root.appendChild(el("p", { class: "ag-error", role: "alert", text: msg }));
  }

  /** Horizontal bar chart. Bars are buttons when onPick is given. */
  function barChart(items, opts) {
    var max = Math.max(1, Math.max.apply(null, items.map(function (i) { return i.count; })));
    var list = el("ul", { class: "ag-bars", role: "list" });
    items.forEach(function (it) {
      var label = el("span", { class: "ag-bar-label", text: it.label });
      var track = el("span", { class: "ag-bar-track", "aria-hidden": "true" }, [el("span", { class: "ag-bar-fill " + (it.cls || ""), style: "width:" + (it.count / max) * 100 + "%" })]);
      var val = el("span", { class: "ag-bar-val", text: it.count + (opts.percent ? " · " + it.percent + "%" : "") });
      var inner = [label, track, val];
      var node = opts.onPick
        ? el("button", { type: "button", class: "ag-bar" + (it.selected ? " is-selected" : ""), "aria-pressed": it.selected ? "true" : "false",
            "aria-label": it.label + ": " + it.count + " items" + (opts.percent ? ", " + it.percent + " percent" : "") + (it.selected ? ", selected filter" : ". Filter by this"),
            onclick: function () { opts.onPick(it.value); } }, inner)
        : el("div", { class: "ag-bar" }, inner);
      list.appendChild(el("li", null, [node]));
    });
    return list;
  }

  /* ---------- Homepage preview (read-only, links to the full dashboard) ---------- */
  function preview(root) {
    load(root.getAttribute("data-src")).then(function (data) {
      var p = C.prepare(data); if (p.errors.length && !p.rows.length) throw new Error(p.errors[0]);
      var agg = C.aggregate(p.rows);
      clear(root);
      var mode = root.getAttribute("data-mode");
      var dist = barChart(agg.buckets.map(function (b) { return { label: b.label, count: b.count, percent: b.percent, cls: "b-" + b.id }; }), { percent: mode !== "hero" });
      if (mode === "hero") {
        root.appendChild(el("p", { class: "ag-mini-title", text: "Work item age · demonstration" }));
        root.appendChild(dist);
        root.appendChild(el("p", { class: "ag-mini-note", text: agg.total + " fictional records as of " + fmtDate(p.asOfDate) + "." }));
      } else {
        var top = agg.statuses.slice().sort(function (a, b) { return b.count - a.count || a.status.localeCompare(b.status); }).slice(0, 5);
        root.appendChild(el("div", { class: "ag-preview-grid" }, [
          el("figure", { class: "ag-fig" }, [el("figcaption", { text: "Age since creation" }), dist]),
          el("figure", { class: "ag-fig" }, [el("figcaption", { text: "Where unresolved work sits (top 5 statuses)" }),
            barChart(top.map(function (s) { return { label: s.status, count: s.count, cls: "b-status" }; }), {})])
        ]));
        root.appendChild(el("p", { class: "ag-mini-note", text: agg.total + " fictional records as of " + fmtDate(p.asOfDate) + ". Not live employer data." }));
      }
    }).catch(function () {
      showError(root, "The demonstration chart could not load. The full write-up is still available on the dashboard page.");
    });
  }

  /* ---------- Full dashboard ---------- */
  function full(root) {
    var state = { section: "", bucket: "", status: "", assignee: "", search: "", sortBy: "age", sortDir: "desc", page: 1 };
    var rows, opts, statusList;
    var $ = function (id) { return document.getElementById(id); };
    var controls = { section: $("ag-section"), bucket: $("ag-bucket"), status: $("ag-status"), assignee: $("ag-assignee"), search: $("ag-search") };

    load(root.getAttribute("data-src")).then(function (data) {
      var p = C.prepare(data);
      if (!p.rows.length) throw new Error(p.errors[0] || "No records.");
      if (p.errors.length) $("ag-data-errors").textContent = p.errors.length + " record(s) were skipped because of invalid data: " + p.errors.join("; ");
      rows = p.rows; opts = C.options(rows); statusList = opts.statuses;
      $("ag-asof").textContent = fmtDate(p.asOfDate);
      var fill = function (sel, values, labels) {
        values.forEach(function (v) { sel.appendChild(el("option", { value: v, text: labels ? labels[v] : v })); });
      };
      fill(controls.section, opts.sections);
      fill(controls.bucket, C.BUCKETS.map(function (b) { return b.id; }), BUCKET_LABEL);
      fill(controls.status, opts.statuses);
      fill(controls.assignee, opts.assignees);
      ["section", "bucket", "status", "assignee"].forEach(function (k) {
        controls[k].addEventListener("change", function () { set(k, controls[k].value); });
      });
      var t; controls.search.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { set("search", controls.search.value); }, 150); });
      $("ag-reset").addEventListener("click", reset);
      root.hidden = false; $("ag-loading").hidden = true;
      render();
    }).catch(function (e) {
      $("ag-loading").hidden = true;
      showError($("ag-loading").parentNode, "The demonstration data could not load (" + e.message + "). Refresh the page to try again.");
    });

    function set(k, v) { state[k] = v; state.page = 1; render(); }
    function reset() {
      state.section = state.bucket = state.status = state.assignee = state.search = ""; state.page = 1;
      render(); controls.section.focus();
    }
    function sortBy(col) {
      if (state.sortBy === col) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else { state.sortBy = col; state.sortDir = col === "age" ? "desc" : "asc"; }
      render();
      var b = document.querySelector('[data-sort="' + col + '"]'); if (b) b.focus();
    }

    function render() {
      Object.keys(controls).forEach(function (k) { if (controls[k].value !== state[k]) controls[k].value = state[k]; });
      var filtered = C.filter(rows, state);
      var agg = C.aggregate(filtered, statusList);

      // Cards
      var cards = $("ag-cards"); clear(cards);
      var mk = function (label, sub, count, selected, onClick, cls) {
        return el("button", { type: "button", class: "ag-card " + (cls || "") + (selected ? " is-selected" : ""), "aria-pressed": selected ? "true" : "false", onclick: onClick }, [
          el("span", { class: "ag-card-label", text: label }), el("strong", { text: String(count) }), el("span", { class: "ag-card-sub", text: sub + (selected ? " · selected" : "") })]);
      };
      cards.appendChild(mk("Total unresolved", state.bucket ? "Show all ages" : "All ages", agg.total, !state.bucket, function () { set("bucket", ""); }, "c-total"));
      agg.buckets.forEach(function (b) {
        cards.appendChild(mk(b.label, b.range, b.count, state.bucket === b.id, function () { set("bucket", state.bucket === b.id ? "" : b.id); }, "b-" + b.id));
      });

      // Charts
      var dist = $("ag-chart-dist"); clear(dist);
      dist.appendChild(barChart(agg.buckets.map(function (b) { return { label: b.label + " (" + b.range + ")", value: b.id, count: b.count, percent: b.percent, cls: "b-" + b.id, selected: state.bucket === b.id }; }),
        { percent: true, onPick: function (v) { set("bucket", state.bucket === v ? "" : v); } }));
      var st = $("ag-chart-status"); clear(st);
      st.appendChild(barChart(agg.statuses.map(function (s) { return { label: s.status, value: s.status, count: s.count, percent: s.percent, cls: "b-status", selected: state.status === s.status }; }),
        { percent: false, onPick: function (v) { set("status", state.status === v ? "" : v); } }));
      $("ag-dist-summary").textContent = agg.total
        ? "Of " + agg.total + " shown: " + agg.buckets.map(function (b) { return b.count + " " + b.label.toLowerCase(); }).join(", ") + "."
        : "No records match the current filters.";

      // Active filter chips
      var chips = $("ag-chips"); clear(chips);
      var names = { section: "Section", bucket: "Age", status: "Status", assignee: "Assignee", search: "Search" };
      Object.keys(names).forEach(function (k) {
        if (!state[k]) return;
        var v = k === "bucket" ? BUCKET_LABEL[state[k]] : k === "search" ? "“" + state[k] + "”" : state[k];
        chips.appendChild(el("li", null, [el("button", { type: "button", class: "ag-chip", "aria-label": "Remove filter " + names[k] + ": " + v, onclick: function () { if (k === "search") controls.search.value = ""; set(k, ""); } }, [names[k] + ": " + v + " ", el("span", { "aria-hidden": "true", text: "×" })])]));
      });
      $("ag-chips-wrap").hidden = !chips.childNodes.length;

      // Table
      var sorted = C.sort(filtered, state.sortBy, state.sortDir);
      var pg = C.paginate(sorted, state.page); state.page = pg.page;
      document.querySelectorAll("#ag-table th[data-col]").forEach(function (th) {
        var col = th.getAttribute("data-col");
        th.setAttribute("aria-sort", col === state.sortBy ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
      });
      var tb = $("ag-tbody"); clear(tb);
      pg.rows.forEach(function (r) {
        var comment = r.lastComment ? [el("span", { text: r.lastComment }), el("span", { class: "ag-meta", text: (r.lastCommentAuthor ? r.lastCommentAuthor + " · " : "") + r.lastCommentDate })] : [el("span", { class: "ag-muted", text: "No comments recorded" })];
        tb.appendChild(el("tr", null, [
          el("td", { "data-label": "Key" }, [el("span", { class: "ag-key", text: r.key })]),
          el("td", { "data-label": "Summary", text: r.summary }),
          el("td", { "data-label": "Section", text: r.section }),
          el("td", { "data-label": "Status", text: r.status }),
          el("td", { "data-label": "Age", class: "num" }, [el("span", { class: "ag-age b-" + r.bucket, text: r.age + (r.age === 1 ? " day" : " days") })]),
          el("td", { "data-label": "Assignee", text: r.assignee }),
          el("td", { "data-label": "Epic", text: r.epicName || "—" }),
          el("td", { "data-label": "Latest comment" }, comment)
        ]));
      });
      $("ag-empty").hidden = filtered.length > 0;
      $("ag-table-wrap").hidden = filtered.length === 0;
      $("ag-count").textContent = filtered.length === rows.length
        ? "Showing all " + rows.length + " records"
        : "Showing " + filtered.length + " of " + rows.length + " records";
      $("ag-page").textContent = filtered.length ? "Rows " + pg.start + "–" + pg.end + " · page " + pg.page + " of " + pg.pages : "";
      var prev = $("ag-prev"), next = $("ag-next");
      prev.disabled = pg.page <= 1; next.disabled = pg.page >= pg.pages;
      prev.onclick = function () { state.page--; render(); };
      next.onclick = function () { state.page++; render(); };
      $("ag-pager").hidden = pg.pages <= 1;
    }

    document.querySelectorAll("#ag-table [data-sort]").forEach(function (b) {
      b.addEventListener("click", function () { sortBy(b.getAttribute("data-sort")); });
    });
  }

  document.querySelectorAll("[data-aging-preview]").forEach(preview);
  var f = document.getElementById("ag-dashboard"); if (f) full(f);
})();
