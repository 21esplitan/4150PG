// WACC dashboard section. Assumptions (market inputs) are saved in this browser's localStorage;
// workbook figures are never saved or sent anywhere.

import { computeWacc, defaultAssumptions, exampleAssumptions, fillFromWorkbook } from "./wacc.js";
import { esc, fmtNum, fmtPct, fmtUsd, kpi } from "./format.js";

const STORE_KEY = "cleancar.wacc.assumptions.v2";


function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && saved.comps) return { ...defaultAssumptions(), ...saved };
  } catch (_) { /* ignore */ }
  return defaultAssumptions();
}

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}

export function mountWacc(root) {
  let buildOpen = false; // "How the WACC is built" panel, kept open across re-renders
  let a = load();
  let data = null;
  let workbookChecks = [];

  const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(a));

  function input(path, { unit = "", placeholder = "", cls = "" } = {}) {
    return `<span class="input-wrap ${cls}"><input data-path="${path}" inputmode="decimal" value="${esc(getPath(a, path))}" placeholder="${esc(placeholder)}">${unit ? `<span class="unit">${unit}</span>` : ""}</span>`;
  }
  function source(path) {
    return `<input class="source" data-path="${path}" value="${esc(getPath(a, path))}" placeholder="Source (required for the memo)">`;
  }
  function select(path, options) {
    const cur = getPath(a, path);
    return `<select data-path="${path}">${options.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  }

  function renderInputs() {
    root.querySelector("#wacc-inputs").innerHTML = `
      <div class="card">
        <h3>Market inputs</h3>
        <table class="form-table">
          <tr><th>Risk-free rate</th><td>${input("rf.value", { unit: "%", placeholder: "e.g. 10-yr Treasury" })}</td><td>${source("rf.source")}</td></tr>
          <tr><th>Market risk premium</th><td>${input("mrp.value", { unit: "%" })}</td><td>${source("mrp.source")}</td></tr>
          <tr><th>Size premium</th><td>${input("sizePremium.value", { unit: "%" })}</td><td>${source("sizePremium.source")}</td></tr>
          <tr><th>Company-specific premium</th><td>${input("specificPremium.value", { unit: "%" })}</td><td>${source("specificPremium.source")}</td></tr>
          <tr><th>Site tax rate</th><td>${input("siteTax.value", { unit: "%" })}</td><td>${source("siteTax.source")}</td></tr>
        </table>
      </div>

      <div class="card">
        <h3>Comparable companies (pure-play beta)</h3>
        <p class="hint">Market values in $ millions. Each levered beta is unlevered with that company's own D/E and tax rate (Hamada).</p>
        <div class="table-scroll">
        <table class="comps">
          <thead><tr><th>Use</th><th>Company</th><th>Ticker</th><th>Levered β</th><th>Market equity</th><th>Debt</th><th>Tax rate</th><th>D/E</th><th>Unlevered β</th><th>Source</th><th></th></tr></thead>
          <tbody>
          ${a.comps.map((c, i) => `
            <tr>
              <td><input type="checkbox" data-path="comps.${i}.include"${c.include ? " checked" : ""}></td>
              <td><input data-path="comps.${i}.name" value="${esc(c.name)}"></td>
              <td><input class="short" data-path="comps.${i}.ticker" value="${esc(c.ticker)}"></td>
              <td>${input(`comps.${i}.beta`, { cls: "short" })}</td>
              <td>${input(`comps.${i}.equity`, { unit: "$M" })}</td>
              <td>${input(`comps.${i}.debt`, { unit: "$M" })}</td>
              <td>${input(`comps.${i}.tax`, { unit: "%", cls: "short" })}</td>
              <td class="out" data-out="de-${i}"></td>
              <td class="out" data-out="bu-${i}"></td>
              <td>${source(`comps.${i}.source`)}</td>
              <td><button class="link danger" data-action="remove-comp" data-index="${i}" title="Remove">✕</button></td>
            </tr>`).join("")}
          </tbody>
        </table>
        </div>
        <div class="row-actions">
          <button class="link" data-action="add-comp">+ Add company</button>
          <label>Average with ${select("betaAverage", [["median", "median"], ["mean", "mean"]])}</label>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3>Capital structure (weights)</h3>
          <p>${select("structure.method", [["comps", "Comparable companies' D/E (recommended)"], ["book", "Site book values"], ["custom", "Custom target D/V"]])}</p>
          <p class="${a.structure.method === "custom" ? "" : "hidden"}">Target debt / value ${input("structure.customDV", { unit: "%" })}</p>
          <p class="hint">The site's balance sheet carries allocated company debt and negative book equity, so book weights usually aren't meaningful.</p>
        </div>
        <div class="card">
          <h3>Cost of debt</h3>
          <p>${select("debt.method", [["ytm", "Yield to maturity on comparable debt"], ["implied", "Implied: interest ÷ average debt (workbook)"], ["custom", "Custom rate"]])}</p>
          <div class="${a.debt.method === "ytm" ? "" : "hidden"}">
            <table class="form-table compact">
              <tr><th>Price (per 100 face)</th><td>${input("debt.price")}</td></tr>
              <tr><th>Annual coupon</th><td>${input("debt.coupon", { unit: "%" })}</td></tr>
              <tr><th>Years to maturity</th><td>${input("debt.years", { unit: "yrs" })}</td></tr>
              <tr><th>Payments per year</th><td>${input("debt.freq")}</td></tr>
            </table>
          </div>
          <p class="${a.debt.method === "custom" ? "" : "hidden"}">Pre-tax cost of debt ${input("debt.custom", { unit: "%" })}</p>
          <p>${source("debt.source")}</p>
        </div>
      </div>

      <div class="card">
        <h3>Public company WACC (for comparison)</h3>
        <p>Company ${select("publicFirm.ticker", a.comps.map((c) => [c.ticker, `${c.name} (${c.ticker})`]))}
           &nbsp; Pre-tax cost of debt ${input("publicFirm.rd", { unit: "%", cls: "short" })}</p>
        <p>${source("publicFirm.rdSource")}</p>
        <p class="hint">Uses the company's own levered beta and market-value weights from the table above, so no unlevering is needed.</p>
      </div>
    `;
  }

  function renderResults() {
    const r = computeWacc(a, data);
    const s = r.site;
    // Other sections (working capital) use the site WACC as their cost of capital.
    document.dispatchEvent(new CustomEvent("cleancar:wacc", { detail: { wacc: r.wacc, t: r.inputs.t } }));

    r.comps.forEach((c, i) => {
      const de = root.querySelector(`[data-out="de-${i}"]`);
      const bu = root.querySelector(`[data-out="bu-${i}"]`);
      if (de) de.textContent = c.de === null ? "—" : fmtNum(c.de, 2);
      if (bu) bu.textContent = c.betaU === null ? "—" : fmtNum(c.betaU, 3);
    });

    const unsourced = [];
    const check = (label, v, src) => { if (String(v ?? "").trim() !== "" && (!String(src ?? "").trim() || /EXAMPLE/i.test(src))) unsourced.push(label); };
    check("Risk-free rate", a.rf.value, a.rf.source);
    check("Market risk premium", a.mrp.value, a.mrp.source);
    check("Site tax rate", a.siteTax.value, a.siteTax.source);
    if (Number(a.sizePremium.value)) check("Size premium", a.sizePremium.value, a.sizePremium.source);
    if (Number(a.specificPremium.value)) check("Company-specific premium", a.specificPremium.value, a.specificPremium.source);
    a.comps.forEach((c) => { if (c.include) check(`${c.ticker || c.name} inputs`, c.beta, c.source); });
    if (a.debt.method === "ytm" || a.debt.method === "custom") check("Cost of debt", a.debt.method === "ytm" ? a.debt.price : a.debt.custom, a.debt.source);


    root.querySelector("#wacc-results").innerHTML = `
      ${r.issues.length ? `<div class="notice warn"><strong>To finish the calculation:</strong><ul>${r.issues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${unsourced.length ? `<div class="notice">Needs a source before it goes in the memo: ${unsourced.map(esc).join(", ")}.</div>` : ""}
      ${workbookChecks.length ? `<div class="notice warn"><strong>Filled from the workbook. Check before the memo:</strong><ul>${workbookChecks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}

      <div class="kpis wacc-row">
        <div class="kpi wacc-main">
          <div class="kpi-label">Site WACC</div>
          <div class="kpi-value">${fmtPct(r.wacc)}</div>
          <div class="kpi-sub">This site (private, pure-play)</div>
          <button class="wacc-toggle" data-action="wacc-build" aria-expanded="${buildOpen}" aria-controls="wacc-steps">How the WACC is built</button>
        </div>
        ${kpi("Cost of equity", fmtPct(r.re), `Relevered β ${fmtNum(r.betaL, 3)}`)}
        ${kpi("After-tax cost of debt", fmtPct(r.rdAfterTax), `Pre-tax ${fmtPct(r.rd)}`)}
        ${kpi("Weights", r.wd === null ? "—" : `${fmtPct(r.wd, 1)} / ${fmtPct(r.we, 1)}`, "Debt / Equity")}
        ${r.publicResult && Number.isFinite(r.publicResult.wacc) ? kpi(`${esc(r.publicResult.ticker)} WACC`, fmtPct(r.publicResult.wacc), "Public company, market values") : ""}
      </div>
      <div class="card wacc-steps" id="wacc-steps"${buildOpen ? "" : " hidden"}>
        <h3>How the site WACC is built</h3>
          <ol class="steps">
            <li><strong>Unlever comparable betas (Hamada).</strong> β<sub>U</sub> = β<sub>L</sub> ÷ [1 + (1 − t)·D/E] for ${r.used.length} compan${r.used.length === 1 ? "y" : "ies"}. ${r.avgMethod[0].toUpperCase() + r.avgMethod.slice(1)} β<sub>U</sub> = <b>${fmtNum(r.betaU, 3)}</b>.</li>
            <li><strong>Target capital structure.</strong> ${esc(r.structureNote || "—")}: D/E = <b>${fmtNum(r.de, 3)}</b> → D/V = <b>${fmtPct(r.wd, 1)}</b>, E/V = <b>${fmtPct(r.we, 1)}</b>.</li>
            <li><strong>Relever for the site.</strong> β<sub>L</sub> = ${fmtNum(r.betaU, 3)} × [1 + (1 − ${fmtPct(r.inputs.t, 1)}) × ${fmtNum(r.de, 3)}] = <b>${fmtNum(r.betaL, 3)}</b>.</li>
            <li><strong>Cost of equity (CAPM).</strong> r<sub>E</sub> = ${fmtPct(r.inputs.rf)} + ${fmtNum(r.betaL, 3)} × ${fmtPct(r.inputs.mrp)}${r.inputs.sizeP || r.inputs.specP ? ` + ${fmtPct(r.inputs.sizeP + r.inputs.specP)} premiums` : ""} = <b>${fmtPct(r.re)}</b>.</li>
            <li><strong>Cost of debt.</strong> ${esc(r.rdNote)}: r<sub>D</sub> = <b>${fmtPct(r.rd)}</b>; after tax ${fmtPct(r.rd)} × (1 − ${fmtPct(r.inputs.t, 1)}) = <b>${fmtPct(r.rdAfterTax)}</b>.</li>
            <li><strong>WACC.</strong> ${fmtPct(r.wd, 1)} × ${fmtPct(r.rdAfterTax)} + ${fmtPct(r.we, 1)} × ${fmtPct(r.re)} = <b>${fmtPct(r.wacc)}</b>.</li>
          </ol>
          ${r.publicResult ? `<p class="hint">${esc(r.publicResult.name)}: r<sub>E</sub> = ${fmtPct(r.inputs.rf)} + ${fmtNum(r.publicResult.beta, 2)} × ${fmtPct(r.inputs.mrp)} = ${fmtPct(r.publicResult.re)}; D/V ${fmtPct(r.publicResult.wd, 1)}; r<sub>D</sub> ${fmtPct(r.publicResult.rd)}; tax ${fmtPct(r.publicResult.tax, 1)} → WACC ${fmtPct(r.publicResult.wacc)}.</p>` : ""}
      </div>

        <div class="card">
          <h3>From the workbook</h3>
          ${s ? `
          ${s.warnings.length ? `<div class="notice warn">${s.warnings.map(esc).join("<br>")}</div>` : ""}
          <table class="figures">
            <thead><tr><th></th><th>${esc(data.periods.isPY.split(" ").slice(0, 2).join(" ") || "Prior")}</th><th>${esc(data.periods.isCY.split(" ").slice(0, 2).join(" ") || "Current")}</th></tr></thead>
            <tbody>
              <tr><th>Revenue (total income)</th><td>${fmtUsd(s.revenue.py)}</td><td>${fmtUsd(s.revenue.cy)}</td></tr>
              <tr><th>EBITDA</th><td>${fmtUsd(s.ebitda.py)}</td><td>${fmtUsd(s.ebitda.cy)}</td></tr>
              <tr><th>EBIT</th><td>${fmtUsd(s.ebit.py)}</td><td>${fmtUsd(s.ebit.cy)}</td></tr>
              <tr><th>Interest expense<span class="foot">excl. loss on debt extinguishment</span></th><td>${fmtUsd(s.interest.py)}</td><td>${fmtUsd(s.interest.cy)}</td></tr>
              <tr><th>Income tax</th><td>${fmtUsd(s.incomeTax.py)}</td><td>${fmtUsd(s.incomeTax.cy)}</td></tr>
              <tr><th>Net income</th><td>${fmtUsd(s.netIncome.py)}</td><td>${fmtUsd(s.netIncome.cy)}</td></tr>
              <tr class="sep"><th>Notes payable &amp; LT debt (year-end)</th><td>${fmtUsd(s.debt.py)}</td><td>${fmtUsd(s.debt.cy)}</td></tr>
              <tr><th>Total equity (book)</th><td>${fmtUsd(s.equity.py)}</td><td>${fmtUsd(s.equity.cy)}</td></tr>
            </tbody>
          </table>
          <table class="figures">
            <tbody>
              <tr><th>Implied cost of debt (interest ÷ avg debt)</th><td>${fmtPct(s.impliedRd)}</td></tr>
              <tr><th>Interest coverage (EBIT ÷ interest)</th><td>${s.coverage === null ? "—" : fmtNum(s.coverage, 2) + "×"}</td></tr>
              <tr><th>Book debt / (debt + equity)</th><td>${s.bookDV === null ? "n/m" : fmtPct(s.bookDV, 1)}</td></tr>
            </tbody>
          </table>
          <p class="hint">Income tax is about $0: the site's entities are pass-through LLCs. Explain your tax-rate choice in the memo.</p>
          ` : `<p class="hint">Upload the site workbook to pull interest, debt and equity figures.</p>`}
        </div>
    `;
  }

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Cost of Capital</h2>
      </div>
      <div class="section-actions">
        <button class="secondary" data-action="workbook" disabled title="Upload the site workbook first">Fill from workbook</button>
      </div>
    </div>
    <div id="wacc-results"></div>
    <details class="assumptions-panel"><summary>Edit assumptions</summary>
      <div class="panel-actions">
        <button class="secondary" data-action="example">Fill example values</button>
        <button class="secondary" data-action="reset">Reset to sourced defaults</button>
      </div>
      <div id="wacc-inputs"></div>
    </details>
  `;

  root.addEventListener("input", (e) => {
    const path = e.target.dataset.path;
    if (!path) return;
    setPath(a, path, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    save();
    if (e.target.tagName === "SELECT") renderInputs();
    renderResults();
  });
  // Ticker edits change the public-company dropdown; redraw once the user leaves the field.
  root.addEventListener("change", (e) => {
    if ((e.target.dataset.path || "").endsWith(".ticker")) renderInputs();
  });
  root.addEventListener("click", (e) => {
    const action = e.target.dataset.action;
    if (!action) return;
    if (action === "wacc-build") {
      buildOpen = !buildOpen;
      e.target.setAttribute("aria-expanded", String(buildOpen));
      root.querySelector("#wacc-steps").hidden = !buildOpen;
      return;
    }
    if (action === "add-comp") a.comps.push({ name: "", ticker: "", beta: "", equity: "", debt: "", tax: "", include: true, source: "" });
    if (action === "remove-comp") a.comps.splice(Number(e.target.dataset.index), 1);
    if (action === "workbook") {
      const f = fillFromWorkbook(a, data);
      if (!f) return;
      if (!confirm("Fill these inputs from the uploaded workbook?\n\n• " + f.changes.join("\n• ") +
        "\n\nEach gets a source note. Your market inputs and comparable companies are not changed.")) return;
      a = f.a;
      workbookChecks = f.checks;
    }
    if (action === "example") {
      if (!confirm("Replace the current inputs with clearly-labeled EXAMPLE values for testing?")) return;
      a = exampleAssumptions();
      workbookChecks = [];
    }
    if (action === "reset") {
      if (!confirm("Replace your WACC inputs with the sourced market defaults (Dec 2026)? Site tax rate (0%) and cost of debt (8.76%) are the team defaults.")) return;
      a = defaultAssumptions();
      workbookChecks = [];
    }
    save();
    renderInputs();
    renderResults();
  });

  renderInputs();
  renderResults();

  return {
    setData(d) {
      data = d;
      workbookChecks = [];
      const b = root.querySelector('[data-action="workbook"]');
      if (b) { b.disabled = !d; b.title = d ? "Fill the site tax rate and cost of debt from the uploaded workbook" : "Upload the site workbook first"; }
      renderResults();
    },
  };
}
