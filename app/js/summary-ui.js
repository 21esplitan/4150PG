// Overview tab (the executive summary). Listens for results from the other sections; stores nothing.

import { buildSummary } from "./summary.js";
import { esc, fmtPct, fmtUsd, fmtShort } from "./format.js";
import { dumbbell } from "./company-ui.js";
import { toggleTheme, applyTheme } from "./theme.js";

const STATUS = {
  good: { icon: "▲", text: "Strong" },
  watch: { icon: "●", text: "Watch" },
  concern: { icon: "▼", text: "Concern" },
  na: { icon: "–", text: "No data" },
};

function fmt(v, kind) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (kind === "pct") return fmtPct(v, 1);
  if (kind === "x") return v.toFixed(2) + "×";
  if (kind === "days") return v.toFixed(1) + " days";
  return fmtShort(v);
}

// Two-series line chart (prior year vs current year by month), one y-axis, crosshair tooltip,
// legend + direct end labels, and a data table for accessibility.
function lineChart(id, title, months, series, valueFmt) {
  const W = 560, H = 220, m = { l: 52, r: 44, t: 12, b: 26 };
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  if (!all.length) return "";
  const max = niceMax(Math.max(...all)), n = months.length;
  const x = (i) => m.l + (n === 1 ? 0 : (i / (n - 1)) * (W - m.l - m.r));
  const y = (v) => m.t + (1 - v / max) * (H - m.t - m.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const path = (vals) => vals.map((v, i) => (Number.isFinite(v) ? `${i && Number.isFinite(vals[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  const last = (vals) => { for (let i = vals.length - 1; i >= 0; i--) if (Number.isFinite(vals[i])) return i; return -1; };
  return `
    <figure class="chart" id="${id}" data-months='${esc(JSON.stringify(months))}' data-series='${esc(JSON.stringify(series.map((s) => ({ name: s.name, values: s.values }))))}'>
      <figcaption><span class="chart-title">${esc(title)}</span>
        <span class="legend">${series.map((s) => `<span><i class="${s.color}"></i>${esc(s.name)}</span>`).join("")}</span>
      </figcaption>
      <div class="chart-box">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
          ${ticks.map((v) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc(valueFmt(v))}</text>`).join("")}
          ${months.map((mo, i) => `<text class="tick" x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(mo)}</text>`).join("")}
          ${series.map((s) => `<path class="line ${s.color}" d="${path(s.values)}"/>`).join("")}
          ${series.map((s) => { const i = last(s.values); return i < 0 ? "" : `<circle cx="${x(i)}" cy="${y(s.values[i])}" r="4" class="end ${s.color}"/><text class="end-label" x="${x(i) + 8}" y="${y(s.values[i]) + 4}">${esc(s.short)}</text>`; }).join("")}
          <line class="crosshair" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
          <rect class="hit" x="${m.l - 10}" y="0" width="${W - m.l - m.r + 20}" height="${H}" fill="transparent" data-l="${m.l}" data-r="${m.r}" data-w="${W}"/>
        </svg>
        <div class="tooltip" hidden></div>
      </div>
      <details class="chart-table"><summary>Show data table</summary>
        <table class="fin metrics"><thead><tr><th>Month</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join("")}</tr></thead>
        <tbody>${months.map((mo, i) => `<tr><th>${esc(mo)}</th>${series.map((s) => `<td>${Number.isFinite(s.values[i]) ? Math.round(s.values[i]).toLocaleString() : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table>
      </details>
    </figure>`;
}

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const s of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (s * p >= v) return s * p;
  return 10 * p;
}

function wireChart(fig) {
  const svg = fig.querySelector("svg"), hit = fig.querySelector(".hit"), tip = fig.querySelector(".tooltip"), cross = fig.querySelector(".crosshair");
  if (!hit) return;
  const months = JSON.parse(fig.dataset.months), series = JSON.parse(fig.dataset.series);
  const l = +hit.dataset.l, r = +hit.dataset.r, W = +hit.dataset.w, n = months.length;
  const show = (clientX) => {
    const box = svg.getBoundingClientRect();
    const sx = ((clientX - box.left) / box.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((sx - l) / (W - l - r)) * (n - 1))));
    const px = l + (i / (n - 1)) * (W - l - r);
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    tip.replaceChildren();
    const h = document.createElement("div"); h.className = "tip-head"; h.textContent = months[i]; tip.append(h);
    series.forEach((s) => {
      const row = document.createElement("div");
      const v = document.createElement("strong"); v.textContent = Number.isFinite(s.values[i]) ? Math.round(s.values[i]).toLocaleString() : "—";
      row.append(v, document.createTextNode(" " + s.name));
      tip.append(row);
    });
    tip.hidden = false;
    const left = (px / W) * box.width;
    tip.style.left = Math.min(box.width - 150, Math.max(0, left + 12)) + "px";
  };
  hit.addEventListener("pointermove", (e) => show(e.clientX));
  hit.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
}

// Compact version of the Site vs. company scorecard. Full detail is on that tab.
const CMP_STATUS = { good: "▲ Better", watch: "● In line", concern: "▼ Behind", info: "– Context", na: "– n/a" };
function compareCard(c) {
  if (!c) {
    return `<div class="card"><h3>Site vs. company</h3>
      <p class="hint">Add the company-wide workbook on the <a href="#compare">Site vs. Company</a> tab to compare this site with the whole company here.</p></div>`;
  }
  const keys = ["fourWallMargin", "laborPct", "chemPct", "opexPct", "gaPct", "memberShare", "growth"];
  const rows = keys.map((k) => c.metrics.find((x) => x.key === k)).filter(Boolean);
  const p = (x) => (Number.isFinite(x) ? (x * 100).toFixed(1) + "%" : "—");
  const gap = (x) => (Number.isFinite(x) ? (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(1) + " pts" : "—");
  return `<div class="card">
    <h3>Site vs. company</h3>
    <p class="hint">${esc(c.periodNote)} Revenue ${fmtUsd(c.site.revenue)} vs. ${fmtUsd(c.perLocation)} for an average location (${c.locations} locations).</p>
    <table class="fin metrics compare">
      <thead><tr><th>Measure</th><th>This site</th><th>Company</th><th>Gap</th><th>Status</th><th>Worth a year</th></tr></thead>
      <tbody>${rows.map((x) => `<tr title="${esc(x.why)}"><th>${esc(x.label)}</th><td>${p(x.site)}</td><td>${p(x.company)}</td><td>${gap(x.gap)}</td>
        <td><span class="badge ${x.status}">${CMP_STATUS[x.status]}</span></td><td>${x.impact > 0 ? fmtUsd(x.impact) : ""}</td></tr>`).join("")}</tbody>
    </table>
    <p class="hint">"Worth a year" = the gap × the site's revenue, if the site ran at the company's rate. Overhead is allocated by head office, so its gap isn't the site manager's to close. All measures: <a href="#compare">Site vs. company</a> tab.</p>
  </div>`;
}

export function mountSummary(root) {
  let data = null;
  const ctx = { wacc: null, forecast: null, wc: null, compare: null };

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Overview</h2>
      </div>
      <div class="section-actions"><button class="secondary" data-action="theme" aria-pressed="false">Fresh Foam</button><button class="secondary print-btn" data-action="print">Print one page</button></div>
    </div>
    <div id="sum-body"><div class="card empty-state">
      <h3>Choose the site workbook to begin</h3>
      <p class="hint">You'll get a one-page overview: the headline, four key measures, what's working and what isn't, and the top actions with what each is worth. Add the company file on the Site vs. Company tab to compare the site with the whole company.</p>
    </div></div>
  `;

  let pending = false;
  const render = () => {
    if (!data || pending) return;
    pending = true;
    // Sections announce results one after another; draw once they've all arrived.
    queueMicrotask(() => { pending = false; draw(); });
  };

  const tile = (k) => `
    <div class="kpi status-${k.status}" title="${esc(k.why)}">
      <div class="kpi-label">${esc(k.label)} <span class="info-dot" aria-hidden="true">i</span></div>
      <div class="kpi-value">${fmt(k.value, k.fmt)}</div>
      <div class="kpi-foot"><span class="badge ${k.status}"><span aria-hidden="true">${STATUS[k.status].icon}</span> ${STATUS[k.status].text}</span><span class="kpi-sub">${esc(k.sub)}</span></div>
    </div>`;

  function draw() {
    const s = buildSummary(data, ctx);
    const mo = s.monthly;
    const urgent = s.recs.filter((r) => r.kind === "urgent"), cash = s.recs.filter((r) => r.kind === "cash");
    const top = s.actions.slice(0, 3);
    const vs = Object.values(s.vsCompany).filter(Boolean);
    const carChart = mo ? lineChart("chart-cars", "Cars washed by month", mo.months, [
      { name: s.labels.py, short: s.labels.py, color: "s2", values: mo.cars.py },
      { name: s.labels.cy, short: s.labels.cy, color: "s1", values: mo.cars.cy },
    ], (v) => (v >= 1000 ? Math.round(v / 1000) + "k" : String(Math.round(v)))) : "";
    const memberChart = mo && mo.passes.cy.some(Number.isFinite) ? lineChart("chart-passes", "Unlimited members (month-end)", mo.months, [
      { name: s.labels.py, short: s.labels.py, color: "s2", values: mo.passes.py },
      { name: s.labels.cy, short: s.labels.cy, color: "s1", values: mo.passes.cy },
    ], (v) => (v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(v)))) : "";
    const coChart = vs.length ? dumbbell(vs, {
      keys: ["fourWallMargin", "laborPct", "opexPct", "chemPct", "memberShare"], compact: true,
      names: { fourWallMargin: "4-wall margin", laborPct: "Labor ratio", opexPct: "OpEx ratio", chemPct: "Supplies ratio", memberShare: "Membership mix" },
      title: `${s.labels.cy} vs. company ${s.compare.coYear}, % of revenue`, note: "",
    }) : "";

    root.querySelector("#sum-body").innerHTML = `
      <div class="card headline">
        <p class="headline-text">${esc(s.headline)}</p>
        <p class="hint">${esc(s.labels.cy)} · revenue ${fmtShort(s.m.cy.revenue)} · ${s.compare ? `compared with the whole company (${s.compare.coYear})` : `<a href="#compare">add the company file</a> to compare with the whole company`}</p>
      </div>

      <div class="kpis exec">${s.kpis.map(tile).join("")}</div>

      <div class="grid-2 flags">
        <div class="card flag good"><h3>What's working</h3>
          ${s.flags.working.length ? `<ul>${s.flags.working.map((x) => `<li>${money(x)}</li>`).join("")}</ul>` : `<p class="hint">Nothing stands out yet.</p>`}</div>
        <div class="card flag bad"><h3>What needs attention</h3>
          ${s.flags.notWorking.length ? `<ul>${s.flags.notWorking.map((x) => `<li>${money(x)}</li>`).join("")}</ul>` : `<p class="hint">No red flags on the current figures.</p>`}</div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3>Top actions <span class="hint">ranked by profit a year</span></h3>
          ${top.length ? `<ol class="actions">${top.map((r) => `
            <li title="${esc(r.how)}"><div class="rec-head"><strong>${esc(r.title)}</strong><span class="rec-impact">+${fmtShort(r.impact)}<small>/yr</small></span></div>
            ${recBody(r)}</li>`).join("")}</ol>` : `<p class="hint">No actions yet: complete the other tabs.</p>`}
        </div>
        <div class="card">
          <h3>Debt &amp; funding</h3>
          ${urgent.length || cash.length ? `<ul class="funding">${[...urgent, ...cash].map((r) => {
            const c = r.card || { title: r.title, unit: r.impactLabel, line: r.summary };
            return `
            <li title="${esc(r.how)}">
              <div class="fund-text">
                <div class="fund-title">${r.urgent ? '<span class="badge concern">Urgent</span>' : ""}<strong>${esc(c.title)}</strong></div>
                <p class="rec-sum">${money(c.line)}</p>
                <details class="rec-more"><summary>Analysis</summary><p>${money(r.detail)}</p></details>
              </div>
              <div class="fund-fig"><span class="fund-num">${fmtShort(r.impact)}</span><span class="fund-unit">${esc(c.unit)}</span></div>
            </li>`;
          }).join("")}</ul>` : `<p class="hint">No funding issues on the current forecast.</p>`}
        </div>
      </div>

      ${carChart || coChart ? `<div class="grid-2 charts">${carChart}${coChart || memberChart}</div>` : ""}

      <details class="more">
        <summary>Details: every recommendation, more measures and the data checks</summary>
        <div class="kpis exec">${s.more.map(tile).join("")}</div>
        <div class="card verdict"><h3>Verdict (for the memo)</h3><p>${s.verdict.map(esc).join(" ")}</p></div>
        <div class="card">
          <h3>All recommendations</h3>
          ${s.recs.length ? `<ol class="recs">${s.recs.map((r) => `
            <li>
              <div class="rec-head"><strong>${r.urgent ? '<span class="badge concern">Urgent</span> ' : ""}${r.kind === "cash" ? '<span class="badge info">One-time cash</span> ' : ""}${r.company ? '<span class="badge info">vs. company</span> ' : ""}${esc(r.title)}</strong><span class="rec-impact">${fmtUsd(r.impact)} <small>${esc(r.impactLabel)}</small></span></div>
              <p>${esc(r.detail)}</p>
              <p class="hint">How calculated: ${esc(r.how)}</p>
            </li>`).join("")}</ol>` : `<p class="hint">No recommendations yet.</p>`}
          <p class="hint">Urgent items first, then actions ranked by the profit they add a year, then one-time cash. Check each one before it goes in the client memo.</p>
        </div>
        ${coChart && memberChart ? `<div class="grid-2 charts">${memberChart}</div>` : ""}
        ${compareCard(s.compare)}
        <div class="grid-2">
          <div class="card">
            <h3>Unit economics</h3>
            <table class="fin metrics">
              <thead><tr><th></th><th>${esc(s.labels.py)}</th><th>${esc(s.labels.cy)}</th></tr></thead>
              <tbody>
                <tr><th>Cars washed</th><td>${num(s.m.py.cars)}</td><td>${num(s.m.cy.cars)}</td></tr>
                <tr><th>Revenue per car</th><td>${usd2(s.m.py.revPerCar)}</td><td>${usd2(s.m.cy.revPerCar)}</td></tr>
                <tr><th>Labor per car</th><td>${usd2(s.m.py.laborPerCar)}</td><td>${usd2(s.m.cy.laborPerCar)}</td></tr>
                <tr><th>Average unlimited members</th><td>${num(s.m.py.passes)}</td><td>${num(s.m.cy.passes)}</td></tr>
                <tr><th>Membership revenue per member / month</th><td>${usd2(s.m.py.revPerMemberMonth)}</td><td>${usd2(s.m.cy.revPerMemberMonth)}</td></tr>
                <tr class="sep"><th>Revenue</th><td>${fmtUsd(s.m.py.revenue)}</td><td>${fmtUsd(s.m.cy.revenue)}</td></tr>
                <tr><th>Store-level (4-wall) income</th><td>${fmtUsd(s.m.py.fourWall)}</td><td>${fmtUsd(s.m.cy.fourWall)}</td></tr>
                <tr><th>EBITDA (after allocated overhead)</th><td>${fmtUsd(s.m.py.ebitda)}</td><td>${fmtUsd(s.m.cy.ebitda)}</td></tr>
                <tr><th>Interest (allocated debt)</th><td>${fmtUsd(s.m.py.interest)}</td><td>${fmtUsd(s.m.cy.interest)}</td></tr>
                <tr class="strong"><th>Net income</th><td>${fmtUsd(s.m.py.netIncome)}</td><td>${fmtUsd(s.m.cy.netIncome)}</td></tr>
              </tbody>
            </table>
            <p class="hint">Membership revenue = ${s.membershipLines.length ? esc(s.membershipLines.join(", ")) : "no unlimited-plan lines found"}.</p>
          </div>
          <div class="card">
            <h3>Workbook check</h3>
            <ul class="checklist">${s.checks.map((c) => `<li class="${c.ok ? "pass" : "fail"}">${c.ok ? "✓" : "✗"} ${esc(c.label)}</li>`).join("")}</ul>
            ${s.warnings.length ? `<div class="notice warn">${s.warnings.map(esc).join("<br>")}</div>` : `<p class="hint">Every figure on this dashboard was read from the uploaded file in this browser.</p>`}
            <p class="hint">Return on capital = EBIT × (1 − tax) ÷ average invested capital (${fmtUsd(s.investedCapital)}: operating working capital + net PP&amp;E + other assets).</p>
          </div>
        </div>
      </details>
    `;
    root.querySelectorAll("figure.chart:not(.dumbbell)").forEach(wireChart);
  }

  document.addEventListener("cleancar:wacc", (e) => { ctx.wacc = e.detail; render(); });
  document.addEventListener("cleancar:forecast", (e) => { ctx.forecast = e.detail.result; render(); });
  document.addEventListener("cleancar:wc", (e) => { ctx.wc = e.detail.result; render(); });
  document.addEventListener("cleancar:compare", (e) => { ctx.compare = e.detail.result; render(); });
  root.addEventListener("click", (e) => {
    if (e.target.dataset.action === "print") window.print();
    if (e.target.dataset.action === "theme") toggleTheme();
  });
  applyTheme(); // label the look button

  return {
    setData(d) { data = d; render(); },
  };
}

const num = (x) => (Number.isFinite(x) ? Math.round(x).toLocaleString() : "—");
const usd2 = (x) => (Number.isFinite(x) ? (x < 0 ? "-$" : "$") + Math.abs(x).toFixed(2) : "—");

// Escapes the text, then bolds the key figures so an executive can scan them: dollar amounts ($96K, $9.73M,
// ($306K)), percentages (24.7%, -3.6%), multiples (0.26×) and member counts (1,561 → 2,109; 211 more members).
// Per-car amounts like $6.12 stay plain.
const money = (text) => esc(text).replace(
  /(?<![$\d.,])\d[\d,]* → \d[\d,]*(?![\d.%×])|(?<![$\d.,])\d[\d,]*(?= more members)|\(\$\d[\d,.]*[KMB]\)|-?\$\d[\d,.]*[KMB]|-?\d[\d,]*(?:\.\d+)?[%×]/g,
  (m) => `<strong>${m}</strong>`);

// One-line summary under each action, with the full explanation and steps in a dropdown.
const recBody = (r) => `<p class="rec-sum">${money(r.summary || r.detail)}</p>${r.summary ? `
            <details class="rec-more"><summary>Analysis</summary><p>${money(r.detail)}</p></details>` : ""}`;
