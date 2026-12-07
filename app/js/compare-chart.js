// "Comparison" chart on the Cash & Funding tab: the user ticks up to three income statement or balance sheet
// lines and sees them as a line chart over the two actual years and every forecast year. Lines of very
// different size (millions next to thousands) go on a second, right-hand axis. Pure drawing code: it only
// reads the forecast result, and only the choice of lines is remembered (in this browser's localStorage).

import { esc, fmtShort, store } from "./format.js";

const MAX_LINES = 3;
const COLORS = ["#0f5ea8", "#e0662a", "#1d7a46"];
const PRESET = ["grossProfit", "ebit"];

// [key, label, group, value from a statement column, unit ("count" for a non-dollar line)]
const LINES = [
  ["revenue", "Revenue", "Income statement", (c) => c.is.revenue],
  ["cos", "Cost of sales", "Income statement", (c) => c.is.cos],
  ["grossProfit", "Gross profit", "Income statement", (c) => c.is.grossProfit],
  ["opex", "Operating expenses", "Income statement", (c) => c.is.opex],
  ["fourWall", "4-wall operating income", "Income statement", (c) => c.is.fourWall],
  ["ga", "General & administrative", "Income statement", (c) => c.is.ga],
  ["dep", "Depreciation", "Income statement", (c) => c.is.dep],
  ["ebit", "EBIT", "Income statement", (c) => c.is.ebit],
  ["interest", "Interest expense", "Income statement", (c) => c.is.interest],
  ["netIncome", "Net income", "Income statement", (c) => c.is.netIncome],
  ["members", "Unlimited members (count)", "Membership", (c) => c.is.members ?? c.is.passes, "count"],
  ["cash", "Cash", "Balance sheet", (c) => c.bs.cash],
  ["ar", "Accounts receivable", "Balance sheet", (c) => c.bs.ar],
  ["inventory", "Inventory & supplies", "Balance sheet", (c) => c.bs.inventory],
  ["netPPE", "Net property & equipment", "Balance sheet", (c) => c.bs.netPPE],
  ["ta", "Total assets", "Balance sheet", (c) => c.bs.ta],
  ["debt", "Notes payable & long-term debt", "Balance sheet", (c) => c.bs.debt],
  ["efn", "New funding needed (EFN)", "Balance sheet", (c) => (c.bs.efnDebt || 0) + (c.bs.efnEquity || 0)],
  ["tl", "Total liabilities", "Balance sheet", (c) => c.bs.tl],
  ["te", "Total equity", "Balance sheet", (c) => c.bs.te],
];
const BY_KEY = Object.fromEntries(LINES.map((l) => [l[0], l]));

const STORE = store("cleancar.forecast.compare.v1", () => ({ sel: PRESET }));

export function loadSelection() {
  const s = STORE.load()?.sel;
  const ok = Array.isArray(s) ? s.filter((k) => BY_KEY[k]).slice(0, MAX_LINES) : PRESET;
  return ok;
}
export function saveSelection(sel) { STORE.save({ sel }); }
export function toggleLine(sel, key, on) {
  const next = sel.filter((k) => k !== key);
  if (on && next.length < MAX_LINES) next.push(key);
  return next;
}
export const presetSelection = () => [...PRESET];

// 1, 2 or 5 times a power of ten, so the axis numbers stay clean.
function niceStep(x) {
  if (!(x > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}
function axisLabel(v, unit) {
  if (unit === "count") return Math.round(v).toLocaleString("en-US");
  if (v === 0) return "$0";
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1e6) return s + "$" + +(a / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return s + "$" + +(a / 1e3).toFixed(1) + "K";
  return s + "$" + Math.round(a);
}

// Puts each line on the left or right axis: a line joins an axis only if it is within about 10x of what is
// already there; otherwise it takes the other axis.
function assignAxes(series) {
  const maxAbs = (x) => Math.max(1, ...x.vals.map(Math.abs));
  const ax = [{ max: 0, lines: [], unit: "$" }, { max: 0, lines: [], unit: "$" }];
  const add = (a, i, x) => { a.lines.push(x); a.max = Math.max(a.max, maxAbs(x)); x.axis = i; };
  const counts = series.filter((x) => x.unit === "count"), money = series.filter((x) => x.unit !== "count");
  if (counts.length) {
    // A member count is not dollars, so it gets an axis of its own; any dollar lines share the other one.
    money.forEach((x) => add(ax[0], 0, x));
    const i = money.length ? 1 : 0;
    ax[i].unit = "count";
    counts.forEach((x) => add(ax[i], i, x));
  } else {
    money.forEach((x) => {
      const m = maxAbs(x);
      const ratio = (a) => (a.max ? Math.max(m, a.max) / Math.min(m, a.max) : 1);
      let pick;
      if (!ax[0].lines.length) pick = 0;
      else if (ratio(ax[0]) <= 10) pick = 0;
      else if (!ax[1].lines.length || ratio(ax[1]) <= 10) pick = 1;
      else pick = ratio(ax[0]) <= ratio(ax[1]) ? 0 : 1;
      add(ax[pick], pick, x);
    });
  }
  return ax.filter((a) => a.lines.length);
}

// Both axes get the same number of steps above and below zero, so the zero line and gridlines match.
function scaleAxes(axes) {
  axes.forEach((a) => {
    const all = a.lines.flatMap((s) => s.vals);
    a.lo = Math.min(0, ...all); a.hi = Math.max(0, ...all);
    a.step0 = niceStep((a.hi - a.lo) / 4);
    a.neg = Math.ceil(-a.lo / a.step0 - 1e-9); a.pos = Math.ceil(a.hi / a.step0 - 1e-9);
  });
  const neg = Math.max(...axes.map((a) => a.neg)), pos = Math.max(1, ...axes.map((a) => a.pos));
  axes.forEach((a) => {
    a.step = niceStep(Math.max(neg ? -a.lo / neg : 0, pos ? a.hi / pos : 0));
    a.bot = -neg * a.step; a.top = pos * a.step;
  });
  return { neg, pos };
}

const show = (sr, v) => (sr.unit === "count" ? Math.round(v).toLocaleString("en-US") : fmtShort(v));

export function compareChart(r, sel) {
  const cols = [...r.actual, ...r.forecast];
  const nAct = r.actual.length;
  const hasMembers = cols.some((c) => (c.is.members ?? c.is.passes) > 0);
  const picker = ["Income statement", "Membership", "Balance sheet"].filter((g) => g !== "Membership" || hasMembers).map((g) => `
      <h4>${g}</h4>` + LINES.filter((l) => l[2] === g).map(([k, name]) => {
    const i = sel.indexOf(k);
    const full = i < 0 && sel.length >= MAX_LINES;
    return `<label${full ? ' class="off"' : ""}><input type="checkbox" data-cmp="${k}"${i >= 0 ? " checked" : ""}${full ? " disabled" : ""}><span class="sw${i >= 0 ? " c" + i : ""}"></span>${esc(name)}</label>`;
  }).join("")).join("");

  const series = sel.map((k, i) => ({ k, name: BY_KEY[k][1], col: COLORS[i], unit: BY_KEY[k][4] || "$", vals: cols.map((c) => BY_KEY[k][3](c)) }))
    .filter((s) => s.vals.every(Number.isFinite));
  let body = `<div class="cmp-empty">Tick up to ${MAX_LINES} lines on the left, or use the preset.</div>`, note = "";
  if (series.length) {
    const axes = assignAxes(series);
    scaleAxes(axes);
    const two = axes.length === 2;
    const W = 700, H = 320, m = { l: 62, r: two ? 62 : 22, t: 22, b: 30 };
    const X = (i) => m.l + (i / (cols.length - 1)) * (W - m.l - m.r);
    const Y = (v, a) => m.t + ((a.top - v) / (a.top - a.bot)) * (H - m.t - m.b);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparison of the lines you chose, by year">`;
    s += `<rect x="${X(nAct - 1).toFixed(1)}" y="${m.t}" width="${(W - m.r - X(nAct - 1)).toFixed(1)}" height="${H - m.t - m.b}" fill="#eef3f9" opacity=".75"/>`;
    s += `<text x="${(X(nAct - 1) + 8).toFixed(1)}" y="${m.t + 12}" font-size="11" fill="#6b7a8a">forecast</text>`;
    const a0 = axes[0];
    for (let v = a0.bot; v <= a0.top + a0.step / 2; v += a0.step) {
      const y = Y(v, a0).toFixed(1), zero = Math.abs(v) < a0.step / 1000;
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="${zero ? "#8a96a6" : "#e1e6ed"}"/>`;
      axes.forEach((a, ai) => {
        const val = a.bot + (v - a0.bot) / a0.step * a.step;
        const col = a.lines.length === 1 ? a.lines[0].col : "#5d6b7c";
        s += ai === 0
          ? `<text x="${m.l - 8}" y="${(+y + 4).toFixed(1)}" font-size="11" fill="${col}" text-anchor="end">${axisLabel(Math.abs(val) < a.step / 1000 ? 0 : val, a.unit)}</text>`
          : `<text x="${W - m.r + 8}" y="${(+y + 4).toFixed(1)}" font-size="11" fill="${col}" text-anchor="start">${axisLabel(Math.abs(val) < a.step / 1000 ? 0 : val, a.unit)}</text>`;
      });
    }
    cols.forEach((c, i) => { s += `<text x="${X(i).toFixed(1)}" y="${H - 8}" font-size="11" fill="#5d6b7c" text-anchor="middle">${esc(c.label)}</text>`; });
    const ends = [];
    series.forEach((sr) => {
      const a = axes[sr.axis === axes.length - 1 && two ? 1 : 0];
      const pts = sr.vals.map((v, i) => [X(i), Y(v, a)]);
      const seg = (from, to, dash) => `<polyline fill="none" stroke="${sr.col}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="6 5"' : ""} points="${pts.slice(from, to + 1).map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}"/>`;
      s += seg(0, nAct - 1, false) + seg(nAct - 1, pts.length - 1, true);
      pts.forEach((p, i) => {
        s += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.6" fill="${i < nAct ? sr.col : "#fff"}" stroke="${sr.col}" stroke-width="2"><title>${esc(sr.name)}, ${esc(cols[i].label)}: ${esc(show(sr, sr.vals[i]))}</title></circle>`;
      });
      const last = pts[pts.length - 1];
      ends.push({ x: last[0], y: last[1] - 10, text: show(sr, sr.vals[sr.vals.length - 1]), col: sr.col });
    });
    ends.sort((p, q) => p.y - q.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach((e) => { s += `<text x="${e.x.toFixed(1)}" y="${e.y.toFixed(1)}" font-size="12" font-weight="700" fill="${e.col}" text-anchor="end">${esc(e.text)}</text>`; });
    body = s + "</svg>";
    note = two
      ? `Left axis: ${axes[0].lines.map((l) => esc(l.name)).join(", ")}. Right axis: ${axes[1].lines.map((l) => esc(l.name)).join(", ")}. ${axes[1].unit === "count" ? "Members are a count, not dollars, so they get their own scale." : "The lines are very different in size, so each side has its own dollar scale."}`
      : axes[0].unit === "count" ? "Member count." : "All lines share one dollar scale.";
    note += " Solid dots are actual years; hollow dots are forecast.";
  }
  const legend = series.map((x, qi) => `<span><i class="c${qi}"></i>${esc(x.name)}${series.length && new Set(series.map((q) => q.axis)).size > 1 ? ` (${x.axis === 0 ? "left" : "right"} axis)` : ""}</span>`).join("");
  return `
    <figure class="chart cmp-chart">
      <figcaption><span class="chart-title">Comparison</span><span class="legend">${legend}</span></figcaption>
      <div class="cmp-presets"><button type="button" class="secondary${sel.join() === PRESET.join() ? " on" : ""}" data-cmp-preset="1">Gross profit vs EBIT</button><button type="button" class="secondary" data-cmp-clear="1">Clear</button></div>
      <div class="cmp-layout">
        <div class="cmp-pick">${picker}</div>
        <div class="cmp-plot">${body}<p class="cmp-note">${note}</p></div>
      </div>
    </figure>`;
}
