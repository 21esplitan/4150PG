// Executive summary - Learning objective #4 (recommendations) and the dashboard's front page.
//
// Pure functions: no DOM, no network. Pulls together the workbook, the Cost of Capital tab, the forecast
// and working capital into headline measures, a plain-English verdict and
// quantified, rules-based recommendations. Every number shows how it was calculated.

import { coreFigures, membershipRevenue } from "./statements.js";
export { membershipRevenue };
import { nowc } from "./forecast.js";

const div = (a, b) => (b ? a / b : null);
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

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

  // ---------- Site (current year) vs. company ----------
  // Always the site's CURRENT year against the company's ratios, whatever year the Site vs. Company tab shows,
  // so every number on the overview is from the same year.
  const cmp = ctx.compare || null;
  const cm = (key) => (cmp ? cmp.metrics.find((x) => x.key === key) : null);
  const siteCy = {
    fourWallMargin: m.cy.fourWallMargin, laborPct: m.cy.laborPct, chemPct: div(I.cy.cos - I.cy.labor, m.cy.revenue),
    opexPct: div(I.cy.opex, m.cy.revenue), gaPct: div(I.cy.ga, m.cy.revenue), memberShare: m.cy.memberShare,
  };
  const vsCo = (key) => {
    const x = cm(key), site = siteCy[key];
    if (!x || !isNum(x.company) || !isNum(site)) return null;
    const gap = site - x.company;
    const status = Math.abs(gap) <= 0.005 ? "watch" : (x.better === "higher" ? gap > 0 : gap < 0) ? "good" : "concern";
    // Dollars a year at the site's revenue if it ran at the company's rate (positive = upside for the site).
    const worth = x.better === "lower" ? gap * m.cy.revenue : -gap * m.cy.revenue;
    return { key, label: x.label, site, company: x.company, gap, status, worth, fmt: "pct" };
  };
  const co = Object.fromEntries(["fourWallMargin", "laborPct", "chemPct", "opexPct", "gaPct", "memberShare"].map((k) => [k, vsCo(k)]));

  // ---------- Headline measures: "good" | "watch" | "concern" | "na" ----------
  const trend = (cur, prev, tol = 0.01) => (cur === null || prev === null ? "na" : cur > prev + tol ? "good" : cur < prev - tol ? "concern" : "watch");
  const kpis = [
    {
      key: "fourWall", label: "4-wall EBITDA margin", value: m.cy.fourWallMargin, fmt: "pct",
      sub: co.fourWallMargin ? `Company ${pct(co.fourWallMargin.company)} · ${L.py} ${pct(m.py.fourWallMargin)}` : `${L.py}: ${pct(m.py.fourWallMargin)}`,
      status: co.fourWallMargin ? co.fourWallMargin.status : trend(m.cy.fourWallMargin, m.py.fourWallMargin),
      why: "Revenue less cost of sales and site operating costs, before allocated overhead, interest and depreciation." +
        (co.fourWallMargin ? " Color compares the site with the whole company." : " Color compares it with last year; load the company file to compare with the company."),
    },
    {
      key: "coverage", label: "Interest coverage ratio", value: m.cy.coverage, fmt: "x",
      sub: `EBITDA ${usdS(m.cy.ebitda)} / interest expense ${usdS(m.cy.interest)}`,
      status: m.cy.coverage === null ? "na" : m.cy.coverage >= 2 ? "good" : m.cy.coverage >= 1 ? "watch" : "concern",
      why: "EBITDA ÷ interest on the debt the company assigns to the site. Below 1× the site can't pay its interest from its own earnings; lenders usually want 2× or more.",
    },
    {
      key: "members", label: "Membership revenue mix", value: m.cy.memberShare, fmt: "pct",
      sub: co.memberShare ? `Company ${pct(co.memberShare.company)} · ${num(m.cy.passes)} avg members` : `${L.py}: ${pct(m.py.memberShare)}`,
      status: !mem.lines.length ? "na" : co.memberShare ? co.memberShare.status : trend(m.cy.memberShare, m.py.memberShare),
      why: "Unlimited-wash plans are recurring, prepaid revenue: the main value driver for express car washes.",
    },
    {
      key: "efn", label: f1 ? `${f1.label} outside funding needed` : "Outside funding needed", value: f1 ? f1.efnNew : null, fmt: "usd",
      sub: fl ? `${usdS(fl.efnCum)} in total by ${fl.label}` : "See the Cash & Funding tab",
      status: f1 === null ? "na" : f1.efnNew <= 0 ? "good" : "concern",
      why: "From the forecast: money the site must borrow or receive from the home office to keep operating, including scheduled loan repayments.",
    },
  ];
  // Secondary measures, shown in the details.
  const more = [
    {
      key: "roic", label: "ROIC vs. WACC", value: roic, fmt: "pct",
      sub: wacc !== null ? `WACC ${pct(wacc)} · economic profit ${usdS(economicProfit)}` : "Complete the Cost of Capital tab to compare",
      status: roic === null ? "na" : wacc === null ? "watch" : roic >= wacc ? "good" : "concern",
      why: "After-tax operating profit ÷ average invested capital. A site creates value only when this beats its cost of capital.",
    },
    {
      key: "ccc", label: "Cash conversion cycle", value: wc ? wc.cy.ccc : null, fmt: "days",
      sub: wc && wc.bench.ccc !== null ? `Benchmark: ${wc.bench.ccc.toFixed(1)} days` : "See the Working Capital tab",
      status: !wc || wc.cy.ccc === null || wc.bench.ccc === null ? "na" : wc.cy.ccc <= wc.bench.ccc ? "good" : wc.cy.ccc <= wc.bench.ccc + 30 ? "watch" : "concern",
      why: "Days between paying for supplies and collecting from customers. Lower is better; car washes are often negative because customers pay up front.",
    },
  ];

  // ---------- Headline and flags ----------
  const opsUp = isNum(m.cy.fourWallMargin) && isNum(m.py.fourWallMargin) && m.cy.fourWallMargin > m.py.fourWallMargin + 0.01;
  const debtBound = m.cy.coverage !== null && m.cy.coverage < 1;
  const headline = m.cy.netIncome < 0
    ? (debtBound
      ? (opsUp ? `The store's operations improved in ${L.cy}, but interest on its assigned debt keeps it losing money.` : `The site loses money: its earnings don't cover the interest on its assigned debt.`)
      : (opsUp ? `Operations improved in ${L.cy}, but the site still loses money.` : `The site loses money, and its store-level results didn't improve in ${L.cy}.`))
    : (opsUp ? `The site is profitable and its store-level results improved in ${L.cy}.` : `The site is profitable, but its store-level results didn't improve in ${L.cy}.`);

  const chg = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? a / b - 1 : null);
  const working = [], notWorking = [];
  if (opsUp) working.push(`Store-level margin up from ${pct(m.py.fourWallMargin)} to ${pct(m.cy.fourWallMargin)} (${usdS(m.py.fourWall)} → ${usdS(m.cy.fourWall)}).`);
  if (m.py.ebitda < 0 && m.cy.ebitda > 0) working.push(`Cash earnings (EBITDA) turned positive: ${usdS(m.py.ebitda)} → ${usdS(m.cy.ebitda)}.`);
  const lpc = chg(m.cy.laborPerCar, m.py.laborPerCar), carsChg = chg(m.cy.cars, m.py.cars);
  if (lpc !== null && lpc < -0.03) working.push(`Labor per car down ${pctAbs(lpc)} (${usd2(m.py.laborPerCar)} → ${usd2(m.cy.laborPerCar)})${carsChg !== null && carsChg > 0 ? ` while cars rose ${pctAbs(carsChg)}` : ""}.`);
  const passChg = chg(m.cy.passes, m.py.passes);
  if (passChg !== null && passChg > 0.05) working.push(`Average unlimited members up ${pctAbs(passChg)} (${num(m.py.passes)} → ${num(m.cy.passes)}).`);
  if (co.memberShare && co.memberShare.status !== "concern") working.push(`Membership is ${pct(m.cy.memberShare)} of revenue, ${co.memberShare.status === "good" ? "ahead of" : "level with"} the company (${pct(co.memberShare.company)}).`);
  else if (!co.memberShare && trend(m.cy.memberShare, m.py.memberShare) === "good") working.push(`Membership share of revenue up from ${pct(m.py.memberShare)} to ${pct(m.cy.memberShare)}.`);
  if (carsChg !== null && carsChg > 0.02) working.push(`Cars washed up ${pctAbs(carsChg)} to ${num(m.cy.cars)}.`);
  if (co.chemPct && co.chemPct.status === "good") working.push(`Chemicals & supplies ${pct(co.chemPct.site)} of revenue vs ${pct(co.chemPct.company)} company-wide.`);
  if (co.gaPct && co.gaPct.site < co.gaPct.company - 0.005) working.push(`Allocated overhead ${pct(co.gaPct.site)} of revenue vs ${pct(co.gaPct.company)} company-wide: the site isn't overcharged.`);

  if (debtBound) {
    const intChg = chg(m.cy.interest, m.py.interest);
    notWorking.push(`Cash earnings cover only ${m.cy.coverage.toFixed(2)}× the ${usdS(m.cy.interest)} of interest on ${usdS(m.cy.debt)} of debt the company assigns to the site${intChg !== null && intChg > 0.25 ? ` (interest up ${pctAbs(intChg)})` : ""}.`);
  }
  if (m.cy.netIncome < 0) notWorking.push(`Net loss of ${usdS(-m.cy.netIncome)}${m.cy.cars ? ` (${usd2(-m.cy.netIncome / m.cy.cars)} a car)` : ""}${m.py.netIncome < 0 && m.cy.netIncome < m.py.netIncome ? `, up from ${usdS(-m.py.netIncome)} in ${L.py}` : ""}.`);
  if (roic !== null && wacc !== null && roic < wacc) notWorking.push(`Return on capital ${pct(roic)} vs a ${pct(wacc)} cost of capital: it falls ${usdS(-economicProfit)} a year short of what investors require.`);
  if (co.fourWallMargin && co.fourWallMargin.status === "concern") notWorking.push(`Store-level margin ${pct(co.fourWallMargin.site)} vs ${pct(co.fourWallMargin.company)} company-wide, worth ${usdS(co.fourWallMargin.worth)} a year.`);
  for (const [k, what] of [["laborPct", "Labor"], ["opexPct", "Site operating costs"], ["chemPct", "Chemicals & supplies"]]) {
    const v = co[k];
    if (v && v.status === "concern" && v.worth > 0) notWorking.push(`${what} ${pct(v.site)} of revenue vs ${pct(v.company)} company-wide (${usdS(v.worth)} a year).`);
  }
  if (co.memberShare && co.memberShare.status === "concern") notWorking.push(`Membership is ${pct(m.cy.memberShare)} of revenue vs ${pct(co.memberShare.company)} company-wide.`);
  const rpc = chg(m.cy.revPerCar, m.py.revPerCar), revChg = chg(m.cy.revenue, m.py.revenue);
  if (rpc !== null && Math.abs(rpc) < 0.02 && revChg !== null && revChg > 0.02) notWorking.push(`Revenue per car barely moved (${usd2(m.py.revPerCar)} → ${usd2(m.cy.revPerCar)}): growth came from more cars, not price.`);
  if (f1 && f1.efnNew > 0) notWorking.push(`Needs about ${usdS(f1.efnNew)} of outside funding in ${f1.label} on the current forecast.`);

  // ---------- Verdict (full paragraph, for the memo) ----------
  const verdict = [];
  verdict.push(`In ${L.cy} the site brought in ${usd(m.cy.revenue)} of revenue (${pctChange(m.cy.revenue, m.py.revenue)} vs ${L.py}) and earned ${usd(m.cy.fourWall)} at the store level, a ${pct(m.cy.fourWallMargin)} margin.`);
  verdict.push(`After allocated overhead, ${usd(m.cy.interest)} of interest on ${usd(m.cy.debt)} of allocated debt, and depreciation, net income was ${usd(m.cy.netIncome)}.`);
  if (debtBound) verdict.push(`Cash earnings (EBITDA ${usd(m.cy.ebitda)}) do not cover the interest, so the site depends on outside funding.`);
  if (roic !== null && wacc !== null) verdict.push(roic >= wacc
    ? `It earns ${pct(roic)} on its capital, above its ${pct(wacc)} cost of capital, so it creates value.`
    : `It earns ${pct(roic)} on its capital, below its ${pct(wacc)} cost of capital, so on current results it does not cover the return investors require (${usd(economicProfit)} a year).`);
  if (f1 && f1.efnNew > 0) verdict.push(`On the current forecast it will need about ${usd(f1.efnNew)} of outside funding in ${f1.label}.`);
  if (co.fourWallMargin) {
    const behind = ["laborPct", "chemPct", "opexPct", "memberShare"].filter((k) => co[k] && co[k].status === "concern").map((k) => ({ laborPct: "labor", chemPct: "chemicals & supplies", opexPct: "site operating costs", memberShare: "membership revenue" })[k]);
    verdict.push(`Against the company as a whole (site ${L.cy} vs. calendar ${cmp.coYear}), its 4-wall margin is ${pct(co.fourWallMargin.site)} vs. ${pct(co.fourWallMargin.company)}` +
      (behind.length ? `, held back by ${behind.join(", ")}.` : "."));
  }

  // ---------- Recommendations ----------
  // Three kinds, never ranked against each other: "urgent" (the site can't pay its way), "action" (ranked by
  // the yearly profit it adds) and "cash" (one-time cash, not profit).
  const recs = [];
  if (m.cy.coverage !== null && m.cy.coverage < 2 && m.cy.debt > 0) {
    const perPoint = m.cy.debt * 0.01;
    recs.push({
      kind: "urgent", urgent: m.cy.coverage < 1, title: "Fix the debt load before anything else",
      impact: perPoint, impactLabel: "a year per 1-point lower interest rate",
      card: { title: "Fix the debt load", unit: "/yr per 1-pt rate cut", line: `Earnings cover only ${m.cy.coverage.toFixed(2)}× the interest.` },
      summary: `Cash earnings cover only ${m.cy.coverage.toFixed(2)}× the interest, so the site can't carry this debt as it stands.`,
      detail: `EBITDA of ${usdS(m.cy.ebitda)} covers only ${m.cy.coverage.toFixed(2)}× the ${usdS(m.cy.interest)} of interest. Ask head office how the ${usdS(m.cy.debt)} assigned to this site was set and at what rate; refinance, reprice or pay it down.`,
      how: `${usd(m.cy.debt)} debt × 1% = ${usd(perPoint)}.`,
    });
  }
  if (f1 && f1.efnNew > 0) {
    recs.push({
      kind: "urgent", urgent: true, title: `Arrange ${f1.label} funding now`,
      impact: f1.efnNew, impactLabel: "outside funds needed",
      card: { title: `Line up ${f1.label} funding`, unit: "needed", line: `${usdS(fl.efnCum)} in total by ${fl.label}.` },
      summary: `The site runs ${usdS(f1.efnNew)} short in ${f1.label} unless new money is lined up.`,
      detail: `The forecast needs ${usdS(f1.efnNew)} of new money in ${f1.label} (${usdS(fl.efnCum)} by ${fl.label}). Agree a line of credit or home-office funding plan before cash runs short.`,
      how: "Forecast total assets − (liabilities + equity before the plug).",
    });
  }
  const companyRec = {
    laborPct: { title: "Bring labor to the company average", what: "Labor", tip: "Compare staffing schedules and hours per car with the company's best sites; schedule to the monthly car-count pattern." },
    chemPct: { title: "Bring chemicals & supplies to the company average", what: "Chemicals and supplies", tip: "Check chemical dilution settings and supply ordering against company standards." },
    opexPct: { title: "Bring site operating costs to the company average", what: "Site operating costs", tip: "Review utilities, repairs and other site costs line by line against the company's (Site vs. Company tab)." },
  };
  for (const key of Object.keys(companyRec)) {
    const v = co[key];
    if (!v || v.status !== "concern" || !(v.worth > 0)) continue;
    recs.push({
      kind: "action", company: true, title: companyRec[key].title,
      impact: v.worth, impactLabel: "more profit a year",
      summary: `${companyRec[key].what} ${key === "opexPct" ? "are" : "is"} ${pct(v.site)} of revenue here vs. ${pct(v.company)} company-wide.`,
      detail: `${companyRec[key].what} ${key === "opexPct" ? "are" : "is"} ${pct(v.site)} of revenue at this site vs. ${pct(v.company)} company-wide. ${companyRec[key].tip}`,
      how: `(${pct(v.site)} − ${pct(v.company)}) × ${L.cy} revenue ${usd(m.cy.revenue)}; company ${cmp.coYear}.`,
    });
  }
  if (m.cy.laborPct !== null && m.cy.laborPct > 0.25 && !co.laborPct) {
    const gain = m.cy.revenue * 0.02;
    recs.push({
      kind: "action", title: "Bring labor down 2 points of revenue",
      impact: gain, impactLabel: "more profit a year",
      summary: `Labor is ${pct(m.cy.laborPct)} of revenue; trimming 2 points adds straight to profit.`,
      detail: `Labor is ${pct(m.cy.laborPct)} of revenue (${usd2(m.cy.laborPerCar)} per car; ${L.py}: ${usd2(m.py.laborPerCar)}). Schedule staff to the monthly car-count pattern.`,
      how: `${usd(m.cy.revenue)} revenue × 2%.`,
    });
  }
  if (m.cy.cars) {
    recs.push({
      kind: "action", title: "Raise revenue per car by $1",
      impact: m.cy.cars, impactLabel: "more profit a year",
      summary: `Revenue per car is ${usd2(m.cy.revPerCar)} in ${L.cy}, ${m.cy.revPerCar >= m.py.revPerCar ? "up" : "down"} from ${usd2(m.py.revPerCar)} in ${L.py}.`,
      detail: `Revenue per car is ${usd2(m.cy.revPerCar)} (${L.py}: ${usd2(m.py.revPerCar)}). Upsell wash packages or adjust single-wash pricing; the cost per wash doesn't change, so it falls to profit if volume holds.`,
      how: `${num(m.cy.cars)} cars × $1.00, assuming volume holds.`,
    });
  }
  const chemShare = isNum(siteCy.chemPct) ? siteCy.chemPct : 0;
  if (co.memberShare && co.memberShare.status === "concern" && m.cy.passes && m.cy.revPerMemberMonth && co.memberShare.company > 0) {
    const target = co.memberShare.company * m.cy.revenue, now = m.cy.memberRevenue;
    const addMembers = Math.max(0, Math.round((target - now) / (m.cy.revPerMemberMonth * 12)));
    const rev = addMembers * m.cy.revPerMemberMonth * 12;
    if (addMembers > 0) recs.push({
      kind: "action", company: true, title: "Close the membership gap to the company",
      impact: rev * (1 - chemShare), impactLabel: "more profit a year, before lost single washes",
      summary: `Unlimited plans are ${pct(co.memberShare.site)} of revenue here vs. ${pct(co.memberShare.company)} company-wide.`,
      detail: `Unlimited plans are ${pct(co.memberShare.site)} of revenue here vs. ${pct(co.memberShare.company)} company-wide. Reaching the company's share takes about ${addMembers.toLocaleString()} more members at ${usd2(m.cy.revPerMemberMonth)} a month. Some of this replaces single-wash sales, so the net gain is smaller.`,
      how: `${addMembers.toLocaleString()} members × ${usd2(m.cy.revPerMemberMonth)} × 12 = ${usd(rev)} of revenue, less chemicals (${pct(chemShare)}).`,
    });
  } else if (m.cy.passes && m.cy.revPerMemberMonth) {
    const add = Math.round(m.cy.passes * 0.1);
    const rev = add * m.cy.revPerMemberMonth * 12;
    recs.push({
      kind: "action", title: "Grow unlimited memberships 10%",
      impact: rev * (1 - chemShare), impactLabel: "more profit a year, before lost single washes",
      summary: `${add.toLocaleString()} more members adds prepaid, recurring revenue.`,
      detail: `${add.toLocaleString()} more members at the current ${usd2(m.cy.revPerMemberMonth)} per member per month. Members are prepaid, recurring revenue and use spare tunnel capacity.`,
      how: `${add.toLocaleString()} members × ${usd2(m.cy.revPerMemberMonth)} × 12 = ${usd(rev)} of revenue, less chemicals (${pct(chemShare)}).`,
    });
  }
  if (wc && wc.releasable > 0) {
    recs.push({
      kind: "cash", title: "Release cash tied up in working capital",
      card: { title: "Free up working capital", unit: "one-time", line: `Biggest gap: ${biggestGap(wc, true)}.` },
      summary: "Holding less inventory and paying suppliers on terms frees one-time cash.",
      impact: wc.releasable, impactLabel: "one-time cash" + (wc.k !== null ? `, worth ${usd(wc.releasable * wc.k)}/yr` : ""),
      detail: `Matching the benchmark on receivable, inventory and payable days frees cash. The biggest gap is ${biggestGap(wc)}.`,
      how: "Days above the benchmark × daily revenue or cost (see the Working Capital tab).",
    });
  }
  const order = { urgent: 0, action: 1, cash: 2 };
  recs.sort((a, b) => order[a.kind] - order[b.kind] || (a.kind === "action" ? b.impact - a.impact : 0));
  const actions = recs.filter((r) => r.kind === "action");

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
    labels: L, m, kpis, more, headline, flags: { working: working.slice(0, 5), notWorking: notWorking.slice(0, 5) }, verdict, recs, actions, vsCompany: co, checks, warnings: core.warnings,
    roic, wacc, economicProfit, investedCapital, nopat, membershipLines: mem.lines, compare: cmp,
    monthly: monthlySeries(data),
  };
}

function biggestGap(wc, short = false) {
  const names = short ? { dso: "receivables", dio: "inventory", dpo: "payables" } : { dso: "receivables (DSO)", dio: "inventory (DIO)", dpo: "payables (DPO)" };
  const best = Object.entries(wc.gaps).filter(([, g]) => g && g.cash > 0).sort((a, b) => b[1].cash - a[1].cash)[0];
  if (!best) return "none";
  return short ? names[best[0]] : `${names[best[0]]}, worth ${usd(best[1].cash)}`;
}

function usd(x) { return !isNum(x) ? "—" : (x < 0 ? "-$" : "$") + Math.abs(Math.round(x)).toLocaleString(); }
function usdS(x) {
  // Short dollars for the overview: $1.25M, $480K, ($400K) for negatives.
  if (!isNum(x)) return "—";
  const a = Math.abs(x);
  const t = a >= 1e6 ? (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "M" : a >= 1e4 ? Math.round(a / 1e3) + "K" : a >= 1e3 ? (a / 1e3).toFixed(1) + "K" : String(Math.round(a));
  return x < 0 ? "($" + t + ")" : "$" + t;
}
function num(x) { return isNum(x) ? Math.round(x).toLocaleString() : "—"; }
function pctAbs(x) { return isNum(x) ? Math.round(Math.abs(x) * 100) + "%" : "—"; }
function usd2(x) { return !isNum(x) ? "—" : (x < 0 ? "-$" : "$") + Math.abs(x).toFixed(2); }
function pct(x) { return !isNum(x) ? "—" : (x * 100).toFixed(1) + "%"; }
function pctChange(a, b) { return !isNum(a) || !b ? "—" : ((a / b - 1) >= 0 ? "+" : "") + ((a / b - 1) * 100).toFixed(1) + "%"; }
