// Executive summary - Learning objective #4 (recommendations) and the dashboard's front page.
//
// Pure functions: no DOM, no network. Pulls together the workbook, the WACC (section 1), the forecast
// (section 2) and working capital (section 3) into headline measures, a plain-English verdict and
// quantified, rules-based recommendations. Every number shows how it was calculated.

import { coreFigures } from "./statements.js";
import { nowc } from "./forecast.js";

const div = (a, b) => (b ? a / b : null);
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

// Revenue from unlimited / membership products: every account line (not a "Total -" line) whose
// name mentions "unlimited", e.g. 41012 Monthly Unlimited, 42001 Annual Unlimited.
export function membershipRevenue(data) {
  const out = { py: 0, cy: 0, lines: [] };
  for (const l of data.is) {
    if (!/^\d+\s*-\s*.*unlimited/i.test(l.label) || /^total/i.test(l.label) || !l.hasNumber) continue;
    out.py += l.values.py ?? 0;
    out.cy += l.values.cy ?? 0;
    out.lines.push(l.label);
  }
  return out;
}

// Prior-year and current-year monthly series, aligned by month (Oct..Sep).
export function monthlySeries(data) {
  const rows = data.monthly || [];
  if (!rows.length) return null;
  let py = rows.filter((r) => r.fy === "PY"), cy = rows.filter((r) => r.fy === "CY");
  if (!py.length || !cy.length) { // no fiscal-year column: split in half
    const h = Math.floor(rows.length / 2);
    py = rows.slice(0, h); cy = rows.slice(h);
  }
  const n = Math.min(py.length, cy.length);
  return {
    months: cy.slice(0, n).map((r) => r.month.split(" ")[0].slice(0, 3)),
    labels: { py: py.slice(0, n).map((r) => r.month), cy: cy.slice(0, n).map((r) => r.month) },
    cars: { py: py.slice(0, n).map((r) => r.cars), cy: cy.slice(0, n).map((r) => r.cars) },
    passes: { py: py.slice(0, n).map((r) => r.passes), cy: cy.slice(0, n).map((r) => r.passes) },
  };
}

// ctx = { wacc: {wacc, t} | null, forecast: runForecast() result | null, wc: analyzeWorkingCapital() result | null,
//         compare: compareSiteCompany() result | null }
export function buildSummary(data, ctx = {}) {
  const core = coreFigures(data);
  const fy = core.years;
  const L = { py: fy.py ? `FY${fy.py}` : "prior year", cy: fy.cy ? `FY${fy.cy}` : "current year" };
  const I = core.is, B = core.bs;
  const wacc = isNum(ctx.wacc?.wacc) ? ctx.wacc.wacc : null;
  const t = isNum(ctx.wacc?.t) ? ctx.wacc.t : ctx.forecast?.taxRate ?? 0;

  const m = {};
  for (const k of ["py", "cy"]) {
    const x = I[k];
    const fourWall = x.revenue - x.cos - x.opex;
    const interest = x.interest - x.extinguish;
    m[k] = {
      revenue: x.revenue, fourWall, fourWallMargin: div(fourWall, x.revenue),
      ebitda: x.ebit + x.dep, ebit: x.ebit, interest, netIncome: x.netIncome,
      coverage: div(x.ebit + x.dep, interest),
      cars: x.cars || null, passes: x.passes || null,
      revPerCar: x.cars ? x.revenue / x.cars : null,
      labor: x.labor, laborPct: div(x.labor, x.revenue), laborPerCar: x.cars ? x.labor / x.cars : null,
      debt: Math.abs(B[k].debt),
    };
  }
  const mem = membershipRevenue(data);
  for (const k of ["py", "cy"]) {
    m[k].memberRevenue = mem[k];
    m[k].memberShare = div(mem[k], m[k].revenue);
    m[k].revPerMemberMonth = m[k].passes ? mem[k] / m[k].passes / 12 : null;
  }

  // Return on invested capital vs WACC. Invested capital = operating working capital + net PP&E + other
  // assets (the capital the site's operations use, however it is financed), averaged over the year.
  const ic = (b) => nowc(b) + b.netPPE + b.otherAssets;
  const investedCapital = (ic(B.py) + ic(B.cy)) / 2;
  const nopat = I.cy.ebit * (1 - t);
  const roic = div(nopat, investedCapital);
  const economicProfit = wacc !== null && roic !== null ? (roic - wacc) * investedCapital : null;

  const fc = (y) => (y ? { ...y, label: y.label.replace(/F$/, "") } : null);
  const f1 = fc(ctx.forecast?.forecast?.[0]);
  const fl = fc(ctx.forecast?.forecast?.at(-1));
  const wc = ctx.wc || null;

  // ---------- Headline measures with a status: "good" | "watch" | "concern" | "na" ----------
  const trend = (cur, prev, tol = 0.01) => (cur === null || prev === null ? "na" : cur > prev + tol ? "good" : cur < prev - tol ? "concern" : "watch");
  const kpis = [
    {
      key: "fourWall", label: "Store-level margin", value: m.cy.fourWallMargin, fmt: "pct",
      sub: `4-wall income ${usd(m.cy.fourWall)} · ${L.py}: ${pct(m.py.fourWallMargin)}`,
      status: trend(m.cy.fourWallMargin, m.py.fourWallMargin),
      why: "Revenue less cost of sales and site operating expenses, before allocated G&A, interest and depreciation. Shows how the store itself performs.",
    },
    {
      key: "coverage", label: "EBITDA ÷ interest", value: m.cy.coverage, fmt: "x",
      sub: `EBITDA ${usd(m.cy.ebitda)} vs interest ${usd(m.cy.interest)}`,
      status: m.cy.coverage === null ? "na" : m.cy.coverage >= 2 ? "good" : m.cy.coverage >= 1 ? "watch" : "concern",
      why: "Can the site's cash earnings pay the interest on the debt allocated to it? Below 1× means they can't. Mister Car Wash covered its interest 3.4× with EBIT in FY2025 (MCW Financials and Ratios.xlsx).",
    },
    {
      key: "roic", label: "Return on capital vs WACC", value: roic, fmt: "pct",
      sub: wacc !== null ? `WACC ${pct(wacc)} · economic profit ${usd(economicProfit)}` : "Complete the WACC tab to compare",
      status: roic === null ? "na" : wacc === null ? "watch" : roic >= wacc ? "good" : "concern",
      why: "After-tax operating profit ÷ average invested capital. A site creates value only when this beats its cost of capital.",
    },
    {
      key: "efn", label: f1 ? `${f1.label} outside funding (forecast)` : "Outside funding needed", value: f1 ? f1.efnNew : null, fmt: "usd",
      sub: fl ? `${usd(fl.efnCum)} cumulative by ${fl.label}` : "See the Forecast tab",
      status: f1 === null ? "na" : f1.efnNew <= 0 ? "good" : "concern",
      why: "External funds needed (EFN) from the forecast: money the site must borrow or receive from the home office to keep operating at the forecast plan.",
    },
    {
      key: "members", label: "Membership share of revenue", value: m.cy.memberShare, fmt: "pct",
      sub: m.cy.passes ? `${Math.round(m.cy.passes).toLocaleString()} avg members · ${L.py}: ${pct(m.py.memberShare)}` : `${L.py}: ${pct(m.py.memberShare)}`,
      status: mem.lines.length ? trend(m.cy.memberShare, m.py.memberShare) : "na",
      why: "Unlimited-wash plans are recurring, prepaid revenue: the main value driver for express car washes.",
    },
    {
      key: "ccc", label: "Cash conversion cycle", value: wc ? wc.cy.ccc : null, fmt: "days",
      sub: wc && wc.bench.ccc !== null ? `Benchmark ${wc.benchName}: ${wc.bench.ccc.toFixed(1)} days` : "See the Working capital tab",
      status: !wc || wc.cy.ccc === null || wc.bench.ccc === null ? "na" : wc.cy.ccc <= wc.bench.ccc ? "good" : "watch",
      why: "Days between paying for supplies and collecting from customers. Lower is better; car washes are often negative because customers pay up front.",
    },
  ];

  // ---------- Verdict ----------
  const verdict = [];
  verdict.push(`In ${L.cy} the site brought in ${usd(m.cy.revenue)} of revenue (${pctChange(m.cy.revenue, m.py.revenue)} vs ${L.py}) and earned ${usd(m.cy.fourWall)} at the store level, a ${pct(m.cy.fourWallMargin)} margin.`);
  verdict.push(`After allocated overhead, ${usd(m.cy.interest)} of interest on ${usd(m.cy.debt)} of allocated debt, and depreciation, net income was ${usd(m.cy.netIncome)}.`);
  if (m.cy.coverage !== null && m.cy.coverage < 1) verdict.push(`Cash earnings (EBITDA ${usd(m.cy.ebitda)}) do not cover the interest, so the site depends on outside funding.`);
  if (roic !== null && wacc !== null) verdict.push(roic >= wacc
    ? `It earns ${pct(roic)} on its capital, above its ${pct(wacc)} cost of capital, so it creates value.`
    : `It earns ${pct(roic)} on its capital, below its ${pct(wacc)} cost of capital, so on current results it does not cover the return investors require (${usd(economicProfit)} a year).`);
  if (f1 && f1.efnNew > 0) verdict.push(`On the current forecast it will need about ${usd(f1.efnNew)} of outside funding in ${f1.label}.`);
  const cmp = ctx.compare || null;
  const cm = (key) => (cmp ? cmp.metrics.find((x) => x.key === key) : null);
  // When the comparison uses the prior fiscal year, a gap the site has since closed (in the current year shown on
  // this tab) is reported as closed, not as a problem.
  const closedSince = {};
  if (cmp && cmp.siteKey === "py") {
    const cyVal = { laborPct: m.cy.laborPct, memberShare: m.cy.memberShare };
    for (const [k, v] of Object.entries(cyVal)) {
      const x = cm(k);
      if (x && x.status === "concern" && isNum(v) && (x.better === "higher" ? v >= x.company : v <= x.company)) closedSince[k] = v;
    }
  }
  if (cmp) {
    const fw = cm("fourWallMargin");
    const name = (x) => x.label.replace(/ ÷ revenue$/, "").toLowerCase();
    const behind = cmp.metrics.filter((x) => x.status === "concern" && ["laborPct", "chemPct", "opexPct", "memberShare"].includes(x.key) && !(x.key in closedSince)).map(name);
    if (fw && fw.gap !== null) {
      verdict.push(`Against the company as a whole (site FY${cmp.siteYear} vs. calendar ${cmp.coYear}), its 4-wall margin is ${pct(fw.site)} vs. ${pct(fw.company)}` +
        (behind.length ? `, held back by ${behind.join(", ")}.` : "."));
    }
    const closed = Object.entries(closedSince).map(([k, v]) => `${name(cm(k))} (${pct(v)} in ${L.cy} vs. ${pct(cm(k).company)} company-wide)`);
    if (closed.length) verdict.push(`It has since caught up on ${closed.join(" and ")}.`);
  }

  // ---------- Recommendations (rules-based, each quantified) ----------
  const recs = [];
  if (m.cy.coverage !== null && m.cy.coverage < 2 && m.cy.debt > 0) {
    const perPoint = m.cy.debt * 0.01;
    recs.push({
      title: "Fix the debt load before anything else",
      urgent: m.cy.coverage < 1,
      impact: perPoint, impactLabel: "a year per 1-point lower interest rate",
      detail: `EBITDA of ${usd(m.cy.ebitda)} covers only ${m.cy.coverage.toFixed(2)}× the ${usd(m.cy.interest)} of interest. Refinance or reprice the ${usd(m.cy.debt)} allocated to this site, pay it down from a sale-leaseback, or ask whether the allocation (share of fixed assets) fairly reflects this site.`,
      how: `${usd(m.cy.debt)} debt × 1% = ${usd(perPoint)}.`,
    });
  }
  if (m.cy.passes && m.cy.revPerMemberMonth) {
    const add = Math.round(m.cy.passes * 0.1);
    const gain = add * m.cy.revPerMemberMonth * 12;
    recs.push({
      title: "Grow unlimited memberships 10%",
      impact: gain, impactLabel: "more revenue a year",
      detail: `${add.toLocaleString()} more members at the current ${usd2(m.cy.revPerMemberMonth)} per member per month. Members are prepaid, recurring revenue and use spare tunnel capacity.`,
      how: `${add.toLocaleString()} members × ${usd2(m.cy.revPerMemberMonth)} × 12 months.`,
    });
  }
  if (m.cy.cars) {
    const gain = m.cy.cars * 1;
    recs.push({
      title: "Raise revenue per car by $1",
      impact: gain, impactLabel: "more revenue a year",
      detail: `Revenue per car is ${usd2(m.cy.revPerCar)} (${L.py}: ${usd2(m.py.revPerCar)}). Upsell wash packages or adjust single-wash pricing; most of this falls to profit because the cost per wash barely changes.`,
      how: `${Math.round(m.cy.cars).toLocaleString()} cars × $1.00.`,
    });
  }
  // Gaps to the company average (Site vs. company tab), each valued at the site's revenue.
  const companyRec = {
    laborPct: { title: "Bring labor to the company average", what: "Labor" , tip: "Compare staffing schedules and hours per car with the company's best sites; schedule to the monthly car-count pattern." },
    chemPct: { title: "Bring chemicals & supplies to the company average", what: "Chemicals and supplies", tip: "Check chemical dilution settings and supply ordering against company standards." },
    opexPct: { title: "Bring site operating costs to the company average", what: "Site operating costs", tip: "Review utilities, repairs and other site costs line by line against the company's (Site vs. company tab)." },
  };
  for (const key of Object.keys(companyRec)) {
    const x = cm(key);
    if (!x || x.status !== "concern" || !(x.impact > 0) || key in closedSince) continue;
    recs.push({
      title: companyRec[key].title, company: true,
      impact: x.impact, impactLabel: "lower cost a year",
      detail: `${companyRec[key].what} ${x.key === "opexPct" ? "are" : "is"} ${pct(x.site)} of revenue at this site vs. ${pct(x.company)} company-wide. ${companyRec[key].tip}`,
      how: `(${pct(x.site)} − ${pct(x.company)}) × FY${cmp.siteYear} site revenue ${usd(cmp.site.revenue)}.`,
    });
  }
  const ms = cm("memberShare");
  if (ms && ms.status === "concern" && m.cy.passes && m.cy.revPerMemberMonth && ms.company > 0) {
    // Members needed for membership revenue to reach the company's share of revenue (revenue held constant).
    const target = ms.company * m.cy.revenue, now = m.cy.memberRevenue;
    const addMembers = Math.max(0, Math.round((target - now) / (m.cy.revPerMemberMonth * 12)));
    if (addMembers > 0) recs.push({
      title: "Close the membership gap to the company", company: true,
      impact: addMembers * m.cy.revPerMemberMonth * 12, impactLabel: "more recurring revenue a year",
      detail: `Unlimited plans are ${pct(ms.site)} of revenue here vs. ${pct(ms.company)} company-wide. Reaching the company's share takes about ${addMembers.toLocaleString()} more members at ${usd2(m.cy.revPerMemberMonth)} a month. Some of this replaces single-wash sales, so the net gain is smaller.`,
      how: `(${pct(ms.company)} × ${usd(m.cy.revenue)} − ${usd(now)}) ÷ (${usd2(m.cy.revPerMemberMonth)} × 12) = ${addMembers.toLocaleString()} members.`,
    });
  }
  // The generic labor rule is skipped when the company comparison already sizes the labor gap.
  if (m.cy.laborPct !== null && m.cy.laborPct > 0.25 && !recs.some((r) => r.title === companyRec.laborPct.title)) {
    const gain = m.cy.revenue * 0.02;
    recs.push({
      title: "Bring labor down 2 points of revenue",
      impact: gain, impactLabel: "lower cost a year",
      detail: `Labor is ${pct(m.cy.laborPct)} of revenue (${usd2(m.cy.laborPerCar)} per car; ${L.py}: ${usd2(m.py.laborPerCar)}). Schedule staff to the monthly car-count pattern below.`,
      how: `${usd(m.cy.revenue)} revenue × 2%.`,
    });
  }
  if (wc && wc.releasable > 0) {
    recs.push({
      title: "Release cash tied up in working capital",
      impact: wc.releasable, impactLabel: "one-time cash" + (wc.k !== null ? `, worth ${usd(wc.releasable * wc.k)}/yr` : ""),
      detail: `Matching ${wc.benchName} on receivable, inventory and payable days frees cash. The biggest gap is ${biggestGap(wc)}.`,
      how: "Days above the benchmark × daily revenue or cost (see the Working capital tab).",
    });
  }
  if (f1 && f1.efnNew > 0) {
    recs.push({
      title: `Arrange ${f1.label} funding now`,
      urgent: true,
      impact: f1.efnNew, impactLabel: "outside funds needed",
      detail: `The forecast needs ${usd(f1.efnNew)} of new money in ${f1.label} (${usd(fl.efnCum)} by ${fl.label}). Agree a line of credit or home-office funding plan before cash runs short.`,
      how: "Forecast total assets − (liabilities + equity before the plug).",
    });
  }
  // The company membership gap replaces the generic "grow 10%" rule (same lever, sized to a real target).
  const generic = recs.findIndex((r) => r.title === "Grow unlimited memberships 10%");
  if (generic >= 0 && recs.some((r) => r.title === "Close the membership gap to the company")) recs.splice(generic, 1);
  // Urgent items (the site can't pay its way) come first; then opportunities by dollar impact.
  recs.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || b.impact - a.impact);

  // ---------- Data check ----------
  const checks = [
    { ok: !core.warnings.some((w) => /net income/i.test(w)), label: "Income statement adds to net income" },
    { ok: !core.warnings.some((w) => /balance/i.test(w)), label: "Balance sheet balances" },
    { ok: !core.warnings.some((w) => /could not find/i.test(w)), label: "All required statement lines found" },
    { ok: (data.monthly || []).length >= 12, label: `Monthly car counts found (${(data.monthly || []).length} months)` },
  ];
  if (ctx.forecast) {
    checks.push({ ok: ctx.forecast.forecast.every((y) => y.cf.ties && Math.abs(y.bs.ta - y.bs.tle) < 1), label: "Forecast balances and cash flow ties" });
  }

  return {
    labels: L, m, kpis, verdict, recs, checks, warnings: core.warnings,
    roic, wacc, economicProfit, investedCapital, nopat, membershipLines: mem.lines, compare: cmp,
    monthly: monthlySeries(data),
  };
}

function biggestGap(wc) {
  const names = { dso: "receivables (DSO)", dio: "inventory (DIO)", dpo: "payables (DPO)" };
  const best = Object.entries(wc.gaps).filter(([, g]) => g && g.cash > 0).sort((a, b) => b[1].cash - a[1].cash)[0];
  return best ? `${names[best[0]]}, worth ${usd(best[1].cash)}` : "none";
}

function usd(x) { return !isNum(x) ? "—" : (x < 0 ? "-$" : "$") + Math.abs(Math.round(x)).toLocaleString(); }
function usd2(x) { return !isNum(x) ? "—" : (x < 0 ? "-$" : "$") + Math.abs(x).toFixed(2); }
function pct(x) { return !isNum(x) ? "—" : (x * 100).toFixed(1) + "%"; }
function pctChange(a, b) { return !isNum(a) || !b ? "—" : ((a / b - 1) >= 0 ? "+" : "") + ((a / b - 1) * 100).toFixed(1) + "%"; }
