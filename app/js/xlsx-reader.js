// Minimal, dependency-free .xlsx reader.
//
// Privacy: the workbook is read from the user's disk into browser memory and parsed here.
// Nothing is uploaded, and no third-party library sees the data.
//
// Usage:
//   const wb = await readWorkbook(file);          // file = File/Blob from <input type="file">
//   wb.sheetNames                                  // ["Income Statement", ...] (hidden sheets included)
//   wb.sheet("Balance Sheet").get("B8")            // cached value Excel saved for that cell
//
// Values are the results Excel stored when the file was last saved (formulas are not recalculated).

const utf8 = new TextDecoder("utf-8");

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readZipDirectory(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This is not a valid .xlsx file.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("The .xlsx file appears to be damaged.");
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = utf8.decode(buf.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { method, compSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { dv, entries };
}

async function readEntry(buf, dv, entry) {
  const off = entry.localOffset;
  if (dv.getUint32(off, true) !== 0x04034b50) throw new Error("The .xlsx file appears to be damaged.");
  const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
  const data = buf.subarray(start, start + entry.compSize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflateRaw(data);
  throw new Error("Unsupported compression in .xlsx file (method " + entry.method + ").");
}

const els = (node, local) => Array.from(node.getElementsByTagNameNS("*", local));
const first = (node, local) => node.getElementsByTagNameNS("*", local)[0] || null;

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Could not parse the workbook XML.");
  return doc;
}

function resolvePath(base, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1).concat(target.split("/"));
  const out = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
}

function textOf(si) {
  // Shared string: plain <t>, or rich text runs <r><t>; skip phonetic hints <rPh>.
  return els(si, "t")
    .filter((t) => !(t.parentNode && t.parentNode.localName === "rPh"))
    .map((t) => t.textContent)
    .join("");
}

export function splitAddress(addr) {
  const m = /^([A-Z]+)(\d+)$/.exec(addr);
  if (!m) throw new Error("Bad cell address: " + addr);
  return { col: m[1], row: Number(m[2]) };
}

export class Sheet {
  constructor(name, state, cells, maxRow) {
    this.name = name;
    this.state = state; // "visible" | "hidden" | "veryHidden"
    this.cells = cells; // Map "B8" -> value
    this.maxRow = maxRow;
  }
  get(addr) {
    return this.cells.has(addr) ? this.cells.get(addr) : null;
  }
  value(col, row) {
    return this.get(col + row);
  }
}

export class Workbook {
  constructor(sheets) {
    this.sheets = sheets; // Map name -> Sheet
  }
  get sheetNames() {
    return Array.from(this.sheets.keys());
  }
  sheet(name) {
    if (this.sheets.has(name)) return this.sheets.get(name);
    const lower = name.toLowerCase();
    for (const [n, s] of this.sheets) if (n.toLowerCase() === lower) return s;
    return null;
  }
}

export async function readWorkbook(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const { dv, entries } = readZipDirectory(buf);
  const readText = async (path) => {
    const e = entries.get(path);
    return e ? utf8.decode(await readEntry(buf, dv, e)) : null;
  };

  const wbXml = await readText("xl/workbook.xml");
  if (!wbXml) throw new Error("This file has no workbook inside. Is it an Excel .xlsx file?");
  const wbDoc = parseXml(wbXml);

  const relsXml = await readText("xl/_rels/workbook.xml.rels");
  const rels = new Map();
  if (relsXml) {
    for (const r of els(parseXml(relsXml), "Relationship")) {
      rels.set(r.getAttribute("Id"), resolvePath("xl/workbook.xml", r.getAttribute("Target")));
    }
  }

  const sstXml = await readText("xl/sharedStrings.xml");
  const sst = sstXml ? els(parseXml(sstXml), "si").map(textOf) : [];

  const sheets = new Map();
  for (const s of els(wbDoc, "sheet")) {
    const name = s.getAttribute("name");
    const state = s.getAttribute("state") || "visible";
    const rid = s.getAttribute("r:id") ||
      s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const path = rels.get(rid);
    const xml = path ? await readText(path) : null;
    const cells = new Map();
    let maxRow = 0;
    if (xml) {
      for (const c of els(parseXml(xml), "c")) {
        const addr = c.getAttribute("r");
        if (!addr) continue;
        const t = c.getAttribute("t");
        const v = first(c, "v");
        let value = null;
        if (t === "inlineStr") {
          const is = first(c, "is");
          value = is ? textOf(is) : "";
        } else if (v) {
          const raw = v.textContent;
          if (t === "s") value = sst[Number(raw)] ?? "";
          else if (t === "str" || t === "e") value = raw;
          else if (t === "b") value = raw === "1";
          else value = raw === "" ? null : Number(raw);
        }
        if (value === null || value === "") continue;
        cells.set(addr, value);
        const row = Number(/\d+$/.exec(addr)[0]);
        if (row > maxRow) maxRow = row;
      }
    }
    sheets.set(name, new Sheet(name, state, cells, maxRow));
  }
  return new Workbook(sheets);
}
