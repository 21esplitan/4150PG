// Shared display helpers for every dashboard section. No DOM state, no network.

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const bad = (x) => x === null || x === undefined || !Number.isFinite(x);

export const fmtPct = (x, d = 2) => (bad(x) ? "—" : (x * 100).toFixed(d) + "%");
export const fmtNum = (x, d = 2) =>
  bad(x) ? "—" : x.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtUsd = (x) => (bad(x) ? "—" : (x < 0 ? "-$" : "$") + Math.abs(Math.round(x)).toLocaleString());
// Accounting style for statement tables: (1,234) for negatives, "–" for zero.
export const fmtAcct = (x) => {
  if (bad(x)) return "—";
  const r = Math.round(x);
  if (r === 0) return "–";
  return r < 0 ? "(" + Math.abs(r).toLocaleString() + ")" : r.toLocaleString();
};
export const fmtDays = (x) => (bad(x) ? "—" : x.toFixed(1));

// Inputs are typed as strings; blank means "not entered".
export const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
export const pct = (v) => (num(v) === null ? null : num(v) / 100);
export const ok = (...xs) => xs.every((x) => x !== null && x !== undefined && Number.isFinite(x));

export const kpi = (label, value, sub = "") =>
  `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ""}</div>`;

// Small localStorage wrapper for ASSUMPTIONS only (never workbook data).
export function store(key, fallback) {
  return {
    load() {
      try {
        const v = JSON.parse(localStorage.getItem(key));
        return v && typeof v === "object" ? v : fallback();
      } catch (_) {
        return fallback();
      }
    },
    save(v) {
      try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) { /* storage full or disabled */ }
    },
  };
}
