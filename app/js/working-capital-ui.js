// Short-term asset management dashboard section (#3). Assumptions are saved in this browser's localStorage;
// workbook figures are never saved or sent anywhere.

import { analyzeWorkingCapital, coreFigures, wcDefaults } from "./working-capital.js";
import { esc, fmtDays, fmtPct, fmtUsd, kpi, store } from "./format.js";

const STORE = store("cleancar.wc.assumptions.v2", wcDefaults);

// Gap-to-benchmark chart: one row per measure. The dot is the site, the orange tick is the benchmark and the
// shaded bar between them is the gap (red = worse, green = better). A payables balance below zero gives a
// meaningless DPO of 0, so that row is drawn hollow and marked as a data issue instead of as a result.
function gapChart(r, cy) {
  const rows = [
    { key: "dso", label: "DSO", site: r.cy.dso, bench: r.bench.dso, g: r.gaps.dso },
    { key: "dio", label: "DIO", site: r.cy.dio, bench: r.bench.dio, g: r.gaps.dio },
    { key: "dpo", label: "DPO", site: r.cy.dpo, bench: r.bench.dpo, g: r.gaps.dpo, flag: r.dpoUntrusted },
  ].filter((x) => x.g && x.site !== null && x.bench !== null);
  if (!rows.length) return "";
  const W = 560, rowH = 66, H = rowH * rows.length + 34, m = { l: 48, r: 16, t: 4 };
  const hiRaw = Math.max(...rows.flatMap((x) => [x.site, x.bench])) * 1.12;
  const step = hiRaw > 90 ? 20 : hiRaw > 45 ? 10 : 5;
  const hi = Math.max(step * 2, Math.ceil(hiRaw / step) * step);
  const X = (v) => m.l + (v / hi) * (W - m.l - m.r);
  const ticks = []; for (let v = 0; v <= hi; v += step) ticks.push(v);
  const grid = ticks.map((v) => `<line class="grid" stroke="#e1e6ed" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${m.t}" y2="${H - 24}"/><text class="tick" fill="#5d6b7c" font-size="11" x="${X(v).toFixed(1)}" y="${H - 8}" text-anchor="middle">${v}</text>`).join("");
  const body = rows.map((x, i) => {
    const y = m.t + i * rowH + 34, worse = x.g.worse, cls = x.flag ? "flag" : worse ? "bad" : "good";
    const a = X(Math.min(x.site, x.bench)), w = Math.max(3, Math.abs(X(x.site) - X(x.bench)));
    const dotAnchor = X(x.site) > W - 60 ? "end" : "middle";
    return `<text class="row-name" fill="#1b2430" font-size="13" font-weight="700" x="${m.l - 10}" y="${y + 5}" text-anchor="end">${x.label}</text>
      <rect class="gap-bar ${cls}" fill="${x.flag ? "#5d6b7c" : worse ? "#b3261e" : "#1d7a46"}" fill-opacity="${x.flag ? .12 : .2}" x="${a.toFixed(1)}" y="${y - 9}" width="${w.toFixed(1)}" height="18" rx="9"/>
      <line class="bench-tick" stroke="#e0662a" stroke-width="4" stroke-linecap="round" x1="${X(x.bench).toFixed(1)}" x2="${X(x.bench).toFixed(1)}" y1="${y - 17}" y2="${y + 17}"/>
      <text class="bench-label" fill="#b84a14" font-size="11" font-weight="600" x="${X(x.bench).toFixed(1)}" y="${y - 22}" text-anchor="middle">Benchmark ${esc(fmtDays(x.bench))}</text>
      <circle class="site-dot${x.flag ? " flag" : ""}" fill="${x.flag ? "#ffffff" : "#0f5ea8"}" stroke="${x.flag ? "#5d6b7c" : "#ffffff"}" stroke-width="2.5"${x.flag ? ' stroke-dasharray="3 2"' : ""} cx="${X(x.site).toFixed(1)}" cy="${y}" r="9"><title>${esc(x.label)} ${esc(fmtDays(x.site))} days vs benchmark ${esc(fmtDays(x.bench))}</title></circle>
      <text class="site-label${x.flag ? " flag" : ""}" fill="${x.flag ? "#5d6b7c" : "#1b2430"}" font-size="11" font-weight="600" x="${(X(x.site) + (dotAnchor === "end" ? 12 : 0)).toFixed(1)}" y="${y + 30}" text-anchor="${dotAnchor}">${esc(fmtDays(x.site))}${x.flag ? " (data issue)" : ""}</text>`;
  }).join("");
  const list = rows.map((x) => x.flag
    ? `<li class="flag"><b>${x.label}</b> <span>Check the payables data</span> <span>would be ${esc(fmtUsd(x.g.cash))} if payables were normal</span></li>`
    : `<li class="${x.g.worse ? "bad" : "good"}"><b>${x.label}</b> <span>${esc(fmtDays(Math.abs(x.g.days)))} days ${x.g.worse ? "worse" : "better"}</span> <span>${esc(fmtUsd(Math.abs(x.g.cash)))} ${x.g.worse ? "tied up" : "freed already"}</span></li>`).join("");
  const costNote = r.k !== null ? `, costing ${esc(fmtUsd(r.releasable * r.k))} a year at ${esc(fmtPct(r.k))}` : "";
  return `
    <figure class="chart wc-gap">
      <figcaption><span class="chart-title">Where ${esc(cy)} stands against the benchmark (days)</span>
        <span class="legend"><span><i class="dot"></i>Site</span> <span><i class="tick-key"></i>Benchmark</span>${rows.some((x) => x.flag) ? `<span><i class="dot flag"></i>Data issue</span>` : ""}</span>
      </figcaption>
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;max-width:760px;height:auto;margin:0 auto" role="img" aria-label="Site receivable, inventory and payable days against the benchmark">${grid}${body}</svg>
      <ul class="wc-gap-rows" style="list-style:none;margin:6px 0 0;padding:0">${list}</ul>
      <p class="wc-gap-total"><b>${esc(fmtUsd(r.releasable))}</b> of cash is tied up above the benchmark${costNote}.${r.dpoUntrusted && r.releasableDpo > 0 ? ` Fixing payables could add up to ${esc(fmtUsd(r.releasableDpo))} more.` : ""}</p>
    </figure>`;
}

function getPath(o, p) { return p.split(".").reduce((x, k) => (x == null ? x : x[k]), o); }
function setPath(o, p, v) {
  const ks = p.split("."), last = ks.pop();
  const t = ks.reduce((x, k) => (x[k] ??= {}), o);
  t[last] = v;
}

export function mountWorkingCapital(root) {
  const d = wcDefaults();
  let a = STORE.load();
  delete a.costBasis; // option removed: days always use total cost of sales, matching the benchmark
  a = { ...d, ...a, bench: { ...d.bench, ...(a.bench || {}) }, credit: { ...d.credit, ...(a.credit || {}) } };
  let core = null;
  let waccValue = null;

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Working Capital</h2>
      </div>
      <div class="section-actions">
        <button class="secondary" data-action="reset">Reset assumptions</button>
      </div>
    </div>
    <div id="wc-results"><p class="hint card">Upload the site workbook to measure working capital.</p></div>
    <details class="assumptions-panel"><summary>Edit assumptions</summary><div id="wc-inputs"></div></details>
  `;

  const input = (path, { unit = "", placeholder = "", cls = "" } = {}) =>
    `<span class="input-wrap ${cls}"><input data-path="${path}" inputmode="decimal" value="${esc(getPath(a, path))}" placeholder="${esc(placeholder)}">${unit ? `<span class="unit">${unit}</span>` : ""}</span>`;

  function renderInputs() {
    const box = root.querySelector("#wc-inputs");
    if (!core) { box.innerHTML = ""; return; }
    const sel = (path, options) => `<select data-path="${path}">${options.map(([v, l]) => `<option value="${v}"${String(getPath(a, path)) === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    box.innerHTML = `
      <div class="grid-3">
        <div class="card">
          <h3>Measurement choices</h3>
          <table class="form-table compact">
            <tr><th>Balances</th><td>${sel("balances", [["yearend", "Year-end"], ["average", "Average of the two year-ends"]])}</td></tr>
            <tr><th>Payables</th><td><label><input type="checkbox" data-path="includeCC"${a.includeCC ? " checked" : ""}> include credit cards payable (credit balances only)</label></td></tr>
            <tr><th>Cost of capital</th><td>${input("k", { unit: "%", placeholder: waccValue !== null ? (waccValue * 100).toFixed(2) + " (WACC)" : "use WACC" })}</td></tr>
          </table>
          <p class="hint">Leave cost of capital blank to use the WACC from the Cost of Capital tab. Days use total cost of sales (including labor), as Mister Car Wash's cost of revenue does, so the benchmark matches.</p>
        </div>
        <div class="card">
          <h3>Benchmark</h3>
          <table class="form-table compact">
            <tr><th>Name</th><td><input data-path="bench.name" value="${esc(a.bench.name)}"></td></tr>
            <tr><th>DSO</th><td>${input("bench.dso", { unit: "days" })}</td></tr>
            <tr><th>DIO</th><td>${input("bench.dio", { unit: "days" })}</td></tr>
            <tr><th>DPO</th><td>${input("bench.dpo", { unit: "days" })}</td></tr>
          </table>
          <input class="source" data-path="bench.source" value="${esc(a.bench.source)}" placeholder="Source (required for the memo)">
        </div>
        <div class="card">
          <h3>Credit-policy change (scenario)</h3>
          <table class="form-table compact">
            <tr><th>Credit sales affected</th><td>${input("credit.baseSales", { unit: "$/yr", placeholder: Math.round(core.is.cy.fleet).toLocaleString() + " (fleet)" })}</td></tr>
            <tr><th>Current DSO on those sales</th><td>${input("credit.currentDso", { unit: "days", placeholder: "from workbook" })}</td></tr>
            <tr><th>Proposed DSO</th><td>${input("credit.newDso", { unit: "days" })}</td></tr>
            <tr><th>Change in credit sales</th><td>${input("credit.salesChange", { unit: "%" })}</td></tr>
            <tr><th>Bad debts now / proposed</th><td>${input("credit.currentBad", { unit: "%", cls: "short" })} ${input("credit.newBad", { unit: "%", cls: "short" })}</td></tr>
            <tr><th>Cash discount offered</th><td>${input("credit.discount", { unit: "%", cls: "short" })} taken by ${input("credit.takeDiscount", { unit: "%", cls: "short" })}</td></tr>
            <tr><th>Variable cost ratio</th><td>${input("credit.vcRatio", { unit: "%", placeholder: "cost of sales ÷ revenue" })}</td></tr>
          </table>
          <p class="hint">Defaults test tightening fleet terms to net 30. Current DSO treats every receivable as fleet; receivables may also include card payments not yet paid out, which would overstate fleet DSO.</p>
        </div>
      </div>
    `;
  }

  function renderResults() {
    const box = root.querySelector("#wc-results");
    if (!core) return;
    const r = analyzeWorkingCapital(core, a, waccValue);
    document.dispatchEvent(new CustomEvent("cleancar:wc", { detail: { result: r } }));
    const py = core.years.py ? `FY${core.years.py}` : "PY", cy = core.years.cy ? `FY${core.years.cy}` : "CY";
    const g = r.gaps, c = r.credit;
    const gapCells = (x) => x
      ? `<td>${(x.days > 0 ? "+" : "") + fmtDays(x.days)}</td><td class="${x.worse ? "bad" : "good"}">${fmtUsd(x.cash)}</td><td>${x.worse && x.value !== null ? fmtUsd(x.value) : "—"}</td>`
      : "<td>—</td><td>—</td><td>—</td>";
    const verdict = c && c.net !== null
      ? (!c.material ? `<span class="muted-strong">Too small to matter: ${c.net >= 0 ? "adds" : "costs"} ${fmtUsd(Math.abs(c.net))} of pretax profit a year (under 0.1% of revenue). Receivables aren't where this site's cash is tied up.</span>`
        : c.net >= 0 ? `<span class="pass">Adopt: adds ${fmtUsd(c.net)} of pretax profit a year.</span>` : `<span class="fail">Reject: costs ${fmtUsd(-c.net)} of pretax profit a year.</span>`)
      : "";
    const unsourced = !String(a.bench.source || "").trim();

    box.innerHTML = `
      ${r.warnings.length ? `<div class="notice warn">${r.warnings.map(esc).join("<br>")}</div>` : ""}
      ${r.issues.length ? `<div class="notice warn">${r.issues.map(esc).join("<br>")}</div>` : ""}
      ${unsourced ? `<div class="notice">The benchmark needs a source before it goes in the memo.</div>` : ""}
      <div class="kpis">
        ${kpi("Cash conversion cycle", fmtDays(r.cy.ccc) + " days", `${esc(r.benchName)}: ${fmtDays(r.bench.ccc)} days`)}
        ${kpi("DSO", fmtDays(r.cy.dso), `${py}: ${fmtDays(r.py.dso)} · bench ${fmtDays(r.bench.dso)}`)}
        ${kpi("DIO", fmtDays(r.cy.dio), `${py}: ${fmtDays(r.py.dio)} · bench ${fmtDays(r.bench.dio)}`)}
        ${kpi("DPO", fmtDays(r.cy.dpo), `${py}: ${fmtDays(r.py.dpo)} · bench ${fmtDays(r.bench.dpo)}`)}
        ${kpi("Cash releasable", fmtUsd(r.releasable), r.k !== null ? `${fmtUsd(r.releasable * r.k)}/yr at ${fmtPct(r.k)} (${esc(r.kSource)})` : "by matching the benchmark")}
      </div>

      ${gapChart(r, cy)}

      <div class="grid-2">
        <div class="card">
          <h3>Working-capital days vs. benchmark</h3>
          <div class="table-scroll">
          <table class="fin metrics">
            <thead><tr><th></th><th>${py}</th><th>${cy}</th><th>Benchmark</th><th>Gap (days)</th><th>Cash tied up</th><th>Annual cost</th></tr></thead>
            <tbody>
              <tr><th>DSO<span class="foot">receivables ÷ revenue/365</span></th><td>${fmtDays(r.py.dso)}</td><td>${fmtDays(r.cy.dso)}</td><td>${fmtDays(r.bench.dso)}</td>${gapCells(g.dso)}</tr>
              <tr><th>DIO<span class="foot">inventory ÷ cost/365</span></th><td>${fmtDays(r.py.dio)}</td><td>${fmtDays(r.cy.dio)}</td><td>${fmtDays(r.bench.dio)}</td>${gapCells(g.dio)}</tr>
              <tr><th>DPO<span class="foot">payables ÷ cost/365</span></th><td>${fmtDays(r.py.dpo)}</td><td>${fmtDays(r.cy.dpo)}</td><td>${fmtDays(r.bench.dpo)}</td>${gapCells(g.dpo)}</tr>
              <tr class="strong"><th>Cash conversion cycle<span class="foot">DIO + DSO − DPO</span></th><td>${fmtDays(r.py.ccc)}</td><td>${fmtDays(r.cy.ccc)}</td><td>${fmtDays(r.bench.ccc)}</td><td>${r.cy.ccc !== null && r.bench.ccc !== null ? fmtDays(r.cy.ccc - r.bench.ccc) : "—"}</td><td>${fmtUsd(r.releasable)}</td><td>${r.k !== null ? fmtUsd(r.releasable * r.k) : "—"}</td></tr>
              <tr class="ratio"><th>Deferred revenue days<span class="foot">customer prepayments ÷ revenue/365</span></th><td>${fmtDays(r.py.deferredDays)}</td><td>${fmtDays(r.cy.deferredDays)}</td><td></td><td></td><td></td><td></td></tr>
            </tbody>
          </table>
          </div>
          <p class="hint">"Cash tied up" is what the site would free (positive, red) or already beats the benchmark by (negative, green) at ${cy} revenue of ${fmtUsd(r.cy.revenue)} and cost of ${fmtUsd(r.cy.cost)}. Annual cost = cash × cost of capital.</p>
        </div>

        <div class="card">
          <h3>Credit-policy change</h3>
          ${c ? `
          <table class="fin metrics">
            <thead><tr><th></th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead>
            <tbody>
              <tr><th>Credit sales</th><td>${fmtUsd(c.cur.sales)}</td><td>${fmtUsd(c.neu.sales)}</td><td>${fmtUsd(c.neu.sales - c.cur.sales)}</td></tr>
              <tr><th>DSO (days)</th><td>${fmtDays(c.cur.dso)}</td><td>${fmtDays(c.neu.dso)}</td><td>${fmtDays(c.neu.dso - c.cur.dso)}</td></tr>
              <tr><th>Receivables</th><td>${fmtUsd(c.cur.ar)}</td><td>${fmtUsd(c.neu.ar)}</td><td>${fmtUsd(c.dAR)}</td></tr>
              <tr class="sep"><th>Contribution from sales change<span class="foot">Δ sales × (1 − ${fmtPct(c.v, 1)} variable cost)</span></th><td></td><td></td><td>${fmtUsd(c.contribution)}</td></tr>
              <tr><th>− Cost of carrying receivables<span class="foot">DSO × sales/365 × VC ratio × k</span></th><td>${fmtUsd(c.cur.carrying)}</td><td>${fmtUsd(c.neu.carrying)}</td><td>${c.dCarry === null ? "—" : fmtUsd(-c.dCarry)}</td></tr>
              <tr><th>− Bad debts</th><td>${fmtUsd(c.cur.bad)}</td><td>${fmtUsd(c.neu.bad)}</td><td>${fmtUsd(-c.dBad)}</td></tr>
              <tr><th>− Discounts taken</th><td>${fmtUsd(c.cur.discount)}</td><td>${fmtUsd(c.neu.discount)}</td><td>${fmtUsd(-c.dDiscount)}</td></tr>
              <tr class="strong"><th>Change in pretax profit</th><td></td><td></td><td>${fmtUsd(c.net)}</td></tr>
            </tbody>
          </table>
          <p>${verdict}</p>
          <p class="hint">Receivables also release (or absorb) ${fmtUsd(-c.dAR)} of cash once, when the policy takes effect.</p>
          ` : `<p class="hint">Complete the scenario inputs below.</p>`}
        </div>
      </div>
    `;
  }

  root.addEventListener("input", (e) => {
    const p = e.target.dataset.path;
    if (!p) return;
    setPath(a, p, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    STORE.save(a);
    renderResults();
  });
  root.addEventListener("click", (e) => {
    if (e.target.dataset.action !== "reset") return;
    if (!confirm("Reset the working-capital assumptions and benchmark to their defaults?")) return;
    a = wcDefaults();
    STORE.save(a);
    renderInputs();
    renderResults();
  });
  // Section 1 announces its WACC so this section can value the cash tied up in working capital.
  document.addEventListener("cleancar:wacc", (e) => {
    waccValue = Number.isFinite(e.detail?.wacc) ? e.detail.wacc : null;
    const k = root.querySelector('[data-path="k"]');
    if (k) k.placeholder = waccValue !== null ? (waccValue * 100).toFixed(2) + " (WACC)" : "use WACC";
    renderResults();
  });

  return {
    setData(data) {
      core = coreFigures(data);
      renderInputs();
      renderResults();
    },
  };
}
