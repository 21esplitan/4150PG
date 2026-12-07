// Pull statement lines out of the CleanCar workbook by their LABEL (column A), not by row number,
// so the app keeps working when next year's file adds or drops an account.
//
// Layout (see README):
//   Income Statement: A = label, B = prior year $, D = current year $
//   Balance Sheet:    A = label, B = prior year-end $, C = current year-end $
//
// Shared by every dashboard section (WACC, forecast, working capital).

export const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export function readLines(sheet, labelCol, valueCols) {
  const lines = [];
  for (let r = 1; r <= sheet.maxRow; r++) {
    const label = sheet.value(labelCol, r);
    if (typeof label !== "string" || !label.trim()) continue;
    const values = {};
    let hasNumber = false;
    for (const [key, col] of Object.entries(valueCols)) {
      const v = sheet.value(col, r);
      values[key] = isNum(v) ? v : null;
      if (isNum(v)) hasNumber = true;
    }
    lines.push({ label: label.trim(), key: norm(label), row: r, values, hasNumber, cols: valueCols });
  }
  return lines;
}

// Find one line. `match` can be:
//   "Net Income"            exact label (case/space-insensitive)
//   /^notes payable/i       regex on the label
//   { account: "80300" }    label starting with that account number, e.g. "80300 - Interest Expense"
// Lines with numbers win over header rows that share the same label.
export function findLine(lines, match) {
  let test;
  if (match instanceof RegExp) test = (l) => match.test(l.label);
  else if (typeof match === "object" && match.account) {
    const re = new RegExp("^" + match.account + "\\s*-\\s");
    test = (l) => re.test(l.label);
  } else {
    const key = norm(match);
    test = (l) => l.key === key;
  }
  const hits = lines.filter(test);
  return hits.find((l) => l.hasNumber) || hits[0] || null;
}

function headerLabels(sheet, cols) {
  for (let r = 1; r <= Math.min(sheet.maxRow, 12); r++) {
    const v = sheet.value(cols[0], r);
    if (typeof v === "string" && v.trim()) {
      return cols.map((c) => String(sheet.value(c, r) ?? "").replace(/\s+/g, " ").trim());
    }
  }
  return cols.map(() => "");
}

export function extractCleanCar(wb) {
  const is = wb.sheet("Income Statement");
  const bs = wb.sheet("Balance Sheet");
  const missing = [];
  if (!is) missing.push('"Income Statement"');
  if (!bs) missing.push('"Balance Sheet"');
  if (missing.length) {
    throw new Error("This workbook is missing the " + missing.join(" and ") +
      " sheet. Upload the CleanCar site workbook (same layout as the original).");
  }
  const [isPY, isCY] = headerLabels(is, ["B", "D"]);
  const [bsPY, bsCY] = headerLabels(bs, ["B", "C"]);
  return {
    title: String(is.value("A", 1) ?? "CleanCar site").replace(/\s*-\s*income statement\s*$/i, ""),
    periods: { isPY, isCY, bsPY, bsCY },
    is: readLines(is, "A", { py: "B", cy: "D" }),
    bs: readLines(bs, "A", { py: "B", cy: "C" }),
    monthly: readMonthly(wb),
    sheetNames: wb.sheetNames,
  };
}

// Monthly car counts and unlimited passes from the "Car Counts & Passes" tab. Columns are found by their
// header text, so a reordered tab still works. Returns [] if the tab is missing.
function readMonthly(wb) {
  const name = wb.sheetNames.find((n) => /car count/i.test(n));
  const sh = name && wb.sheet(name);
  if (!sh) return [];
  const letters = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
  for (let r = 1; r <= Math.min(sh.maxRow, 15); r++) {
    const head = {};
    letters.forEach((c) => { const v = sh.value(c, r); if (typeof v === "string") head[c] = norm(v); });
    const col = (re) => Object.keys(head).find((c) => re.test(head[c]));
    const month = col(/^month$/), fy = col(/^fiscal year$/), cars = col(/^site car count/), passes = col(/^site unlimited passes/);
    if (!month || !cars) continue;
    const rows = [];
    for (let rr = r + 1; rr <= sh.maxRow; rr++) {
      let m = sh.value(month, rr);
      if (typeof m === "number" && m > 20000 && m < 80000) {
        // Excel date serial -> "Mon YYYY"
        const d = new Date(Date.UTC(1899, 11, 30) + m * 86400000);
        m = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" }) + " " + d.getUTCFullYear();
      }
      const fyv = fy ? String(sh.value(fy, rr) ?? "").trim().toUpperCase() : "";
      const c = sh.value(cars, rr);
      // Monthly rows only (e.g. "Oct 2025"); skips the annual total rows.
      if (typeof m !== "string" || !/^[a-z]{3,9}\.? \d{4}$/i.test(m.trim()) || typeof c !== "number") continue;
      rows.push({ month: m.trim(), fy: fyv, cars: c, passes: passes && typeof sh.value(passes, rr) === "number" ? sh.value(passes, rr) : null });
    }
    return rows;
  }
  return [];
}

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

// Single-wash revenue: every account line (not a "Total -" line) whose name mentions "single wash",
// e.g. 41011 Single Washes. Everything else that is not membership revenue is fleet, prepaid and other.
export function singleWashRevenue(data) {
  const out = { py: 0, cy: 0 };
  for (const l of data.is) {
    if (!/^\d+\s*-\s*.*single wash/i.test(l.label) || /^total/i.test(l.label) || !l.hasNumber) continue;
    out.py += l.values.py ?? 0;
    out.cy += l.values.cy ?? 0;
  }
  return out;
}

// Convenience: returns { py, cy, line } or null values when not found.
export function pick(lines, match) {
  const line = findLine(lines, match);
  return {
    line,
    py: line ? line.values.py : null,
    cy: line ? line.values.cy : null,
  };
}

// Fiscal year ending in the balance-sheet column header, e.g. "9/30/2026" -> 2026.
export function fiscalYears(data) {
  const yr = (s) => {
    const all = String(s || "").match(/\d{4}/g);
    return all ? Number(all[all.length - 1]) : null;
  };
  const cy = yr(data.periods.bsCY) ?? yr(data.periods.isCY);
  const py = yr(data.periods.bsPY) ?? (cy ? cy - 1 : null);
  return { py, cy };
}

// Summary income statement and balance sheet used by the forecast (#2) and working-capital (#3) sections.
// Every line is found by label, so a future year's workbook in the same layout works unchanged.
// Lines the model needs but can't find are listed in `warnings` and treated as $0.
// Residual "other" lines keep the totals tying if a future workbook adds a line we don't name.
export function coreFigures(data) {
  if (!data) return null;
  const warnings = [];
  const get = (lines, match, what, required = true) => {
    const r = pick(lines, match);
    if (!r.line && required) warnings.push('Could not find "' + what + '" in the workbook.');
    return { py: r.py ?? 0, cy: r.cy ?? 0, found: !!r.line };
  };
  const both = (f) => ({ py: f("py"), cy: f("cy") });

  const I = {
    revenue: get(data.is, "Total - Income", "Total - Income"),
    cos: get(data.is, /^total - cost of sales$/i, "Total - Cost Of Sales"),
    labor: get(data.is, /^total - 51000\b/i, "Total - 51000 - Labor", false),
    opex: get(data.is, /^total - operating expenses$/i, "Total - Operating Expenses"),
    ga: get(data.is, /^total - general and administrative$/i, "Total - General and Administrative"),
    otherIncome: get(data.is, /^total - other income$/i, "Total - Other Income", false),
    otherExpense: get(data.is, /^total - other expense$/i, "Total - Other Expense", false),
    interest: get(data.is, /^total - 80300\b/i, "Total - 80300 - Interest Expense"),
    extinguish: get(data.is, { account: "80304" }, "80304", false),
    dep: get(data.is, { account: "80400" }, "80400 - Depreciation Expense"),
    tax: get(data.is, { account: "80600" }, "80600 - Income Tax", false),
    netIncome: get(data.is, "Net Income", "Net Income"),
    fleet: get(data.is, /^total - 43000\b/i, "Total - 43000 - Fleet Revenue", false),
    cars: get(data.is, /total car count/i, "Total Car Count", false),
    passes: get(data.is, /unlimited passes/i, "Unlimited Passes", false),
  };
  // Other income/expense other than interest, depreciation and income tax (implementation costs,
  // rent, gains/losses on asset sales, ...). Positive = income.
  const otherNet = both((k) => I.otherIncome[k] - (I.otherExpense[k] - I.interest[k] - I.dep[k] - I.tax[k]));
  const ebit = both((k) => I.revenue[k] - I.cos[k] - I.opex[k] - I.ga[k] + otherNet[k] - I.dep[k]);
  const niCalc = both((k) => ebit[k] - I.interest[k] - I.tax[k]);
  ["py", "cy"].forEach((k) => {
    if (Math.abs(niCalc[k] - I.netIncome[k]) > 2) {
      warnings.push(`Income statement lines don't add to Net Income (${k.toUpperCase()} off by $${Math.round(niCalc[k] - I.netIncome[k]).toLocaleString()}).`);
    }
  });

  const B = {
    cash: get(data.bs, /^cash/i, "Cash"),
    ar: get(data.bs, /accounts receivable/i, "Accounts receivable"),
    inventory: get(data.bs, /^inventory/i, "Inventory & site supplies"),
    prepaid: get(data.bs, /^prepaid/i, "Prepaid expenses & deposits", false),
    tca: get(data.bs, /^total current assets$/i, "Total current assets"),
    netPPE: get(data.bs, /^net property/i, "Net property & equipment"),
    accDep: get(data.bs, /accumulated depreciation/i, "Less: accumulated depreciation", false),
    otherAssets: get(data.bs, /^total other assets$/i, "Total other assets", false),
    ta: get(data.bs, /^total assets$/i, "TOTAL ASSETS"),
    ap: get(data.bs, /^accounts payable/i, "Accounts payable"),
    cc: get(data.bs, /^credit cards? payable/i, "Credit cards payable", false),
    accrued: get(data.bs, /^accrued/i, "Accrued liabilities & taxes", false),
    deferred: get(data.bs, /^deferred revenue/i, "Deferred revenue", false),
    leases: get(data.bs, /operating lease liabilit/i, "Operating lease liabilities", false),
    debt: get(data.bs, /notes payable|long-term debt/i, "Notes payable & long-term debt, net"),
    tl: get(data.bs, /^total liabilities$/i, "Total liabilities"),
    owners: get(data.bs, /^owners/i, "Owners' capital, draws & APIC", false),
    re: get(data.bs, /^retained earnings/i, "Retained earnings"),
    home: get(data.bs, /home office|intercompany funding/i, "Home office / intercompany funding", false),
    te: get(data.bs, /^total equity$/i, "Total equity"),
    tle: get(data.bs, /^total liabilities (&|and) equity$/i, "TOTAL LIABILITIES & EQUITY", false),
  };
  const bs = (k) => {
    const o = {};
    for (const [name, v] of Object.entries(B)) o[name] = v[k];
    o.grossPPE = o.netPPE - o.accDep;
    o.otherCA = o.tca - o.cash - o.ar - o.inventory - o.prepaid;
    o.otherLiab = o.tl - o.ap - o.cc - o.accrued - o.deferred - o.leases - o.debt;
    o.otherEq = o.te - o.owners - o.re - o.home;
    o.otherNCA = o.ta - o.tca - o.netPPE - o.otherAssets; // anything between the subtotals
    o.otherAssets += o.otherNCA;
    return o;
  };
  const bal = { py: bs("py"), cy: bs("cy") };
  ["py", "cy"].forEach((k) => {
    if (Math.abs(bal[k].ta - (bal[k].tl + bal[k].te)) > 2) {
      warnings.push(`Balance sheet doesn't balance (${k.toUpperCase()}: assets − liabilities − equity = $${Math.round(bal[k].ta - bal[k].tl - bal[k].te).toLocaleString()}).`);
    }
  });

  const mem = membershipRevenue(data);
  const single = singleWashRevenue(data);
  const is = (k) => ({
    revenue: I.revenue[k], cos: I.cos[k], labor: I.labor[k], opex: I.opex[k], ga: I.ga[k],
    otherNet: otherNet[k], dep: I.dep[k], ebit: ebit[k], interest: I.interest[k], extinguish: I.extinguish[k],
    tax: I.tax[k], netIncome: I.netIncome[k], fleet: I.fleet[k], cars: I.cars[k], passes: I.passes[k],
    memberRev: mem[k], singleRev: single[k],
  });

  return { warnings, years: fiscalYears(data), is: { py: is("py"), cy: is("cy") }, bs: bal };
}
