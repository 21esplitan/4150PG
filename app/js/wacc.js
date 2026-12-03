// Cost of capital (WACC) - Learning objective #1 (owner: Deacon Colwell)
//
// Pure functions: no DOM, no network. All rates are DECIMALS here (0.045 = 4.5%).
//
// Method
//   Cost of equity  rE = rf + betaL x MRP + size premium + company-specific premium     (CAPM, build-up)
//   Pure-play beta  betaU_i = betaL_i / (1 + (1 - t_i) x D_i/E_i)                       (Hamada unlever)
//                   betaL_site = median/mean(betaU) x (1 + (1 - t) x D/E target)         (Hamada relever)
//   Cost of debt    rD = yield to maturity on comparable debt (or implied from interest / average debt)
//   Weights         wD = D/V, wE = E/V from the target capital structure (D/V = (D/E) / (1 + D/E))
//   WACC            = wD x rD x (1 - t) + wE x rE

import { pick } from "./statements.js";

export const unleverBeta = (betaL, de, t) => betaL / (1 + (1 - t) * de);
export const releverBeta = (betaU, de, t) => betaU * (1 + (1 - t) * de);
export const capm = (rf, beta, mrp, extra = 0) => rf + beta * mrp + extra;
export const deToDv = (de) => de / (1 + de);
export const dvToDe = (dv) => dv / (1 - dv);
export const wacc = ({ wd, rd, t, re }) => wd * rd * (1 - t) + (1 - wd) * re;

export function bondPrice({ ytm, face, couponRate, years, freq }) {
  const n = Math.round(years * freq);
  const c = (face * couponRate) / freq;
  const y = ytm / freq;
  if (Math.abs(y) < 1e-12) return c * n + face;
  const df = Math.pow(1 + y, -n);
  return c * (1 - df) / y + face * df;
}

// Yield to maturity (annual, compounded `freq` times a year) by bisection. Returns null if it can't solve.
export function ytm({ price, face = 100, couponRate, years, freq = 2 }) {
  if (![price, face, couponRate, years, freq].every(Number.isFinite) || price <= 0 || years <= 0 || freq <= 0) {
    return null;
  }
  let lo = -0.5 * freq + 1e-6;
  let hi = 2;
  const f = (y) => bondPrice({ ytm: y, face, couponRate, years, freq }) - price;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const pct = (v) => (num(v) === null || Number.isNaN(num(v)) ? null : num(v) / 100);
const ok = (...xs) => xs.every((x) => x !== null && Number.isFinite(x));

// ---------- Figures pulled from the CleanCar workbook ----------

export function siteFigures(data) {
  if (!data) return null;
  const warnings = [];
  const need = (lines, match, what) => {
    const r = pick(lines, match);
    if (!r.line) warnings.push('Could not find "' + what + '" in the workbook.');
    return r;
  };
  const interestTotal = need(data.is, /^total - 80300\b/i, "Total - 80300 - Interest Expense");
  const extinguish = pick(data.is, { account: "80304" }); // one-time loss, not a cost of borrowing
  const depreciation = need(data.is, { account: "80400" }, "80400 - Depreciation Expense");
  const deprSite = pick(data.is, { account: "55050" });
  const incomeTax = pick(data.is, { account: "80600" });
  const netIncome = need(data.is, "Net Income", "Net Income");
  const revenue = need(data.is, "Total - Income", "Total - Income");
  const debt = need(data.bs, /notes payable|long-term debt/i, "Notes payable & long-term debt, net");
  const leases = pick(data.bs, /operating lease liabilit/i);
  const cash = pick(data.bs, /^cash/i);
  const equity = need(data.bs, /^total equity$/i, "Total equity");

  const v = (r, k) => (r && r[k] !== null ? r[k] : 0);
  const interest = {
    py: v(interestTotal, "py") - v(extinguish, "py"),
    cy: v(interestTotal, "cy") - v(extinguish, "cy"),
  };
  const dep = { py: v(depreciation, "py") + v(deprSite, "py"), cy: v(depreciation, "cy") + v(deprSite, "cy") };
  const tax = { py: v(incomeTax, "py"), cy: v(incomeTax, "cy") };
  const ni = { py: netIncome.py, cy: netIncome.cy };
  const ebit = { py: ni.py + interest.py + tax.py, cy: ni.cy + interest.cy + tax.cy };
  const ebitda = { py: ebit.py + dep.py, cy: ebit.cy + dep.cy };
  const debtAbs = { py: Math.abs(debt.py ?? 0), cy: Math.abs(debt.cy ?? 0) };
  const avgDebt = (debtAbs.py + debtAbs.cy) / 2;

  return {
    warnings,
    sources: { interestTotal, extinguish, depreciation, netIncome, revenue, debt, leases, cash, equity, incomeTax },
    revenue: { py: revenue.py, cy: revenue.cy },
    interest,
    extinguishment: { py: v(extinguish, "py"), cy: v(extinguish, "cy") },
    depreciation: dep,
    incomeTax: tax,
    netIncome: ni,
    ebit,
    ebitda,
    debt: debtAbs,
    avgDebt,
    leases: { py: leases.py, cy: leases.cy },
    cash: { py: cash.py, cy: cash.cy },
    equity: { py: equity.py, cy: equity.cy },
    impliedRd: avgDebt > 0 ? interest.cy / avgDebt : null,
    coverage: interest.cy ? ebit.cy / interest.cy : null,
    effectiveTax: ebit.cy - interest.cy > 0 ? tax.cy / (ebit.cy - interest.cy) : null,
    // Not meaningful when book equity is zero or negative (the site carries allocated debt and a funding plug).
    bookDV: equity.cy !== null && equity.cy > 0 ? debtAbs.cy / (debtAbs.cy + equity.cy) : null,
  };
}

// ---------- Full calculation from the assumptions entered on screen ----------

export function computeWacc(a, data) {
  const site = siteFigures(data);
  const issues = [];

  const rf = pct(a.rf.value);
  const mrp = pct(a.mrp.value);
  const sizeP = pct(a.sizePremium.value) ?? 0;
  const specP = pct(a.specificPremium.value) ?? 0;
  const t = pct(a.siteTax.value);
  if (rf === null) issues.push("Enter the risk-free rate.");
  if (mrp === null) issues.push("Enter the market risk premium.");
  if (t === null) issues.push("Enter the site tax rate.");

  // Comparable companies: unlever each beta with its own D/E and tax rate.
  const comps = a.comps.map((c) => {
    const beta = num(c.beta), E = num(c.equity), D = num(c.debt), tc = pct(c.tax);
    const valid = ok(beta, E, D, tc) && E > 0 && D >= 0;
    const de = valid ? D / E : null;
    return { ...c, de, dv: valid ? D / (D + E) : null, betaU: valid ? unleverBeta(beta, de, tc) : null, valid };
  });
  const used = comps.filter((c) => c.include && c.valid);
  if (!used.length) issues.push("Enter beta, market equity, debt and tax rate for at least one comparable company.");
  const avgMethod = a.betaAverage === "mean" ? "mean" : "median";
  const betaU = used.length ? (avgMethod === "mean" ? mean : median)(used.map((c) => c.betaU)) : null;
  const compsDE = used.length ? (avgMethod === "mean" ? mean : median)(used.map((c) => c.de)) : null;

  // Target capital structure for the site.
  let de = null, structureNote = "";
  const sm = a.structure.method;
  if (sm === "comps") {
    de = compsDE;
    structureNote = "Comparable companies' " + avgMethod + " D/E";
  } else if (sm === "book") {
    if (site && site.bookDV !== null && site.bookDV < 1) {
      de = dvToDe(site.bookDV);
      structureNote = "Site book value (balance sheet)";
    } else {
      issues.push("The site's book equity is negative, so book weights are not meaningful. Use comparable companies or a custom target.");
    }
  } else {
    const dv = pct(a.structure.customDV);
    if (dv !== null && dv >= 0 && dv < 1) { de = dvToDe(dv); structureNote = "Custom target D/V"; }
    else issues.push("Enter a target debt-to-value between 0% and 100%.");
  }

  const betaL = ok(betaU, de, t) ? releverBeta(betaU, de, t) : null;
  const re = ok(rf, betaL, mrp) ? capm(rf, betaL, mrp, sizeP + specP) : null;

  // Cost of debt.
  let rd = null, rdNote = "";
  const dm = a.debt.method;
  const ytmVal = ytm({
    price: num(a.debt.price), face: num(a.debt.face) ?? 100, couponRate: pct(a.debt.coupon),
    years: num(a.debt.years), freq: num(a.debt.freq) ?? 2,
  });
  if (dm === "ytm") {
    rd = ytmVal;
    rdNote = "Yield to maturity on comparable debt";
    if (rd === null) issues.push("Enter the bond price, coupon and years to maturity to solve the yield to maturity.");
  } else if (dm === "implied") {
    rd = site ? site.impliedRd : null;
    rdNote = "Interest expense / average debt (workbook)";
    if (rd === null) issues.push("Upload the workbook to compute the implied cost of debt.");
  } else {
    rd = pct(a.debt.custom);
    rdNote = "Custom pre-tax cost of debt";
    if (rd === null) issues.push("Enter a pre-tax cost of debt.");
  }

  const wd = de !== null ? deToDv(de) : null;
  const siteWacc = ok(wd, rd, t, re) ? wacc({ wd, rd, t, re }) : null;

  // Public company WACC (market values, its own beta - no Hamada needed).
  const pub = comps.find((c) => c.ticker === a.publicFirm.ticker) || null;
  let publicResult = null;
  if (pub && pub.valid && ok(rf, mrp)) {
    const prd = pct(a.publicFirm.rd);
    const pre = capm(rf, num(pub.beta), mrp);
    const pwd = pub.dv;
    publicResult = {
      name: pub.name, ticker: pub.ticker, beta: num(pub.beta), tax: pct(pub.tax), re: pre, rd: prd, wd: pwd,
      wacc: prd !== null ? wacc({ wd: pwd, rd: prd, t: pct(pub.tax), re: pre }) : null,
    };
  }

  return {
    inputs: { rf, mrp, sizeP, specP, t },
    comps, used, avgMethod, betaU, compsDE,
    de, wd, we: wd !== null ? 1 - wd : null, structureNote,
    betaL, re, rd, rdNote, ytmVal, rdAfterTax: ok(rd, t) ? rd * (1 - t) : null,
    wacc: siteWacc,
    site, publicResult, issues,
  };
}

// ---------- Default assumptions ----------
// Values here are ONLY ones with a source in the course files. Everything else starts blank on purpose:
// market inputs must be current and cited in the memo.

export function defaultAssumptions() {
  return {
    rf: { value: "", source: "" },
    mrp: { value: "", source: "" },
    sizePremium: { value: "0", source: "" },
    specificPremium: { value: "0", source: "" },
    siteTax: { value: "", source: "" },
    betaAverage: "median",
    comps: [
      { name: "Mister Car Wash", ticker: "MCW", beta: "", equity: "1800", debt: "1800", tax: "26.8", include: true,
        source: "Equity = market cap $1.8B; debt = TEV $3.6B less market cap (Raymond James Car Wash Insight, 12/30/2025). Tax = FY2025 provision / pretax income (MCW Financials and Ratios.xlsx)." },
      { name: "Driven Brands", ticker: "DRVN", beta: "", equity: "", debt: "", tax: "", include: true, source: "" },
      { name: "Valvoline", ticker: "VVV", beta: "", equity: "", debt: "", tax: "", include: true, source: "" },
      { name: "Monro", ticker: "MNRO", beta: "", equity: "", debt: "", tax: "", include: true, source: "" },
      { name: "Boyd Group", ticker: "BYD", beta: "", equity: "", debt: "", tax: "", include: true, source: "" },
    ],
    structure: { method: "comps", customDV: "" },
    debt: { method: "ytm", price: "", face: "100", coupon: "", years: "", freq: "2", custom: "", source: "" },
    publicFirm: { ticker: "MCW", rd: "", rdSource: "" },
  };
}

// Clearly-fake numbers so the section can be demoed before real inputs are gathered.
export function exampleAssumptions() {
  const a = defaultAssumptions();
  const ex = "EXAMPLE ONLY - replace with a sourced value";
  a.rf = { value: "4.25", source: ex };
  a.mrp = { value: "5.0", source: ex };
  a.siteTax = { value: "25", source: ex };
  const betas = { MCW: "1.30", DRVN: "1.20", VVV: "1.00", MNRO: "0.95", BYD: "0.85" };
  const fills = { DRVN: ["1800", "4500", "25"], VVV: ["4300", "1500", "24"], MNRO: ["500", "450", "25"], BYD: ["3700", "1200", "26"] };
  a.comps.forEach((c) => {
    c.beta = betas[c.ticker];
    if (fills[c.ticker]) { [c.equity, c.debt, c.tax] = fills[c.ticker]; c.source = ex; }
    else c.source = "Beta: " + ex + ". " + c.source;
  });
  a.debt = { ...a.debt, price: "97", coupon: "6.0", years: "5", source: ex };
  a.publicFirm.rd = "6.5";
  a.publicFirm.rdSource = ex;
  return a;
}
