// Short-term asset management dashboard section (#3). Assumptions are saved in this browser's localStorage;
// workbook figures are never saved or sent anywhere.

import { analyzeWorkingCapital, coreFigures, wcDefaults } from "./working-capital.js";
import { esc, fmtDays, fmtPct, fmtUsd, kpi, store } from "./format.js";

const STORE = store("cleancar.wc.assumptions.v1", wcDefaults);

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
        <p class="hint">How long cash is tied up in receivables and supplies, against a benchmark, and a credit-policy test</p>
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
