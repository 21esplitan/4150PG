// Look of the dashboard: "classic" (the original layout) or "foam" (aqua, rounded, car-wash feel).
// Only the choice is remembered, in this browser's localStorage. No workbook data is stored.

const KEY = "cleancar.theme";
const THEMES = { classic: "Classic look", foam: "Fresh foam look" };

export function currentTheme() {
  try {
    const t = localStorage.getItem(KEY);
    return t in THEMES ? t : "classic";
  } catch (_) {
    return "classic";
  }
}

export function applyTheme(t = currentTheme()) {
  document.body.classList.toggle("theme-foam", t === "foam");
  const color = t === "foam" ? "#0a8fb0" : "#1b2430";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  document.querySelectorAll("[data-action=theme]").forEach((b) => {
    b.textContent = t === "foam" ? "Switch to classic look" : "Try the fresh foam look";
    b.setAttribute("aria-pressed", t === "foam" ? "true" : "false");
  });
}

export function toggleTheme() {
  const next = currentTheme() === "foam" ? "classic" : "foam";
  try { localStorage.setItem(KEY, next); } catch (_) { /* storage disabled: the choice lasts until reload */ }
  applyTheme(next);
}
