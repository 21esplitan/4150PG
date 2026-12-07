// Short-term asset management - Learning objective #3
//
// Pure functions: no DOM, no network. Rates are DECIMALS.
//
//   DSO = receivables / (revenue / 365)
//   DIO = inventory   / (cost of sales / 365)
//   DPO = payables    / (cost of sales / 365); a payable with a debit (negative) balance counts as zero:
//         the site has prepaid that supplier, so it gets no supplier credit from it.
//   Cost of sales includes labor, as Mister Car Wash's cost of revenue does, so the benchmark matches.
//   Cash conversion cycle (CCC) = DIO + DSO - DPO
//   Benchmark gap: cash tied up = (site days - benchmark days) x daily revenue or cost
//                  annual value  = cash released x cost of capital
//   Credit-policy change (Brigham & Ehrhardt):
//     change in pre-tax profit = change in sales x (1 - variable cost ratio)
//                              - change in cost of carrying receivables (DSO x sales/365 x VC ratio x k)
//                              - change in bad debts - change in discount cost

import { coreFigures } from "./statements.js";
import { num, pct } from "./format.js";

const DAYS = 365;
const div = (a, b) => (b ? a / b : null);

export function wcDefaults() {
  return {
    balances: "yearend",       // "yearend" | "average"
    includeCC: false,          // count credit cards payable as trade payables
    k: "",                     // cost of capital %, blank = use the WACC from the Cost of Capital tab
    kSource: "",
    // Benchmark: terms-based targets (the team's handoff): card settlement in about a day, a month of
    // supplies on hand, and net-30 supplier terms. For reference, Mister Car Wash FY2024 (MCW Financials and
    // Ratios.xlsx: revenue 994.73, cost of revenue 290.71, AR 0.79, inventory 5.73, AP 30.02, $ millions)
    // runs DSO 0.3, DIO 7.2, DPO 37.7.
    bench: {
      name: "Benchmark",
      dso: "1",
      dio: "25",
      dpo: "30",
      source: "Terms-based targets: card payments settle in about 1 day (DSO 1), about 25 days of supplies on hand (DIO 25), and standard net-30 supplier terms (DPO 30). Not published industry data. Mister Car Wash FY2024 (MCW Financials and Ratios.xlsx) is the best-in-class reference at DSO 0.3, DIO 7.2, DPO 37.7.",
    },
    credit: {
      baseSales: "",           // blank = fleet revenue from the workbook
      currentDso: "",          // blank = receivables / credit sales
      currentBad: "0",
      salesChange: "-2",
      newDso: "30",
      newBad: "0",
      discount: "0",
      takeDiscount: "0",
      vcRatio: "",             // blank = cost of sales / revenue
    },
  };
}

function siteMetrics(core, opts, k) {
  const is = core.is[k], b = core.bs[k];
  const prev = k === "cy" ? core.bs.py : null;
  const avg = (f) => (opts.balances === "average" && prev ? (f(b) + f(prev)) / 2 : f(b));
  const cost = is.cos;
  // Only credit (positive) balances are supplier credit; a debit balance counts as zero.
  const payRaw = (x) => Math.max(0, x.ap) + (opts.includeCC ? Math.max(0, x.cc) : 0);
  const payables = avg(payRaw);
  const debit = b.ap < 0 || (opts.includeCC && b.cc < 0) || (prev && opts.balances === "average" && (prev.ap < 0 || (opts.includeCC && prev.cc < 0)));
  const ar = avg((x) => x.ar), inv = avg((x) => x.inventory);
  const dso = div(ar, is.revenue / DAYS);
  const dio = div(inv, cost / DAYS);
  const dpo = div(payables, cost / DAYS);
  return {
    revenue: is.revenue, cost, ar, inv, payables, payablesNegative: debit,
    dso, dio, dpo, ccc: dso !== null && dio !== null && dpo !== null ? dio + dso - dpo : null,
    // Customer prepayments (unlimited passes, washbooks, gift cards) finance the site interest-free.
    deferredDays: div(b.deferred, is.revenue / DAYS),
  };
}

export function analyzeWorkingCapital(core, a, waccFromSection1 = null) {
  const d = wcDefaults();
  const opts = { ...d, ...a, bench: { ...d.bench, ...(a?.bench || {}) }, credit: { ...d.credit, ...(a?.credit || {}) } };
  const issues = [];
  const warnings = [...core.warnings];

  const py = siteMetrics(core, { ...opts, balances: "yearend" }, "py");
  const cy = siteMetrics(core, opts, "cy");
  if (cy.payablesNegative || py.payablesNegative) {
    warnings.push("Payables have a debit (negative) balance in the workbook: the site has prepaid suppliers, so that balance counts as zero days of supplier credit. Check this line in the source file.");
  }

  const kTyped = pct(opts.k);
  const k = kTyped ?? waccFromSection1;
  const kSource = kTyped !== null ? "entered" : waccFromSection1 !== null ? "WACC from the Cost of Capital tab" : null;
  if (k === null) issues.push("Enter a cost of capital, or complete the Cost of Capital tab, to value the cash tied up in working capital.");

  const bench = { dso: num(opts.bench.dso), dio: num(opts.bench.dio), dpo: num(opts.bench.dpo) };
  bench.ccc = bench.dso !== null && bench.dio !== null && bench.dpo !== null ? bench.dio + bench.dso - bench.dpo : null;

  // Benchmark gaps. Positive cash = money the site could release by matching the benchmark.
  const dailyRev = cy.revenue / DAYS, dailyCost = cy.cost / DAYS;
  const gap = (siteDays, benchDays, daily, higherIsWorse) => {
    if (siteDays === null || benchDays === null) return null;
    const days = siteDays - benchDays;
    const cash = (higherIsWorse ? days : -days) * daily;
    return { days, cash, worse: cash > 0, value: k !== null ? Math.max(0, cash) * k : null };
  };
  const gaps = {
    dso: gap(cy.dso, bench.dso, dailyRev, true),
    dio: gap(cy.dio, bench.dio, dailyCost, true),
    dpo: gap(cy.dpo, bench.dpo, dailyCost, false),
  };
  // A negative payables balance gives a meaningless DPO of 0, so its gap is left out of the total.
  const dpoUntrusted = cy.payablesNegative;
  const releasable = ["dso", "dio", "dpo"].reduce((s, x) => s + (x === "dpo" && dpoUntrusted ? 0 : gaps[x] && gaps[x].cash > 0 ? gaps[x].cash : 0), 0);
  const releasableDpo = gaps.dpo && gaps.dpo.cash > 0 ? gaps.dpo.cash : 0;

  // Credit-policy change.
  const c = opts.credit;
  const S0 = num(c.baseSales) ?? core.is.cy.fleet;
  const dso0 = num(c.currentDso) ?? div(core.bs.cy.ar, S0 / DAYS);
  const v = pct(c.vcRatio) ?? div(core.is.cy.cos, core.is.cy.revenue);
  const S1 = S0 * (1 + (pct(c.salesChange) ?? 0));
  const dso1 = num(c.newDso);
  const b0 = pct(c.currentBad) ?? 0, b1 = pct(c.newBad) ?? 0;
  const disc = pct(c.discount) ?? 0, take = pct(c.takeDiscount) ?? 0;
  let credit = null;
  if (!(S0 > 0)) issues.push("Enter the credit sales the policy applies to (the workbook's fleet revenue is used by default).");
  else if (dso0 === null || dso1 === null || v === null) issues.push("Enter current and proposed DSO for the credit-policy analysis.");
  else {
    const carry = (S, dso) => (k === null ? null : dso * (S / DAYS) * v * k);
    const cur = { sales: S0, dso: dso0, ar: dso0 * S0 / DAYS, carrying: carry(S0, dso0), bad: b0 * S0, discount: 0 };
    const neu = { sales: S1, dso: dso1, ar: dso1 * S1 / DAYS, carrying: carry(S1, dso1), bad: b1 * S1, discount: disc * take * S1 };
    const contribution = (S1 - S0) * (1 - v);
    const dCarry = k === null ? null : neu.carrying - cur.carrying;
    const net = dCarry === null ? null : contribution - dCarry - (neu.bad - cur.bad) - (neu.discount - cur.discount);
    // A change worth less than 0.1% of revenue a year doesn't matter to the decision either way.
    const material = net === null ? null : Math.abs(net) >= 0.001 * core.is.cy.revenue;
    credit = { cur, neu, v, contribution, dCarry, dBad: neu.bad - cur.bad, dDiscount: neu.discount - cur.discount, dAR: neu.ar - cur.ar, net, material };
  }

  return { py, cy, bench, benchName: opts.bench.name, gaps, releasable, releasableDpo, dpoUntrusted, k, kSource, credit, opts, issues, warnings };
}

export { coreFigures };
