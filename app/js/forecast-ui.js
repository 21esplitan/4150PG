// Forecast dashboard section (#2). Assumptions the user changes are saved in this browser's localStorage;
// workbook figures are never saved or sent anywhere.

import { coreFigures, forecastDefaults, historicalRatios, runForecast, CAPEX_SOURCE } from "./forecast.js";
import { compareChart, loadSelection, saveSelection, toggleLine, presetSelection } from "./compare-chart.js";
import { esc, fmtAcct, fmtPct, fmtShort, fmtUsd, kpi, store } from "./format.js";

const STORE = store("cleancar.forecast.assumptions.v2", () => ({}));

// [key, label, unit, hint]
const GROUPS = [
  ["Growth", [
    ["years", "Years to forecast", "yrs", "1 to 5"],
    ["memberGrowth", "Unlimited member growth", "%/yr", "default = car-count growth; members grew faster last year"],
    ["memberPriceGrowth", "Price per member growth", "%/yr", "revenue per member per month"],
    ["singleWashGrowth", "Single wash revenue growth", "%/yr", "default flat; members are absorbing single washes"],
    ["otherRevAdd", "Fleet, prepaid & other revenue added each year", "$/yr", "grows by this dollar amount every year"],
  ]],
  ["Income statement (% of revenue unless noted)", [
    ["cosPct", "Cost of sales", "%", ""],
    ["opexPct", "Operating expenses", "%", ""],
    ["gaPct", "General & administrative", "%", "includes allocated overhead"],
    ["otherNet", "Other income / (expense)", "$/yr", "excl. interest & depreciation; past amounts were one-time"],
    ["depRate", "Depreciation", "% of beg. gross PP&E", ""],
    ["interestRate", "Interest rate on debt", "%", "applied to beginning debt incl. prior EFN debt"],
    ["taxRate", "Income tax rate", "% of pretax", "default = the Cost of Capital tab's rate"],
    ["payout", "Owner distributions", "% of net income", "only when net income is positive"],
  ]],
  ["Balance sheet (% of revenue unless noted)", [
    ["capexPct", "Capital expenditures", "% of revenue", "default 5%: maintenance level (hover for source)"],
    ["repayment", "Scheduled debt principal", "$/yr", "default = last year's paydown"],
    ["cashPct", "Operating cash", "%", ""],
    ["arPct", "Accounts receivable", "%", ""],
    ["invPct", "Inventory & supplies", "%", ""],
    ["prepaidPct", "Prepaids & deposits", "%", ""],
    ["apPct", "Accounts payable", "%", ""],
    ["ccPct", "Credit cards payable", "%", ""],
    ["accruedPct", "Accrued liabilities", "%", ""],
    ["deferredPct", "Deferred revenue", "%", "prepaid washes, passes, gift cards"],
  ]],
];

// Bar chart: total outside money the site needs by the end of each forecast year (cumulative EFN),
// with the free cash flow of each year as a second bar so the two can be read together.
function fundingChart(r) {
  const yrs = r.forecast;
  if (!yrs.length) return "";
  const W = 560, H = 230, m = { l: 56, r: 12, t: 14, b: 30 };
  const series = [
    { name: "Outside funding needed, total", cls: "s1", vals: yrs.map((y) => y.efnCum) },
    { name: "Free cash flow that year", cls: "s2", vals: yrs.map((y) => y.fcf.fcf) },
  ];
  const all = series.flatMap((s) => s.vals).filter(Number.isFinite);
  const hi = Math.max(0, ...all), lo = Math.min(0, ...all);
  const span = (hi - lo) || 1;
  const pad = span * 0.08;
  const top = hi + (hi > 0 ? pad : 0), bot = lo - (lo < 0 ? pad : 0);
  const y = (v) => m.t + ((top - v) / (top - bot)) * (H - m.t - m.b);
  const ticks = [0, 1, 2, 3, 4].map((i) => bot + ((top - bot) * i) / 4);
  const gw = (W - m.l - m.r) / yrs.length, bw = Math.min(54, gw / 2.6);
  const label = (v) => esc(fmtShort(v));
  const bars = yrs.map((yr, i) => {
    const cx = m.l + gw * i + gw / 2;
    return series.map((s, k) => {
      const v = s.vals[i], x = cx + (k === 0 ? -bw - 2 : 2);
      const y0 = y(0), y1 = y(v);
      const ty = v >= 0 ? y1 - 5 : y1 + 13;
      return `<rect class="bar ${s.cls}" x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y1 - y0)).toFixed(1)}" rx="3"><title>${esc(yr.label)}: ${esc(s.name)} ${esc(fmtUsd(v))}</title></rect>
        <text class="bar-label" x="${(x + bw / 2).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle">${label(v)}</text>`;
    }).join("") + `<text class="tick" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(yr.label)}</text>`;
  }).join("");
  const grid = ticks.map((v) => `<line class="grid${Math.abs(v) < (top - bot) / 1000 ? " zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="tick" x="${m.l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${label(v)}</text>`).join("");
  return `
    <figure class="chart charts fund-chart">
      <figcaption><span class="chart-title">How much outside money the site needs</span>
        <span class="legend">${series.map((s) => `<span><i class="${s.cls}"></i>${esc(s.name)}</span>`).join("")}</span>
      </figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Outside funding needed and free cash flow by forecast year">${grid}${bars}</svg>
      <details class="chart-table"><summary>Show data table</summary>
        <table class="fin metrics"><thead><tr><th>Year</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join("")}</tr></thead>
        <tbody>${yrs.map((yr, i) => `<tr><th>${esc(yr.label)}</th>${series.map((s) => `<td>${esc(fmtUsd(s.vals[i]))}</td>`).join("")}</tr>`).join("")}</tbody></table>
      </details>
    </figure>`;
}

export function mountForecast(root) {
  let a = STORE.load();
  let core = null;
  let waccTax = null; // tax rate from the Cost of Capital tab (decimal)
  const fopts = () => ({ taxRate: waccTax });

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Cash &amp; Funding Forecast</h2>
      </div>
      <div class="section-actions">
        <button class="secondary" data-action="reset">Reset to workbook ratios</button>
      </div>
    </div>
    <div id="fc-results"><p class="hint card">Upload the site workbook to build the forecast.</p></div>
    <details class="assumptions-panel"><summary>Edit assumptions</summary><div id="fc-inputs"></div></details>
  `;

  function renderInputs() {
    const box = root.querySelector("#fc-inputs");
    if (!core) { box.innerHTML = ""; return; }
    const d = forecastDefaults(core, fopts());
    const h = historicalRatios(core).cy;
    const cyLabel = core.years.cy ? `FY${core.years.cy}` : "CY";
    const ref = (k) => {
      if (k === "otherNet") return fmtUsd(core.is.cy.otherNet);
      if (k === "repayment") return fmtUsd(h.repayment);
      if (k === "otherRevAdd") return h.otherRevAdd === null || h.otherRevAdd === undefined ? "" : fmtUsd(h.otherRevAdd);
      if (k === "years" || h[k] === undefined || h[k] === null) return "";
      return fmtPct(h[k]);
    };
    const field = ([k, label, unit, hint]) => {
      const shown = (x) => (x !== "" && Number.isFinite(Number(x)) ? String(Math.round(Number(x) * 100) / 100) : x);
      const typed = a[k] !== undefined && a[k] !== "";
      const held = !typed && d.held.includes(k);
      const v = typed ? a[k] : held ? "" : shown(d[k]);
      const changed = typed && shown(a[k]) !== shown(d[k]);
      const foot = held ? `negative balance in ${cyLabel}: held at that balance; enter a rate to grow it with revenue` : k === "taxRate" && waccTax !== null ? "from the Cost of Capital tab" : hint;
      return `<tr${changed ? ' class="changed"' : ""}${k === "capexPct" ? ` title="${esc(CAPEX_SOURCE)}"` : ""}>
        <th>${esc(label)}${foot ? `<span class="foot">${esc(foot)}</span>` : ""}</th>
        <td><span class="input-wrap"><input data-key="${k}" inputmode="decimal" value="${esc(v)}"${held ? ' placeholder="held"' : ""}><span class="unit">${esc(unit)}</span></span></td>
        <td class="ref">${ref(k) ? `${cyLabel}: ${ref(k)}` : ""}</td>
      </tr>`;
    };
    box.innerHTML = `
      <div class="grid-3">
        ${GROUPS.map(([title, rows]) => `
          <div class="card">
            <h3>${esc(title)}</h3>
            <table class="form-table assumptions">${rows.map(field).join("")}</table>
            ${title.startsWith("Balance") ? `
              <p>EFN plug: <select data-key="plug">
                <option value="debt"${(a.plug || d.plug) === "debt" ? " selected" : ""}>New debt (line of credit)</option>
                <option value="equity"${(a.plug || d.plug) === "equity" ? " selected" : ""}>Home-office / owner funding</option>
              </select></p>` : ""}
          </div>`).join("")}
      </div>
      <p class="hint">Defaults come from the most recent year in the uploaded workbook. Highlighted rows were changed by you.</p>
    `;
  }

  function table(title, cols, rows, { note = "" } = {}) {
    return `
      <div class="card">
        <h3>${esc(title)}</h3>
        <div class="table-scroll">
          <table class="fin">
            <thead><tr><th></th>${cols.map((c) => `<th class="${c.forecast ? "fc" : ""}">${esc(c.label)}${c.forecast ? "" : '<span class="foot">actual</span>'}</th>`).join("")}</tr></thead>
            <tbody>
              ${rows.map(([label, f, cls = ""]) => cls === "head"
                ? `<tr class="head"><th colspan="${cols.length + 1}">${label}</th></tr>`
                : `<tr class="${cls}"><th>${label}</th>${cols.map((c) => { const v = f(c); return `<td class="${c.forecast ? "fc" : ""}">${v === undefined ? "" : typeof v === "string" ? v : fmtAcct(v)}</td>`; }).join("")}</tr>`).join("")}
            </tbody>
          </table>
        </div>
        ${note ? `<p class="hint">${note}</p>` : ""}
      </div>`;
  }

  let cmpSel = loadSelection();

  function renderResults() {
    const box = root.querySelector("#fc-results");
    if (!core) return;
    const r = runForecast(core, a, fopts());
    document.dispatchEvent(new CustomEvent("cleancar:forecast", { detail: { result: r } }));
    const f1 = r.forecast[0], fl = r.forecast[r.forecast.length - 1];
    const yr = (x) => x.label.replace(/F$/, ""); // "FY2027F" -> "FY2027" in headings
    const cols = [...r.actual.map((x) => ({ ...x, forecast: false })), ...r.forecast.map((x) => ({ ...x, forecast: true }))];
    const isc = (k) => (c) => c.is[k];
    const bsc = (k) => (c) => c.bs[k];
    const cfc = (fn) => (c) => (c.cf ? fn(c.cf) : undefined);
    const efnLabel = r.plug === "debt" ? "EFN plug: new debt" : "EFN plug: owner funding";

    const allTie = r.forecast.every((y) => y.cf.ties) && (!r.actual[1].cf || r.actual[1].cf.ties);
    const balances = r.forecast.every((y) => Math.abs(y.bs.ta - y.bs.tle) < 1);

    box.innerHTML = `
      ${core.warnings.length ? `<div class="notice warn">${core.warnings.map(esc).join("<br>")}</div>` : ""}
      ${r.issues.length ? `<div class="notice warn">${r.issues.map(esc).join("<br>")}</div>` : ""}
      ${r.notes.length ? `<div class="notice">${r.notes.map(esc).join("<br>")}</div>` : ""}
      <div class="kpis">
        ${kpi(`${esc(yr(f1))} outside funding needed`, fmtShort(f1.efnNew), f1.efnNew >= 0 ? "new money from a lender or head office (EFN)" : "surplus funds")}
        ${kpi(`Total by ${esc(yr(fl))}`, fmtShort(fl.efnCum), `over ${r.years} year${r.years > 1 ? "s" : ""}`)}
        ${kpi(`${esc(yr(f1))} revenue`, fmtShort(f1.is.revenue), `${fmtPct(r.growth, 1)} growth`)}
        ${kpi(`${esc(yr(f1))} net income`, fmtShort(f1.is.netIncome), `operating profit (EBIT) ${fmtShort(f1.is.ebit)}`)}
        ${kpi(`${esc(yr(f1))} free cash flow`, fmtShort(f1.fcf.fcf), "after capital spending and working capital")}
      </div>
      ${fundingChart(r)}
      ${compareChart(r, cmpSel)}
      <p class="checks">
        <span class="${balances ? "pass" : "fail"}">${balances ? "✓" : "✗"} Balance sheets balance</span>
        <span class="${allTie ? "pass" : "fail"}">${allTie ? "✓" : "✗"} Cash flow statement ties to the change in cash</span>
      </p>

      ${table("Income statement", cols, [
        ["Revenue", isc("revenue"), "strong"],
        ["&nbsp;&nbsp;Unlimited member revenue (members × price × 12)", isc("memberRevenue")],
        ["&nbsp;&nbsp;Single washes", isc("singleRevenue")],
        ["&nbsp;&nbsp;Fleet, prepaid &amp; other revenue", isc("fleetOtherRevenue")],
        ["Cost of sales", isc("cos")],
        ["Gross profit", isc("grossProfit"), "sub"],
        ["Operating expenses", isc("opex")],
        ["4-wall operating income", isc("fourWall"), "sub"],
        ["General &amp; administrative", isc("ga")],
        ["Other income / (expense)", isc("otherNet")],
        ["Depreciation", isc("dep")],
        ["EBIT", isc("ebit"), "sub"],
        ["Interest expense", isc("interest")],
        ["Pretax income", isc("pretax"), "sub"],
        ["Income tax", isc("tax")],
        ["Net income", isc("netIncome"), "strong"],
        ["Revenue growth", (c) => (c.forecast ? fmtPct(c.growth, 1) : c === cols[1] && cols[0].is.revenue ? fmtPct(c.is.revenue / cols[0].is.revenue - 1, 1) : ""), "ratio"],
        ["Net margin", (c) => fmtPct(c.is.revenue ? c.is.netIncome / c.is.revenue : null, 1), "ratio"],
      ])}

      ${table("Balance sheet", cols, [
        ["Assets", null, "head"],
        ["Cash", bsc("cash")],
        ["Accounts receivable", bsc("ar")],
        ["Inventory &amp; supplies", bsc("inventory")],
        ["Prepaids &amp; other current", (c) => c.bs.prepaid + c.bs.otherCA],
        ["Total current assets", bsc("tca"), "sub"],
        ["Net property &amp; equipment", bsc("netPPE")],
        ["Other assets", bsc("otherAssets")],
        ["Total assets", bsc("ta"), "strong"],
        ["Liabilities &amp; equity", null, "head"],
        ["Accounts payable", bsc("ap")],
        ["Credit cards payable", bsc("cc")],
        ["Accrued &amp; other liabilities", (c) => c.bs.accrued + c.bs.otherLiab],
        ["Deferred revenue", bsc("deferred")],
        ["Operating lease liabilities", bsc("leases")],
        ["Notes payable &amp; long-term debt", bsc("debt")],
        [efnLabel + (r.plug === "debt" ? "" : " (in equity)"), (c) => (c.forecast ? c.bs.efnDebt + c.bs.efnEquity : 0), "plug"],
        ["Total liabilities", bsc("tl"), "sub"],
        ["Owners' capital &amp; home-office funding", (c) => c.bs.owners + c.bs.home + c.bs.otherEq],
        ["Retained earnings", bsc("re")],
        ["Total equity", bsc("te"), "sub"],
        ["Total liabilities &amp; equity", bsc("tle"), "strong"],
      ], { note: `EFN is the cumulative amount needed to balance the balance sheet; the new amount each year is shown in the cash flow statement. ${r.plug === "debt" ? "Interest is charged on prior years' EFN debt." : "Owner funding carries no interest."}` })}

      ${table("Cash flow statement (indirect method, derived)", cols.slice(1), [
        ["Operating activities", null, "head"],
        ["Net income", cfc((c) => c.cfoItems.netIncome)],
        ["Depreciation", cfc((c) => c.cfoItems.depreciation)],
        ["(Increase) in receivables", cfc((c) => c.cfoItems.receivables)],
        ["(Increase) in inventory", cfc((c) => c.cfoItems.inventory)],
        ["(Increase) in prepaids &amp; other", cfc((c) => c.cfoItems.prepaid)],
        ["Increase in payables", cfc((c) => c.cfoItems.payables)],
        ["Increase in accrued &amp; other liabilities", cfc((c) => c.cfoItems.accrued)],
        ["Increase in deferred revenue", cfc((c) => c.cfoItems.deferred)],
        ["Cash from operations", cfc((c) => c.cfo), "sub"],
        ["Investing activities", null, "head"],
        ["Capital expenditures<span class='foot'>actual = net of disposals</span>", cfc((c) => c.cfiItems.capex)],
        ["Other assets", cfc((c) => c.cfiItems.otherAssets)],
        ["Cash from investing", cfc((c) => c.cfi), "sub"],
        ["Financing activities", null, "head"],
        ["Debt borrowed / (repaid)", cfc((c) => c.cffItems.debt)],
        ["External funds needed (EFN)", cfc((c) => c.cffItems.efn), "plug"],
        ["Lease liabilities", cfc((c) => c.cffItems.leases)],
        ["Owner &amp; home-office funding", cfc((c) => c.cffItems.ownerFunding)],
        ["Distributions &amp; other equity", cfc((c) => c.cffItems.distributions)],
        ["Cash from financing", cfc((c) => c.cff), "sub"],
        ["Net change in cash", cfc((c) => c.net), "strong"],
        ["Change in cash on balance sheet", cfc((c) => c.dCash), "ratio"],
      ], { note: "Every line comes from the income statement and the change in a balance-sheet line, so the statement must equal the change in cash." })}

      ${table("Free cash flow", cols.slice(1), [
        ["EBIT × (1 − tax rate)", (c) => c.fcf.nopat],
        ["+ Depreciation", (c) => c.fcf.dep],
        ["− Capital expenditures", (c) => -c.fcf.capex],
        ["− Increase in net operating working capital", (c) => -c.fcf.dNowc],
        ["Free cash flow", (c) => c.fcf.fcf, "strong"],
      ], { note: "Net operating working capital = cash + receivables + inventory + prepaids − payables − credit cards − accruals − deferred revenue." })}
    `;
  }

  root.addEventListener("input", (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    a[k] = e.target.value;
    e.target.closest("tr")?.classList.add("changed");
    STORE.save(a);
    renderResults();
  });
  root.addEventListener("change", (e) => {
    const k = e.target.dataset.cmp;
    if (!k) return;
    cmpSel = toggleLine(cmpSel, k, e.target.checked);
    saveSelection(cmpSel);
    renderResults();
  });
  root.addEventListener("click", (e) => {
    if (e.target.dataset.cmpPreset || e.target.dataset.cmpClear) {
      cmpSel = e.target.dataset.cmpPreset ? presetSelection() : [];
      saveSelection(cmpSel);
      renderResults();
      return;
    }
    if (e.target.dataset.action !== "reset") return;
    if (!confirm("Reset every forecast assumption to the ratios in the uploaded workbook?")) return;
    a = {};
    STORE.save(a);
    renderInputs();
    renderResults();
  });

  // The Cost of Capital tab announces its tax rate; the forecast uses it unless one is typed here.
  document.addEventListener("cleancar:wacc", (e) => {
    const t = e.detail?.t;
    const next = Number.isFinite(t) ? t : null;
    if (next === waccTax) return;
    waccTax = next;
    if (core) { renderInputs(); renderResults(); }
  });

  return {
    setData(data) {
      core = coreFigures(data);
      renderInputs();
      renderResults();
    },
  };
}
