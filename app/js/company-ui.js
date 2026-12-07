// Site vs. company tab. The company-wide workbook is uploaded here and, like the site file, is read
// only in this browser tab: never stored, never sent anywhere. Only the comparison settings (which
// years, number of locations) are remembered.

import { readWorkbook } from "./xlsx-reader.js";
import { extractCompany, compareSiteCompany } from "./company.js";
import { esc, fmtPct, fmtUsd, fmtNum, fmtShort, store } from "./format.js";

const settings = store("cleancar.compare.v1", () => ({ locations: "30", siteKey: "", coYear: "" }));
const STATUS = {
  good: { icon: "▲", text: "Better" }, watch: { icon: "●", text: "In line" },
  concern: { icon: "▼", text: "Behind" }, info: { icon: "–", text: "Context" }, na: { icon: "–", text: "n/a" },
};

function fmt(v, kind) {
  if (kind === "pct") return fmtPct(v, 1);
  if (kind === "x") return v === null ? "—" : fmtNum(v, 2) + "×";
  if (kind === "days") return v === null ? "—" : fmtNum(v, 1);
  return fmtUsd(v);
}
function fmtGap(v, kind) {
  if (v === null || !Number.isFinite(v)) return "—";
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  if (kind === "pct") return sign + Math.abs(v * 100).toFixed(1) + " pts";
  if (kind === "x") return sign + Math.abs(v).toFixed(2) + "×";
  if (kind === "days") return sign + Math.abs(v).toFixed(1) + " days";
  return sign + fmtUsd(Math.abs(v));
}

// Dumbbell chart: site vs. company for every percentage measure. One axis (percent of revenue or %).
// compact: a narrower chart with short row names, for a half-width card on the Overview.
export function dumbbell(metrics, { keys = null, names = {}, compact = false, title = "Site vs. company, % measures", note = "Hover a row for its values. The table below has every measure, including the ones not in percent." } = {}) {
  const rows = (keys ? keys.map((k) => metrics.find((m) => m.key === k)).filter(Boolean) : metrics)
    .filter((m) => m.fmt === "pct" && Number.isFinite(m.site) && Number.isFinite(m.company));
  if (!rows.length) return "";
  const W = compact ? 420 : 680, rowH = compact ? 38 : 30, m = compact ? { l: 110, r: 16, t: 20, b: 26 } : { l: 230, r: 24, t: 26, b: 26 };
  const H = m.t + m.b + rows.length * rowH;
  const vals = rows.flatMap((r) => [r.site, r.company]);
  const lo = Math.min(0, Math.floor(Math.min(...vals) * 10) / 10), hi = Math.max(0.1, Math.ceil(Math.max(...vals) * 10) / 10);
  const x = (v) => m.l + ((v - lo) / (hi - lo)) * (W - m.l - m.r);
  const ticks = [];
  const step = (hi - lo) > 0.6 ? 0.2 : 0.1;
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
  return `
    <figure class="chart dumbbell${compact ? " compact" : ""}" aria-label="Site vs. company, percent measures">
      <figcaption><span class="chart-title">${esc(title)}</span>
        <span class="legend"><span><i class="s1"></i>This site</span><span><i class="s2"></i>Company</span></span>
      </figcaption>
      <div class="chart-box">
        <svg viewBox="0 0 ${W} ${H}" role="img">
          ${ticks.map((t) => `<line class="grid${t === 0 ? " zero" : ""}" x1="${x(t)}" x2="${x(t)}" y1="${m.t - 6}" y2="${H - m.b}"/><text class="tick" x="${x(t)}" y="${H - 8}" text-anchor="middle">${Math.round(t * 100)}%</text>`).join("")}
          ${rows.map((r, i) => {
            const y = m.t + i * rowH + rowH / 2;
            return `<g class="row">
              <title>${esc(r.label)}: site ${fmtPct(r.site, 1)}, company ${fmtPct(r.company, 1)} (${STATUS[r.status].text.toLowerCase()})</title>
              <rect class="hit" x="0" y="${y - rowH / 2}" width="${W}" height="${rowH}" fill="transparent"/>
              <text class="row-label" x="${m.l - 12}" y="${y + 4}" text-anchor="end">${esc(names[r.key] || r.label)}</text>
              <line class="link" x1="${x(r.site)}" x2="${x(r.company)}" y1="${y}" y2="${y}"/>
              <circle class="dot s2" cx="${x(r.company)}" cy="${y}" r="6"/>
              <circle class="dot s1" cx="${x(r.site)}" cy="${y}" r="6"/>
            </g>`;
          }).join("")}
        </svg>
      </div>
      ${note ? `<p class="hint">${esc(note)}</p>` : ""}
    </figure>`;
}

export function mountCompare(root) {
  let site = null, company = null, companyFile = "";
  let opts = settings.load();

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Site vs. Company</h2>
      </div>
      <div class="section-actions"><button class="secondary" data-action="print">Print / save as PDF</button></div>
    </div>
    <section class="card co-upload">
      <label class="file-button secondary-file">
        <input type="file" id="co-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
        <span id="co-file-label">Choose company-wide workbook (.xlsx)</span>
      </label>
      <span class="hint co-help">The consolidated statements for all locations. Any layout with an "Account" header row and one column per year.</span>
      <p class="privacy co-help">🔒 Read only in this browser, like the site file. Never uploaded, stored, or sent anywhere.</p>
      <p id="co-status" class="status"></p>
      <div id="co-match"></div>
    </section>
    <div id="co-body"></div>`;

  const body = root.querySelector("#co-body");
  const status = root.querySelector("#co-status");
  const match = root.querySelector("#co-match");

  root.querySelector("#co-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    status.className = "status";
    status.textContent = "Reading " + file.name + " on this device…";
    try {
      company = extractCompany(await readWorkbook(file));
      companyFile = file.name;
      status.className = "status ok";
      status.textContent = `Loaded: ${company.title} (${file.name}), years ${company.years.join(", ")}. Data stays in this browser tab.`;
      root.querySelector("#co-file-label").textContent = "Replace company file";
      root.querySelector(".co-upload").classList.add("done");
    } catch (ex) {
      console.error(ex);
      company = null;
      status.className = "status error";
      status.textContent = ex.message || String(ex);
    }
    draw();
  });

  root.addEventListener("change", (e) => {
    const k = e.target.dataset.opt;
    if (!k) return;
    opts = { ...opts, [k]: e.target.value };
    settings.save(opts);
    draw();
  });
  root.addEventListener("click", (e) => { if (e.target.dataset.action === "print") window.print(); });

  function draw() {
    match.innerHTML = "";
    if (!site || !company) {
      document.dispatchEvent(new CustomEvent("cleancar:compare", { detail: { result: null } }));
      body.innerHTML = `<div class="card empty-state">
        <p><strong>${!site ? "Upload the site workbook at the top of the page" : ""}${!site && !company ? " and " : ""}${!company ? (site ? "Upload the company-wide workbook above" : "the company-wide workbook above") : ""}.</strong></p>
        <p class="hint">You'll get a side-by-side scorecard (margins, labor, overhead, membership share, growth, leverage) with the dollar value of each gap if this site ran at the company's rate.</p></div>`;
      return;
    }
    let r;
    try {
      r = compareSiteCompany(site, company, opts);
    } catch (ex) {
      console.error(ex);
      body.innerHTML = `<div class="notice warn">${esc(ex.message || String(ex))}</div>`;
      return;
    }
    // The executive summary listens for this.
    document.dispatchEvent(new CustomEvent("cleancar:compare", { detail: { result: r } }));
    const yearOpt = (k) => `<option value="${k}"${r.siteKey === k ? " selected" : ""}>FY${r.siteYears[k]}</option>`;
    const groups = [...new Set(r.metrics.map((m) => m.group))];
    body.innerHTML = `
      <div class="card controls">
        <label>Site year <select data-opt="siteKey">${yearOpt("py")}${yearOpt("cy")}</select></label>
        <label>Company year <select data-opt="coYear">${r.coYears.map((y) => `<option${y === r.coYear ? " selected" : ""}>${y}</option>`).join("")}</select></label>
        <label>Locations open all year <input data-opt="locations" type="number" min="1" step="1" value="${esc(opts.locations ?? r.locations)}"></label>
        <details class="rec-more"><summary>Details</summary><p class="hint">${esc(r.periodNote)}${r.overlap < 12 ? " Ratios are compared, so the offset matters less than it would for dollars." : ""} Count only locations open the whole company year; sites that opened during the year pull the per-location average down.</p></details>
      </div>

      <div class="card verdict"><p>${r.verdict.map(boldFigures).join(" ")}</p></div>

      <div class="kpis">
        <div class="kpi"><div class="kpi-label">Site revenue</div><div class="kpi-value">${fmtShort(r.site.revenue)}</div><div class="kpi-sub">FY${r.siteYear}</div></div>
        <div class="kpi"><div class="kpi-label">Company revenue per location</div><div class="kpi-value">${fmtShort(r.perLocation)}</div><div class="kpi-sub">${fmtShort(r.company.revenue)} ÷ ${r.locations} locations, ${r.coYear}</div></div>
        <div class="kpi"><div class="kpi-label">Site share of company revenue</div><div class="kpi-value">${fmtPct(r.revShare, 1)}</div><div class="kpi-sub">Average site: ${fmtPct(1 / r.locations, 1)}${r.carShare !== null ? ` · share of company cars: ${fmtPct(r.carShare, 1)}` : ""}</div></div>
        <div class="kpi"><div class="kpi-label">Biggest gap</div><div class="kpi-value">${r.gaps.length ? fmtShort(r.gaps[0].impact) : "—"}</div><div class="kpi-sub">${r.gaps.length ? esc(r.gaps[0].label) + " a year, at the company's rate" : "No cost or margin gaps behind the company"}</div></div>
      </div>

      <div class="charts compare-chart">${dumbbell(r.metrics, {
        // Revenue-based measures only, so the axis stays readable; net margin and leverage are in the table.
        keys: ["fourWallMargin", "laborPct", "chemPct", "opexPct", "gaPct", "opEbitdaMargin", "memberShare", "growth"],
        title: "Site vs. company, % of revenue",
      })}</div>

      <div class="card">
        <h3>Scorecard</h3>
        <table class="fin metrics compare">
          <thead><tr><th>Measure</th><th>This site<div class="foot">FY${r.siteYear}</div></th><th>Company<div class="foot">${r.coYear}</div></th><th>Gap</th><th>Status</th><th>If the site matched the company<div class="foot">$ a year</div></th></tr></thead>
          <tbody>
            ${groups.map((g) => `<tr class="head"><th colspan="6">${esc(g)}</th></tr>` + r.metrics.filter((m) => m.group === g).map((m) => `
              <tr title="${esc(m.why)}">
                <th>${esc(m.label)}${m.why ? `<details class="rec-more why"><summary>Details</summary><p>${esc(m.why)}</p></details>` : ""}</th>
                <td>${fmt(m.site, m.fmt)}</td><td>${fmt(m.company, m.fmt)}</td><td>${fmtGap(m.gap, m.fmt)}</td>
                <td><span class="badge ${m.status}"><span aria-hidden="true">${STATUS[m.status].icon}</span> ${STATUS[m.status].text}</span></td>
                <td>${m.impact === null ? "" : m.impact > 0 ? `<strong>+${fmtUsd(m.impact)}</strong>` : fmtUsd(m.impact)}</td>
              </tr>`).join("")).join("")}
          </tbody>
        </table>
        <p class="hint">Gap = site − company. "If the site matched the company" = the gap × the site's revenue: positive means the site would gain that much a year at the company's rate; negative means the site already does better by that much.</p>
      </div>

        <div class="card">
          <h3>Common categories ($)</h3>
          <table class="fin metrics">
            <thead><tr><th></th><th>This site<div class="foot">FY${r.siteYear}</div></th><th>Company<div class="foot">${r.coYear}</div></th></tr></thead>
            <tbody>
              ${[["Revenue", "revenue"], ["Site labor", "labor"], ["Chemicals & supplies", "chem"], ["Cost of sales (total)", "cogs"], ["Site operating costs", "opex"],
                 ["4-wall income", "fourWall", "sub"], ["Overhead (G&A)", "ga"], ["Operating EBITDA", "opEbitda", "sub"], ["Depreciation & amortization", "dep"], ["Interest", "interest"], ["Net income", "netIncome", "strong"]]
                .map(([l, k, cls]) => `<tr${cls ? ` class="${cls}"` : ""}><th>${l}</th><td>${fmtUsd(r.site[k])}</td><td>${fmtUsd(r.company[k])}</td></tr>`).join("")}
              <tr class="sep"><th>Membership revenue</th><td>${fmtUsd(r.site.memberRevenue)}</td><td>${fmtUsd(r.coMember?.memberRevenue ?? null)}</td></tr>
              <tr><th>Debt</th><td>${fmtUsd(r.site.debt)}</td><td>${fmtUsd(r.companyBS.debt ?? null)}</td></tr>
              <tr><th>Total assets</th><td>${fmtUsd(r.site.ta)}</td><td>${fmtUsd(r.companyBS.ta ?? null)}</td></tr>
            </tbody>
          </table>
          <details class="rec-more"><summary>Company Overhead (G&amp;A) Details</summary><p class="hint">Company overhead (G&amp;A) = ${r.corporateLines.length ? esc(r.corporateLines.join(", ")) : "no corporate lines found"}.</p></details>
        </div>
`;
    const n = r.warnings.length;
    match.innerHTML = `
      <details class="rec-more co-match">
        <summary>How the two files were matched${n ? ` <span class="badge watch">${n} data warning${n === 1 ? "" : "s"}</span>` : ""}</summary>
          <ul class="checklist">
            <li>Company file: ${esc(companyFile)}. Annual income statement "${esc(company.sheets.annualIS)}"${company.sheets.annualBS ? `, balance sheet "${esc(company.sheets.annualBS)}"` : ""}${company.sheets.monthlyIS ? `, monthly "${esc(company.sheets.monthlyIS)}"` : ""}.</li>
            <li>${esc(r.periodNote)}</li>
            <li>The site's overhead (G&amp;A) is allocated by head office, so its gap is not something the site manager controls. 4-wall margin is the fairest comparison.</li>
            <li>Company figures include every location, including ones that opened or closed during the year.</li>
          </ul>
          ${n ? `<div class="notice warn">${r.warnings.map(esc).join("<br>")}</div>` : `<p class="hint">Both workbooks were read in this browser. Nothing was sent anywhere.</p>`}
      </details>`;
  }

  draw();
  return {
    setData(data) { site = data; draw(); },
  };
}

// Escapes the text, then bolds the key figures: dollar amounts ($1,070,700, $187K), percentages (44.2%),
// multiples (0.26×) and the location count (30 locations).
const boldFigures = (text) => esc(text).replace(
  /-?\$\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\$\d[\d.]*[KMB]|-?\d[\d,]*(?:\.\d+)?[%×]|\d[\d,]* locations/g,
  (m) => `<strong>${m}</strong>`);
