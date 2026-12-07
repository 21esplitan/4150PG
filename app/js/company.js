// Site vs. company: reads the company-wide (consolidated) workbook and compares the site with it.
//
// Pure functions: no DOM, no network. The company file has a different layout from the site file
// (calendar years, different account numbers, labor inside cost of goods sold), so both are mapped into
// common categories first. Every row is found by its LABEL and every column by its HEADER, so a future
// year's file in the same style works unchanged.
//
// Common categories (all years are the company's calendar year or the site's fiscal year):
//   Revenue, site labor, chemicals & supplies, site operating costs, corporate overhead (G&A),
//   depreciation, interest, net income; membership (unlimited-plan) revenue; debt, assets.
//   4-wall income      = revenue - cost of sales - site operating costs   (before overhead, D&A, interest)
//   Operating EBITDA   = 4-wall income - corporate overhead (G&A)

import { norm, coreFigures } from "./statements.js";
import { membershipRevenue } from "./summary.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const div = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? a / b : null);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const COLS = Array.from({ length: 40 }, (_, i) => (i < 26 ? "" : "A") + String.fromCharCode(65 + (i % 26)));

// Excel date serial -> { y, m } (m = 1..12)
function serial(v) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
}

// What a column header says about its period: { year, month, total }.
function period(v) {
  if (isNum(v)) {
    if (Number.isInteger(v) && v >= 1990 && v <= 2100) return { year: v };
    if (v > 20000 && v < 80000) { const d = serial(v); return { year: d.y, month: d.m }; }
    return null;
  }
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (/^total\b/.test(s)) return { total: true };
  const yr = s.match(/(?:19|20)\d{2}/g);
  const mo = MONTHS.findIndex((m) => s.startsWith(m));
  if (!yr && mo < 0) return null;
  return { year: yr ? Number(yr[yr.length - 1]) : null, month: mo >= 0 ? mo + 1 : null };
}

// Header row = first row near the top whose column A says "Account" or "Financial Row" and that has
// period headers to its right.
function readSheet(sh) {
  for (let r = 1; r <= Math.min(sh.maxRow, 15); r++) {
    const a = sh.value("A", r);
    if (typeof a !== "string" || !/^(account|financial row)$/i.test(a.trim())) continue;
    const cols = [];
    for (const c of COLS.slice(1)) {
      const p = period(sh.value(c, r));
      if (p) cols.push({ col: c, ...p });
    }
    if (!cols.length) continue;
    // Monthly headers without a year (e.g. "Jan") take the year from the sheet title.
    const titleYear = (() => {
      for (let t = 1; t < r; t++) { const p = period(sh.value("A", t)); if (p && p.year) return p.year; }
      return null;
    })();
    cols.forEach((c) => { if (!c.total && !c.year) c.year = titleYear; });
    // Dated columns are monthly only if there are 6+ different months; otherwise they are year-ends (12/31/2024 ...).
    const dated = cols.filter((c) => c.month && !c.total);
    if (new Set(dated.map((c) => c.month)).size < 6) dated.forEach((c) => { delete c.month; });
    const rows = [];
    for (let rr = r + 1; rr <= sh.maxRow; rr++) {
      const label = sh.value("A", rr);
      if (typeof label !== "string" || !label.trim()) continue;
      const vals = {};
      let hasNumber = false;
      for (const c of cols) { const v = sh.value(c.col, rr); vals[c.col] = isNum(v) ? v : null; if (isNum(v)) hasNumber = true; }
      rows.push({ label: label.trim(), key: norm(label), vals, hasNumber });
    }
    const months = cols.filter((c) => c.month);
    const years = [...new Set(cols.filter((c) => !c.total && !c.month && c.year).map((c) => c.year))];
    return {
      name: sh.name, rows, cols,
      kind: months.length >= 6 ? "monthly" : years.length >= 2 ? "annual" : "other",
      yearCols: Object.fromEntries(cols.filter((c) => !c.total && !c.month && c.year).map((c) => [c.year, c.col])),
      totalCol: (cols.find((c) => c.total) || {}).col || null,
      monthYear: months.length ? months[0].year : null,
      lastMonthCol: months.length ? months[months.length - 1].col : null,
    };
  }
  return null;
}

const find = (rows, re) => rows.find((r) => re.test(r.label) && r.hasNumber) || null;
const at = (row, col) => (row && isNum(row.vals[col]) ? row.vals[col] : null);
const isTotal = (l) => /^(total\b|gross profit|net\b)/i.test(l);

// Corporate overhead (the company's equivalent of the site's allocated "General and Administrative").
const CORPORATE = /compensation of officers|guaranteed payments|headquarters|corporate|legal|professional|accounting|office expense|g&a|general travel|meals|fuel|advertising|charitable|bank service/i;
const DEPRECIATION = /depreciation|amortization/i;

// Splits an income statement into its sections (revenue, cost of sales, operating expenses, other).
function sections(rows) {
  let cur = null;
  const out = { revenue: [], cogs: [], opex: [], other: [] };
  for (const r of rows) {
    const l = r.label;
    if (!r.hasNumber) {
      if (/^revenue$|^income$/i.test(l)) cur = "revenue";
      else if (/cost of (goods sold|sales)/i.test(l)) cur = "cogs";
      else if (/^operating expenses$|^expense$/i.test(l)) cur = "opex";
      else if (/^other income/i.test(l)) cur = "other";
      continue;
    }
    if (cur && !isTotal(l)) out[cur].push(r);
  }
  return out;
}
const sum = (rows, col, re = null) => rows.filter((r) => !re || re.test(r.label)).reduce((a, r) => a + (at(r, col) ?? 0), 0);

function incomeFigures(s, col) {
  const sec = sections(s.rows);
  const revenue = at(find(s.rows, /^total revenue$|^total - income$/i), col) ?? sum(sec.revenue, col);
  const cogs = at(find(s.rows, /^total cost of goods sold$|^total - cost of sales$/i), col) ?? sum(sec.cogs, col);
  const opexTotal = at(find(s.rows, /^total operating expenses$|^total - expense$/i), col) ?? sum(sec.opex, col);
  const labor = sum(sec.cogs, col, /labor|payroll/i);
  const chem = sum(sec.cogs, col, /chemical|suppl/i);
  const depOpex = sum(sec.opex, col, DEPRECIATION);
  const corporate = sec.opex.filter((r) => !DEPRECIATION.test(r.label) && CORPORATE.test(r.label)).reduce((a, r) => a + (at(r, col) ?? 0), 0);
  const siteOpex = opexTotal - corporate - depOpex;
  const interest = Math.abs(at(find(s.rows, /^interest expense$|^total - \d+ - interest expense$/i), col) ?? 0);
  const depOther = Math.abs(sum(sec.other, col, DEPRECIATION));
  const netIncome = at(find(s.rows, /^net income$/i), col);
  const fourWall = revenue - cogs - siteOpex;
  return {
    revenue, cogs, labor, chem, opex: siteOpex, ga: corporate, dep: depOpex + depOther, interest, netIncome,
    fourWall, opEbitda: fourWall - corporate,
    corporateLines: sec.opex.filter((r) => !DEPRECIATION.test(r.label) && CORPORATE.test(r.label)).map((r) => r.label),
  };
}

function balanceFigures(s, col) {
  const get = (re) => at(find(s.rows, re), col);
  // Debt = every loan line between the start of liabilities and equity (vehicle, shareholder and bank loans).
  let inLiab = false, debt = 0, rou = 0;
  for (const r of s.rows) {
    // Right-of-use (leased property) assets, net of their accumulated amortization. The site file doesn't carry
    // leased sites this way, so they are left out of total assets when comparing leverage.
    if (!inLiab && r.hasNumber && /\brou\b|right[- ]of[- ]use/i.test(r.label) && !/^total/i.test(r.label)) rou += at(r, col) ?? 0;
    if (/^liabilities/i.test(r.label)) inLiab = true;
    if (/^equity$/i.test(r.label)) inLiab = false;
    if (inLiab && r.hasNumber && /loan/i.test(r.label) && !/^total|interest|fee/i.test(r.label)) debt += Math.abs(at(r, col) ?? 0);
  }
  return {
    ta: get(/^total assets$/i), tl: get(/^total liabilities$/i), te: get(/^total equity$/i), rou,
    ar: get(/^total - \d+ - accounts receivable$|^total accounts receivable$/i),
    deferred: get(/^total - \d+ - deferred revenue$|^total deferred revenue$/i),
    cash: get(/^total bank$|^total cash/i),
    debt,
  };
}

export function extractCompany(wb) {
  const sheets = wb.sheetNames.map((n) => wb.sheet(n)).filter(Boolean).map(readSheet).filter(Boolean);
  const isIS = (s) => s.rows.some((r) => /^net income$/i.test(r.label));
  const isBS = (s) => s.rows.some((r) => /^total assets$/i.test(r.label));
  const most = (list) => list.sort((a, b) => Object.keys(b.yearCols).length - Object.keys(a.yearCols).length)[0] || null;
  const annIS = most(sheets.filter((s) => isIS(s) && s.kind === "annual"));
  const annBS = most(sheets.filter((s) => isBS(s) && s.kind === "annual"));
  const monIS = sheets.find((s) => isIS(s) && s.kind === "monthly") || null;
  if (!annIS) {
    throw new Error("Couldn't find a company income statement with one column per year (an \"Account\" header row " +
      "followed by years, and a \"Net Income\" row). Upload the consolidated company workbook.");
  }
  const warnings = [];
  const years = Object.keys(annIS.yearCols).map(Number).sort();
  const is = {}, bs = {};
  for (const y of years) is[y] = incomeFigures(annIS, annIS.yearCols[y]);
  if (annBS) {
    for (const [y, col] of Object.entries(annBS.yearCols)) {
      const b = balanceFigures(annBS, col);
      bs[y] = b;
      if (isNum(b.ta) && isNum(b.tl) && isNum(b.te) && Math.abs(b.ta - b.tl - b.te) > Math.max(2, 0.005 * Math.abs(b.ta))) {
        warnings.push(`Company balance sheet doesn't balance in ${y} (assets − liabilities − equity = $${Math.round(b.ta - b.tl - b.te).toLocaleString()}).`);
      }
    }
  } else warnings.push("No company balance sheet with year columns was found, so debt and receivables comparisons are blank.");
  for (const y of years) {
    const x = is[y];
    if (isNum(x.netIncome) && Math.abs(x.netIncome) > 0 && x.revenue === 0) warnings.push(`Company revenue for ${y} is $0.`);
  }

  // Membership revenue from the monthly income statement's Total column (account lines that mention "unlimited").
  let monthly = null;
  if (monIS && (monIS.totalCol || monIS.lastMonthCol)) {
    const col = monIS.totalCol;
    const lines = monIS.rows.filter((r) => r.hasNumber && /^\d+\s*-\s*.*unlimited/i.test(r.label) && !/^total/i.test(r.label));
    const rev = find(monIS.rows, /^total - income$|^total revenue$/i);
    if (col) {
      monthly = { year: monIS.monthYear, sheet: monIS.name, memberRevenue: lines.reduce((a, r) => a + (at(r, col) ?? 0), 0),
        revenue: at(rev, col), lines: lines.map((r) => r.label) };
    }
  }

  const title = (() => {
    const s = wb.sheet(annIS.name);
    for (let r = 1; r <= 3; r++) { const v = s.value("A", r); if (typeof v === "string" && v.trim()) return v.trim(); }
    return "Company";
  })();
  return { title, years, is, bs, monthly, warnings, sheets: { annualIS: annIS.name, annualBS: annBS?.name || null, monthlyIS: monIS?.name || null } };
}

// ---------- Site side, in the same categories ----------

// Month the site's fiscal year ends (1-12), from the period headers or the "Fiscal years ended September 30" line.
export function siteFiscalEnd(data) {
  const texts = [data.periods?.bsCY, data.periods?.isCY, ...(data.is || []).slice(0, 6).map((l) => l.label)];
  for (const t of texts) {
    const s = String(t || "").toLowerCase();
    const slash = s.match(/\b(\d{1,2})\/\d{1,2}\/\d{2,4}\b/);
    if (slash) return Number(slash[1]);
    const named = s.match(/ended\s+([a-z]+)/) || s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}/);
    if (named) { const i = MONTHS.indexOf(named[1].slice(0, 3)); if (i >= 0) return i + 1; }
  }
  return 12;
}

function siteFigures(data) {
  const core = coreFigures(data);
  const mem = membershipRevenue(data);
  const share = data.is.find((l) => /share of company cars/i.test(l.label));
  const out = {};
  for (const k of ["py", "cy"]) {
    const x = core.is[k], b = core.bs[k];
    const fourWall = x.revenue - x.cos - x.opex;
    out[k] = {
      year: core.years[k], revenue: x.revenue, cogs: x.cos, labor: x.labor, chem: x.cos - x.labor, opex: x.opex, ga: x.ga,
      dep: x.dep, interest: x.interest - x.extinguish, netIncome: x.netIncome, fourWall, opEbitda: fourWall - x.ga,
      memberRevenue: mem[k], debt: Math.abs(b.debt), ta: b.ta, ar: b.ar, deferred: b.deferred, cash: b.cash,
      carShare: share && isNum(share.values[k]) && share.values[k] > 0 ? (share.values[k] > 1 ? share.values[k] / 100 : share.values[k]) : null,
    };
  }
  return { years: core.years, k: out, warnings: core.warnings };
}

// Months of the site's fiscal year that fall inside the company's calendar year.
export function overlapMonths(siteYear, fyEnd, coYear) {
  if (siteYear === coYear) return fyEnd;            // e.g. FY ending Sep 2025: Jan-Sep 2025
  if (siteYear === coYear + 1) return 12 - fyEnd;   // FY ending Sep 2026: Oct-Dec 2025
  return 0;
}

const monthName = (m) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][(m + 11) % 12];

// Default: the site's latest fiscal year (the site as it is now), paired with the company year that overlaps it
// most (later years win ties). The period note says how many months overlap.
export function defaultPairing(site, co, fyEnd) {
  let best = null;
  for (const k of ["cy"]) {
    for (const y of co.years) {
      const o = overlapMonths(site.years[k], fyEnd, y);
      if (!best || o > best.overlap || (o === best.overlap && y >= best.coYear && k === "cy")) best = { siteKey: k, coYear: y, overlap: o };
    }
  }
  return best;
}

// opts = { siteKey: "py"|"cy", coYear, locations }
export function compareSiteCompany(data, co, opts = {}) {
  const site = siteFigures(data);
  const fyEnd = siteFiscalEnd(data);
  const pair = defaultPairing(site, co, fyEnd);
  const siteKey = opts.siteKey === "py" || opts.siteKey === "cy" ? opts.siteKey : pair.siteKey;
  const coYear = co.years.includes(Number(opts.coYear)) ? Number(opts.coYear) : pair.coYear;
  const locations = isNum(Number(opts.locations)) && Number(opts.locations) > 0 ? Number(opts.locations) : 30;
  const s = site.k[siteKey], c = co.is[coYear], cb = co.bs[coYear] || {};
  const sPrev = siteKey === "cy" ? site.k.py : null, cPrev = co.is[coYear - 1] || null;
  const siteYear = site.years[siteKey];
  const overlap = overlapMonths(siteYear, fyEnd, coYear);
  const fyStart = fyEnd % 12 + 1;
  const periodNote = `Site FY${siteYear} (${monthName(fyStart)} ${fyEnd === 12 ? siteYear : siteYear - 1}–${monthName(fyEnd)} ${siteYear}) vs. company calendar ${coYear}: ` +
    (overlap === 12 ? "same 12 months." : `${overlap} of 12 months overlap.`);

  const coMember = co.monthly && co.monthly.year === coYear ? co.monthly : null;
  const extraWarnings = [];
  if (coMember && isNum(coMember.revenue) && isNum(c.revenue) && Math.abs(coMember.revenue - c.revenue) > 0.01 * Math.abs(c.revenue)) {
    extraWarnings.push(`Company: the monthly sheet's total revenue ($${Math.round(coMember.revenue).toLocaleString()}) doesn't match the annual sheet's ($${Math.round(c.revenue).toLocaleString()}) for ${coYear}, so the membership share may be off.`);
  }
  const taExLeases = isNum(cb.ta) ? cb.ta - (cb.rou || 0) : null;
  const rev = s.revenue;
  const m = (key, label, sv, cv, better, fmt, opts2 = {}) => {
    const gap = isNum(sv) && isNum(cv) ? sv - cv : null;
    const tol = fmt === "pct" ? 0.005 : fmt === "x" ? 0.1 : fmt === "days" ? 1 : 0;
    let status = gap === null ? "na" : better ? "na" : "info";
    if (gap !== null && better) status = Math.abs(gap) <= tol ? "watch" : (better === "higher" ? gap > 0 : gap < 0) ? "good" : "concern";
    // Dollars a year if the site ran at the company's rate (positive = upside for the site).
    let impact = null;
    if (gap !== null && opts2.dollars && isNum(rev)) impact = (better === "lower" ? gap : -gap) * rev;
    return { key, label, site: sv, company: cv, gap, better, status, fmt, impact, why: opts2.why || "", group: opts2.group || "" };
  };

  const metrics = [
    m("laborPct", "Labor cost ratio", div(s.labor, rev), div(c.labor, c.revenue), "lower", "pct",
      { dollars: true, group: "Cost structure", why: "Labor expense ÷ revenue. Site: account 51000 Labor. Company: direct and indirect site labor and payroll adjustments in cost of goods sold (headquarters labor excluded)." }),
    m("chemPct", "Supplies cost ratio", div(s.chem, rev), div(c.chem, c.revenue), "lower", "pct",
      { dollars: true, group: "Cost structure", why: "Chemicals & supplies ÷ revenue. Site: cost of sales less labor. Company: chemicals and customer-experience supplies in cost of goods sold." }),
    m("opexPct", "Operating expense ratio", div(s.opex, rev), div(c.opex, c.revenue), "lower", "pct",
      { dollars: true, group: "Cost structure", why: "Site operating expenses ÷ revenue. Site: total operating expenses. Company: operating expenses less corporate overhead and depreciation." }),
    m("gaPct", "G&A expense ratio", div(s.ga, rev), div(c.ga, c.revenue), null, "pct",
      { group: "Cost structure", why: "G&A ÷ revenue. Shown for context, not graded: head office sets the site's allocation. Site: allocated general and administrative. Company: officer pay, headquarters labor, corporate rent, professional fees, advertising, travel and G&A software." }),
    m("fourWallMargin", "4-wall EBITDA margin", div(s.fourWall, rev), div(c.fourWall, c.revenue), "higher", "pct",
      { dollars: true, group: "Profitability", why: "Revenue less cost of sales and site operating costs, before overhead, depreciation and interest. The fairest site-to-company comparison. Its dollar figure is the labor, chemicals and operating-cost gaps added together, so don't add it to them." }),
    m("opEbitdaMargin", "Operating EBITDA margin", div(s.opEbitda, rev), div(c.opEbitda, c.revenue), "higher", "pct",
      { group: "Profitability", why: "4-wall income less overhead (G&A), before depreciation, interest and other income/expense." }),
    m("netMargin", "Net margin", div(s.netIncome, rev), div(c.netIncome, c.revenue), "higher", "pct",
      { group: "Profitability", why: "Net income ÷ revenue. Affected by the site's allocated debt, interest and overhead." }),
    m("memberShare", "Membership revenue mix", div(s.memberRevenue, rev), coMember ? div(coMember.memberRevenue, coMember.revenue) : null, "higher", "pct",
      { group: "Revenue", why: coMember ? `Unlimited-plan lines ÷ total income. Company figures from the monthly sheet "${coMember.sheet}" (Total column).` : "The company file has no monthly income statement for this year, so membership revenue can't be compared." }),
    m("growth", "YoY revenue growth", sPrev ? div(rev - sPrev.revenue, sPrev.revenue) : null, cPrev ? div(c.revenue - cPrev.revenue, cPrev.revenue) : null, "higher", "pct",
      { group: "Revenue", why: sPrev ? `Site FY${site.years.py}→FY${siteYear}; company ${coYear - 1}→${coYear}. Company growth includes new locations opening.` : "Pick the site's current year to compare growth." }),
    m("debtEbitda", "Debt / EBITDA (leverage)", s.opEbitda > 0 ? div(s.debt, s.opEbitda) : null, c.opEbitda > 0 ? div(cb.debt, c.opEbitda) : null, "lower", "x",
      { group: "Balance sheet", why: "Total debt ÷ operating EBITDA: years of operating EBITDA needed to repay debt (not meaningful when EBITDA is zero or negative). Company debt = every loan line (bank, vehicle and shareholder loans)." }),
    m("debtAssets", "Debt-to-assets ratio", div(s.debt, s.ta), div(cb.debt, taExLeases), "lower", "pct",
      { group: "Balance sheet", why: cb.rou ? `Share of assets financed with debt. Company assets exclude $${Math.round(cb.rou).toLocaleString()} of right-of-use lease assets (leased sites), which the site file doesn't carry.` : "Share of assets financed with debt." }),
    m("dso", "Days sales outstanding (DSO)", div(s.ar, rev / 365), div(cb.ar, c.revenue / 365), "lower", "days",
      { group: "Balance sheet", why: "Accounts receivable ÷ (revenue ÷ 365)." }),
    m("deferredPct", "Deferred revenue ratio", div(s.deferred, rev), div(cb.deferred, c.revenue), null, "pct",
      { group: "Balance sheet", why: "Deferred revenue ÷ revenue: prepaid washes and memberships not yet earned. Shown for context: higher means more prepayment, not better or worse." }),
  ];

  const perLocation = div(c.revenue, locations);
  const revShare = div(rev, c.revenue);
  // Cost gaps only: the 4-wall margin gap is their total, so it isn't a gap of its own.
  const gaps = metrics.filter((x) => ["laborPct", "chemPct", "opexPct"].includes(x.key) && x.status === "concern" && isNum(x.impact) && x.impact > 0).sort((a, b) => b.impact - a.impact);
  const strengths = metrics.filter((x) => x.status === "good").map((x) => x.label);

  const verdict = [];
  if (isNum(perLocation) && isNum(rev)) {
    verdict.push(`The site's revenue of $${Math.round(rev).toLocaleString()} is ${rev >= perLocation ? "above" : "below"} the company's average of ` +
      `$${Math.round(perLocation).toLocaleString()} per location (${locations} locations), or ${((revShare || 0) * 100).toFixed(1)}% of company revenue vs. ${(100 / locations).toFixed(1)}% for an average site.`);
  }
  const fw = metrics.find((x) => x.key === "fourWallMargin");
  if (fw.gap !== null) {
    verdict.push(`Its 4-wall margin is ${(fw.site * 100).toFixed(1)}% vs. ${(fw.company * 100).toFixed(1)}% company-wide` +
      (fw.status === "concern" ? `; matching the company would add about $${Math.round(fw.impact).toLocaleString()} a year.` : "."));
  }
  if (gaps.length) verdict.push(`Biggest gap: ${gaps[0].label.toLowerCase()} (${(gaps[0].site * 100).toFixed(1)}% vs. ${(gaps[0].company * 100).toFixed(1)}%).`);
  if (strengths.length) verdict.push(`Ahead of the company on: ${strengths.join(", ").toLowerCase()}.`);

  return {
    siteKey, coYear, siteYear, locations, fyEnd, overlap, periodNote, pairing: pair,
    siteYears: site.years, coYears: co.years,
    site: s, company: c, companyBS: cb, coMember, metrics, gaps, verdict,
    perLocation, revShare, carShare: s.carShare,
    corporateLines: c.corporateLines,
    taExLeases,
    warnings: [...site.warnings.map((w) => "Site: " + w), ...co.warnings.map((w) => "Company: " + w), ...extraWarnings],
  };
}
