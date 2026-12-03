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
    sheetNames: wb.sheetNames,
  };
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
