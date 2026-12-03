// App entry point: reads the uploaded workbook in the browser and hands the figures to each section.
// No network calls are made with the data (and the page's Content-Security-Policy blocks them).

import { readWorkbook } from "./xlsx-reader.js";
import { extractCleanCar } from "./statements.js";
import { mountWacc } from "./wacc-ui.js";

const fileInput = document.getElementById("file");
const status = document.getElementById("file-status");
const dropZone = document.getElementById("drop-zone");

const sections = [mountWacc(document.getElementById("section-wacc"))];
// Tanner (#2 forecast) and Jacob (#3 working capital): mount your sections here, e.g.
//   sections.push(mountForecast(document.getElementById("section-forecast")));
// Each section object needs a setData(data) method.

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
    document.getElementById("site-title").textContent = data.title;
  } catch (err) {
    status.className = "status error";
    status.textContent = err.message || String(err);
  }
}

fileInput.addEventListener("change", () => handleFile(fileInput.files[0]));
["dragenter", "dragover"].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove("drag"); }));
dropZone.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
