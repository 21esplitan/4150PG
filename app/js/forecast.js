// Three-statement forecast with an EFN plug - Learning objective #2 (owner: Tanner Esplin)
//
// Pure functions: no DOM, no network. Rates are DECIMALS (0.05 = 5%).
//
// Method (percent-of-sales, as in Brigham & Ehrhardt):
//   Revenue        = unlimited members x price per member per month x 12  +  other revenue (single washes etc.)
//                    members and price each grow at their own rate; other revenue grows by a fixed dollar amount
//                    each year ($100,000 by default); with no member data in the workbook, all revenue is
//                    treated as "other revenue". Other revenue is split in two: single washes (a percent growth rate,
//                    flat by default because members are absorbing them) and fleet, prepaid and other (a fixed dollar
//                    amount added each year)
//   Operating costs (cost of sales, operating expenses, G&A) = % of revenue
//   Depreciation   = rate x beginning gross PP&E;  Interest = rate x beginning debt (incl. prior EFN debt),
//                    so there is no circular reference
//   Spontaneous assets & liabilities (cash, receivables, inventory, prepaids, payables, accruals,
//                    deferred revenue) = % of revenue. A line with a negative (wrong-way) balance in the base
//                    year is held at that balance unless the user enters a rate, so it doesn't grow with sales.
//   Capital expenditures = % of revenue (default 5%, a maintenance level; see CAPEX_SOURCE)
//   Net PP&E       = beginning + capex - depreciation;  notes payable fall by scheduled principal
//   Retained earnings += net income - distributions
//   EFN (plug)     = total assets - (liabilities + equity before the plug).
//                    Positive = new money the site needs; negative = surplus funds.
//   Cash flow statement (indirect method) is DERIVED from the income statement and the change in each
//   balance-sheet line, and must equal the change in cash.
//   Free cash flow = EBIT(1 - t) + depreciation - capex - change in net operating working capital

import { coreFigures } from "./statements.js";
import { num, pct } from "./format.js";

const div = (a, b) => (b ? a / b : 0);

// Unlimited-member revenue model: members (average count) x price per member per month x 12.
const hasMembers = (x) => x.passes > 0 && x.memberRev > 0;
const memberPrice = (x) => (hasMembers(x) ? x.memberRev / x.passes / 12 : null);

// Default maintenance capex. Mister Car Wash's 2025 guidance puts non-growth capex (store maintenance,
// productivity and integration) at $50-55M on about $1.05B of revenue, about 5%; an upper bound for maintenance.
export const CAPEX_DEFAULT = "5";
export const CAPEX_SOURCE = "Mister Car Wash 2025 guidance: non-growth capital spending (maintenance, productivity, integration) of $50-55M on about $1.05B of revenue, about 5%. An upper bound for maintenance; set your own if management has a capital plan.";

// Spontaneous balance-sheet lines forecast as % of revenue: assumption key -> balance-sheet field.
const SPONTANEOUS = { cashPct: "cash", arPct: "ar", invPct: "inventory", prepaidPct: "prepaid", apPct: "ap", ccPct: "cc", accruedPct: "accrued", deferredPct: "deferred" };

// Starting assumptions, derived from the current (most recent) year in the workbook.
// Returned as display strings in percent, the same form the user types.
// opts.taxRate (decimal): the tax rate chosen on the Cost of Capital tab, so both tabs use the same rate.
export function forecastDefaults(core, opts = {}) {
  const c = core.is.cy, p = core.is.py, b = core.bs.cy, bp = core.bs.py;
  // Full precision, so an untouched forecast reproduces the base year's cost ratios exactly (depreciation,
  // other income and capex follow their own assumptions); the UI rounds for display.
  const p2 = (x) => (Number.isFinite(x) ? String(x * 100) : "");
  const carGrowth = p.cars > 0 && c.cars > 0 ? c.cars / p.cars - 1 : 0;
  const revGrowth = p.revenue ? c.revenue / p.revenue - 1 : 0;
  const hasMem = hasMembers(c);
  const pm = memberPrice(c), pmPrev = memberPrice(p);
  const avgDebt = (Math.abs(bp.debt) + Math.abs(b.debt)) / 2;
  const interest = c.interest - c.extinguish;
  return {
    years: "3",
    // Members default to the car-count growth (the workbook's member growth is much faster and not a safe
    // forecast; it is shown next to the input for reference). Price grows 7% a year, a team judgment: last
    // year's change (33% in the dummy file) is not a safe forecast, and 7% is above inflation but plausible.
    memberGrowth: p2(carGrowth),
    memberPriceGrowth: "7",
    // Single washes are held flat (members are absorbing them); fleet, prepaid and other revenue grows by a fixed dollar amount.
    singleWashGrowth: "0",
    otherRevAdd: hasMem ? "100000" : String(Math.round(c.revenue - p.revenue)),
    cosPct: p2(div(c.cos, c.revenue)),
    opexPct: p2(div(c.opex, c.revenue)),
    gaPct: p2(div(c.ga, c.revenue)),
    otherNet: "0",
    depRate: p2(div(c.dep, bp.grossPPE)),
    capexPct: CAPEX_DEFAULT,
    interestRate: p2(div(interest, avgDebt)),
    taxRate: Number.isFinite(opts.taxRate) ? p2(opts.taxRate) : "0",
    payout: "0",
    repayment: String(Math.max(0, Math.round(Math.abs(bp.debt) - Math.abs(b.debt)))),
    cashPct: p2(div(b.cash, c.revenue)),
    arPct: p2(div(b.ar, c.revenue)),
    invPct: p2(div(b.inventory, c.revenue)),
    prepaidPct: p2(div(b.prepaid, c.revenue)),
    apPct: p2(div(b.ap, c.revenue)),
    ccPct: p2(div(b.cc, c.revenue)),
    accruedPct: p2(div(b.accrued, c.revenue)),
    deferredPct: p2(div(b.deferred, c.revenue)),
    plug: "debt",
    // Lines with a negative base-year balance: held flat rather than grown with revenue.
    held: Object.entries(SPONTANEOUS).filter(([, f]) => b[f] < 0).map(([k]) => k),
  };
}

// Same-year comparison values shown next to each assumption.
export function historicalRatios(core) {
  const out = {};
  for (const k of ["py", "cy"]) {
    const c = core.is[k], b = core.bs[k];
    out[k] = {
      cosPct: div(c.cos, c.revenue), opexPct: div(c.opex, c.revenue), gaPct: div(c.ga, c.revenue),
      otherNet: c.otherNet, capexPct: null, cashPct: div(b.cash, c.revenue), arPct: div(b.ar, c.revenue),
      invPct: div(b.inventory, c.revenue), prepaidPct: div(b.prepaid, c.revenue), apPct: div(b.ap, c.revenue),
      ccPct: div(b.cc, c.revenue), accruedPct: div(b.accrued, c.revenue), deferredPct: div(b.deferred, c.revenue),
      taxRate: c.ebit - c.interest > 0 ? c.tax / (c.ebit - c.interest) : null,
    };
  }
  const p = core.is.py, c = core.is.cy;
  out.cy.memberGrowth = hasMembers(p) && hasMembers(c) ? c.passes / p.passes - 1 : null;
  out.cy.memberPriceGrowth = memberPrice(p) && memberPrice(c) ? memberPrice(c) / memberPrice(p) - 1 : null;
  const otherRev = (x) => x.revenue - (hasMembers(x) ? x.memberRev : 0);
  const fleetOther = (x) => otherRev(x) - (x.singleRev || 0);
  out.cy.otherRevAdd = fleetOther(c) - fleetOther(p);
  out.cy.singleWashGrowth = p.singleRev > 0 && c.singleRev !== undefined ? c.singleRev / p.singleRev - 1 : null;
  out.cy.depRate = div(c.dep, core.bs.py.grossPPE);
  out.cy.capex = core.bs.cy.netPPE - core.bs.py.netPPE + c.dep; // net of disposals
  out.cy.capexPct = div(out.cy.capex, c.revenue);
  out.cy.repayment = Math.abs(core.bs.py.debt) - Math.abs(core.bs.cy.debt);
  return out;
}

// Operating working-capital pieces (cash is treated as operating cash, as in Brigham's NOWC).
const opCA = (b) => b.ar + b.inventory + b.prepaid + b.otherCA;
const opCL = (b) => b.ap + b.cc + b.accrued + b.deferred + b.otherLiab;
export const nowc = (b) => b.cash + opCA(b) - opCL(b);

// Indirect-method cash flow statement between two balance sheets.
// capex: forecast capex, or null for an actual year (then net capex = change in net PP&E + depreciation).
function cashFlow(prev, cur, is, { capex = null, distributions = null } = {}) {
  const cfoItems = {
    netIncome: is.netIncome,
    depreciation: is.dep,
    receivables: -(cur.ar - prev.ar),
    inventory: -(cur.inventory - prev.inventory),
    prepaid: -(cur.prepaid - prev.prepaid + cur.otherCA - prev.otherCA),
    payables: cur.ap - prev.ap + cur.cc - prev.cc,
    accrued: cur.accrued - prev.accrued + cur.otherLiab - prev.otherLiab,
    deferred: cur.deferred - prev.deferred,
  };
  const cfo = Object.values(cfoItems).reduce((a, b) => a + b, 0);
  const capexAmt = capex ?? cur.netPPE - prev.netPPE + is.dep;
  const cfiItems = { capex: -capexAmt, otherAssets: -(cur.otherAssets - prev.otherAssets) };
  const cfi = cfiItems.capex + cfiItems.otherAssets;
  const dist = distributions ?? -(cur.re - prev.re - is.netIncome); // actual year: whatever moved RE besides NI
  const cffItems = {
    debt: cur.debt - prev.debt,
    efn: (cur.efnDebt || 0) - (prev.efnDebt || 0) + (cur.efnEquity || 0) - (prev.efnEquity || 0),
    leases: cur.leases - prev.leases,
    ownerFunding: cur.owners - prev.owners + cur.home - prev.home + cur.otherEq - prev.otherEq,
    distributions: -dist,
  };
  const cff = Object.values(cffItems).reduce((a, b) => a + b, 0);
  const net = cfo + cfi + cff;
  const dCash = cur.cash - prev.cash;
  return { cfoItems, cfo, cfiItems, cfi, cffItems, cff, net, dCash, ties: Math.abs(net - dCash) < 1, capex: capexAmt };
}

function fcf(prevBs, curBs, is, t, capex) {
  const nopat = is.ebit * (1 - t);
  const dNowc = nowc(curBs) - nowc(prevBs);
  return { nopat, dep: is.dep, capex, dNowc, fcf: nopat + is.dep - capex - dNowc };
}

// Runs the forecast. `a` holds strings as typed (percent values); blank falls back to the defaults.
// opts.taxRate: the Cost of Capital tab's tax rate (decimal), used when no forecast tax rate is typed.
export function runForecast(core, a, opts = {}) {
  const d = forecastDefaults(core, opts);
  const typed = (k) => a && a[k] !== undefined && String(a[k]).trim() !== "";
  const val = (k) => (typed(k) ? a[k] : d[k]);
  const P = (k) => pct(val(k)) ?? 0;
  const issues = [];

  const years = Math.min(5, Math.max(1, Math.round(num(val("years")) ?? 3)));
  const gMembers = P("memberGrowth"), gPrice = P("memberPriceGrowth"), otherAdd = num(val("otherRevAdd")) ?? 0, gSingle = P("singleWashGrowth");
  const t = P("taxRate");
  const payout = P("payout");
  const repayment = num(val("repayment")) ?? 0;
  const otherNet = num(val("otherNet")) ?? 0;
  const plug = val("plug") === "equity" ? "equity" : "debt";
  if (t < 0 || t >= 1) issues.push("Tax rate should be between 0% and 100%.");
  const notes = [];
  const held = d.held.filter((k) => !typed(k));
  // A held line keeps its base-year balance; every other line is a percent of revenue.
  const spont = (k, revenue, prev) => (held.includes(k) ? prev[SPONTANEOUS[k]] : P(k) * revenue);

  const fy = core.years;
  const base = { ...core.bs.cy, efnDebt: 0, efnEquity: 0 };
  const out = [];
  let prev = base, prevRev = core.is.cy.revenue;
  const cyIn = core.is.cy, withMembers = hasMembers(cyIn);
  let members = withMembers ? cyIn.passes : 0;
  let price = withMembers ? memberPrice(cyIn) : 0;
  const otherBase = cyIn.revenue - (withMembers ? cyIn.memberRev : 0);
  let singleRevenue = Math.min(Math.max(0, cyIn.singleRev || 0), Math.max(0, otherBase));
  let fleetOtherRevenue = otherBase - singleRevenue;
  if (!withMembers) notes.push("No unlimited-member revenue or member count was found in the workbook, so all revenue grows at the \"other revenue\" rate.");

  for (let i = 1; i <= years; i++) {
    members *= 1 + gMembers; price *= 1 + gPrice; singleRevenue *= 1 + gSingle; fleetOtherRevenue += otherAdd;
    const otherRevenue = singleRevenue + fleetOtherRevenue;
    const memberRevenue = members * price * 12;
    const revenue = memberRevenue + otherRevenue;
    const cos = P("cosPct") * revenue, opex = P("opexPct") * revenue, ga = P("gaPct") * revenue;
    const dep = P("depRate") * prev.grossPPE;
    const ebit = revenue - cos - opex - ga + otherNet - dep;
    const begDebt = Math.abs(prev.debt) + prev.efnDebt;
    const interest = P("interestRate") * begDebt;
    const pretax = ebit - interest;
    const tax = Math.max(0, pretax) * t;
    const netIncome = pretax - tax;
    const distributions = Math.max(0, netIncome) * payout;
    const capex = P("capexPct") * revenue;
    const is = { revenue, memberRevenue, otherRevenue, singleRevenue, fleetOtherRevenue, members, pricePerMember: price, cos, grossProfit: revenue - cos, opex, fourWall: revenue - cos - opex, ga, otherNet, dep, ebit, interest, pretax, tax, netIncome, distributions };

    const b = {
      cash: spont("cashPct", revenue, prev),
      ar: spont("arPct", revenue, prev),
      inventory: spont("invPct", revenue, prev),
      prepaid: spont("prepaidPct", revenue, prev),
      otherCA: prev.otherCA,
      grossPPE: prev.grossPPE + capex,
      accDep: prev.accDep - dep,
      otherAssets: prev.otherAssets,
      ap: spont("apPct", revenue, prev),
      cc: spont("ccPct", revenue, prev),
      accrued: spont("accruedPct", revenue, prev),
      deferred: spont("deferredPct", revenue, prev),
      leases: prev.leases,
      otherLiab: prev.otherLiab,
      debt: Math.sign(prev.debt || 1) * Math.max(0, Math.abs(prev.debt) - repayment),
      owners: prev.owners,
      re: prev.re + netIncome - distributions,
      home: prev.home,
      otherEq: prev.otherEq,
    };
    b.netPPE = b.grossPPE + b.accDep;
    b.tca = b.cash + b.ar + b.inventory + b.prepaid + b.otherCA;
    b.ta = b.tca + b.netPPE + b.otherAssets;
    const liabBefore = b.ap + b.cc + b.accrued + b.deferred + b.leases + b.otherLiab + b.debt;
    const eqBefore = b.owners + b.re + b.home + b.otherEq;
    // Cumulative external financing required so the balance sheet balances.
    const efnCum = b.ta - liabBefore - eqBefore;
    b.efnDebt = plug === "debt" ? efnCum : 0;
    b.efnEquity = plug === "equity" ? efnCum : 0;
    b.tl = liabBefore + b.efnDebt;
    b.te = eqBefore + b.efnEquity;
    b.tle = b.tl + b.te;

    const cf = cashFlow(prev, b, is, { capex, distributions });
    const prevEfn = prev.efnDebt + prev.efnEquity;
    out.push({
      label: fy.cy ? `FY${fy.cy + i}F` : `Year +${i}`,
      is, bs: b, cf,
      efnNew: efnCum - prevEfn,
      efnCum,
      fcf: fcf(prev, b, is, t, capex),
      growth: prevRev ? revenue / prevRev - 1 : 0,
    });
    prev = b;
    prevRev = revenue;
  }

  // Actual (historical) years for comparison; the current year's cash flow is derived from PY -> CY.
  const actualIs = (k) => {
    const c = core.is[k];
    return { ...c, memberRevenue: hasMembers(c) ? c.memberRev : 0, otherRevenue: c.revenue - (hasMembers(c) ? c.memberRev : 0), singleRevenue: Math.max(0, c.singleRev || 0), fleetOtherRevenue: c.revenue - (hasMembers(c) ? c.memberRev : 0) - Math.max(0, c.singleRev || 0), grossProfit: c.revenue - c.cos, fourWall: c.revenue - c.cos - c.opex, pretax: c.ebit - c.interest };
  };
  const pyBs = { ...core.bs.py, efnDebt: 0, efnEquity: 0 };
  const cyBs = { ...core.bs.cy, efnDebt: 0, efnEquity: 0 };
  const cyIs = actualIs("cy");
  const cyCf = cashFlow(pyBs, cyBs, cyIs);
  if (cyCf.capex < -0.005 * core.is.cy.revenue) { // ignore rounding-size amounts
    notes.push(`${fy.cy ? "FY" + fy.cy : "The current year"}'s capital spending is negative (assets sold or written off exceeded purchases), which raises that year's free cash flow. Don't compare it directly with the forecast years.`);
  }
  const actual = [
    { label: fy.py ? `FY${fy.py}` : "Prior year", is: actualIs("py"), bs: pyBs, cf: null, fcf: null },
    { label: fy.cy ? `FY${fy.cy}` : "Current year", is: cyIs, bs: cyBs, cf: cyCf, fcf: fcf(pyBs, cyBs, cyIs, t, cyCf.capex) },
  ];

  return { years, growth: out.length ? out[0].growth : 0, plug, taxRate: t, taxFromWacc: !typed("taxRate") && Number.isFinite(opts.taxRate), held, actual, forecast: out, issues, notes, defaults: d };
}

export { coreFigures };
