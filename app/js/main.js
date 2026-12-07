// App entry point: reads the uploaded workbook in the browser and hands the figures to each section.
// No network calls are made with the data (and the page's Content-Security-Policy blocks them).

import { readWorkbook } from "./xlsx-reader.js";
import { extractCleanCar } from "./statements.js";
import { mountWacc } from "./wacc-ui.js";
import { mountForecast } from "./forecast-ui.js";
import { mountWorkingCapital } from "./working-capital-ui.js";
import { mountSummary } from "./summary-ui.js";
import { mountCompare } from "./company-ui.js";
import { applyTheme } from "./theme.js";

applyTheme();

const fileInput = document.getElementById("file");
const status = document.getElementById("file-status");
const dropZone = document.getElementById("drop-zone");
const $ = (id) => document.getElementById(id);

// Sections announce their results with events (WACC -> working capital and summary; forecast and
// working capital -> summary), so the listeners are mounted first.
const summary = mountSummary($("section-summary"));
const workingCapital = mountWorkingCapital($("section-working-capital"));
const forecast = mountForecast($("section-forecast"));
const wacc = mountWacc($("section-wacc"));
const compare = mountCompare($("section-compare"));
const sections = [summary, wacc, forecast, workingCapital, compare];
// To add a section: mountX(element) returning { setData(data) }, then push it onto `sections`.

async function handleFile(file) {
  if (!file) return;
  status.className = "status";
  status.textContent = "Reading " + file.name + " on this device…";
  try {
    const wb = await readWorkbook(file);
    const data = extractCleanCar(wb);
    sections.forEach((s) => s.setData(data));
    status.className = "status ok";
    status.textContent = "Loaded: " + data.title + " (" + file.name + "). Data stays in this browser tab.";
    // "CleanCar #12 Location" -> "CleanCar - Location" in the header.
    $("site-title").textContent = data.title.replace(/^(CleanCar)\s*#\s*\d+\s*[-–]?\s*/i, "$1 - ");
    $("replace-file").hidden = false;
    $("replace-file").title = "Loaded " + file.name + ". Data stays in this browser tab.";
    document.body.classList.add("loaded");
    fileInput.value = ""; // so choosing the same file again reloads it
  } catch (err) {
    console.error(err);
    status.className = "status error";
    document.body.classList.remove("loaded"); // show the upload box again so the error is visible
    status.textContent = err.message || String(err);
  }
}

fileInput.addEventListener("change", () => handleFile(fileInput.files[0]));
["dragenter", "dragover"].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove("drag"); }));
dropZone.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));

// ---------- Tabs ----------
// One section is shown at a time. The address-bar hash (#wacc, #forecast, #working-capital) remembers
// the tab, so links, refresh and the browser's back button work.
const tabs = [...document.querySelectorAll(".tabs [data-tab]")];
function showTab() {
  const current = tabs.find((t) => t.getAttribute("href") === location.hash) || tabs[0];
  tabs.forEach((t) => {
    const on = t === current;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", on ? "true" : "false");
    $(t.dataset.tab).hidden = !on;
  });
}
window.addEventListener("hashchange", () => { showTab(); window.scrollTo({ top: 0 }); });
showTab();

// ---------- Progressive Web App ----------
// The service worker caches the app's own files so it installs and runs offline.
// It never sees the workbook: the file is read with the File API and never fetched.
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker not registered:", e));
}

let installPrompt = null;
const installBtn = $("install");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installBtn.hidden = true;
});
window.addEventListener("appinstalled", () => { installBtn.hidden = true; });

const net = $("net-status");
const showNet = () => { net.textContent = navigator.onLine ? "" : "Offline: the app still works"; };
window.addEventListener("online", showNet);
window.addEventListener("offline", showNet);
showNet();
