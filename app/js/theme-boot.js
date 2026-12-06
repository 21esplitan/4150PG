// Runs before the page is drawn so the saved look (classic or foam) is there from the first paint.
// Reads only the look choice from localStorage.
try {
  if (localStorage.getItem("cleancar.theme") === "foam") document.documentElement.classList.add("theme-foam");
} catch (_) { /* storage disabled: classic look */ }
