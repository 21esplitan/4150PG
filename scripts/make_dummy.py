#!/usr/bin/env python3
"""
make_dummy.py - make a scrambled copy of a CleanCar workbook that is safe to share.

Run this YOURSELF in Terminal, on your own Mac. It never sends anything anywhere.

    python3 scripts/make_dummy.py --scrub-text "Data_PL,Data_BS"
        (no file name: a Finder window opens so you can pick the workbook;
         the copy is saved next to it as dummy_<name>.xlsx)

    python3 scripts/make_dummy.py <real workbook>.xlsx <output>.xlsx   (or give the paths yourself)

What it keeps
  - Every sheet, including hidden ones (e.g. Data_PL, Data_BS), in the same order and visibility
  - Every label, row and column position, and all formulas (so totals recompute from fake inputs)
  - Dates, and whole numbers that look like years (1990-2100) or months (1-12)
  - Columns whose header is an account/ID label ("Account", "Acct #", "GL Account No", "ID", "Code")

What it changes
  - Every typed-in number: multiplied by one secret random factor, then +/- random noise per cell.
    The factor is never printed or saved, so the real figures cannot be worked back out.
  - Percent-formatted cells get noise only (so 25% stays a plausible percentage).
  - Removes cell comments, document properties (author, company, etc.), and pivot-table caches,
    which can hold copies of the real data.
  - Saved formulas have no stored results, so OPEN THE OUTPUT IN EXCEL AND SAVE IT ONCE.

Optional
  --scrub-text "Data_PL,Data_BS"   Replace text in those sheets (below the header row) with
                                   placeholders like "Text_0042". The same text always gets the
                                   same placeholder, so groupings still work.
  --keep "Data_PL:A,B;Sheet2:C"    Never change these columns (e.g. account numbers).
  --noise 0.15                     Per-cell noise (default 15%).

Afterwards it prints a short check (counts only, no values) so you can confirm numbers changed.
Still open the dummy file and look through it before giving it to anyone.
"""

import argparse
import os
import random
import re
import sys
from datetime import date, datetime, time, timedelta

try:
    import openpyxl
except ImportError:
    sys.exit("openpyxl is not installed. Run:  python3 -m pip install --user openpyxl")

# Only identifier-style headers. Deliberately NOT "period"/"year"/"total", which often head real amounts.
ID_HEADER = re.compile(r"^\s*(gl\s*)?(account|acct)\s*(#|no\.?|num(ber)?|id|code)?\s*$|^\s*(id|code)\s*$", re.I)


def parse_keep(spec):
    keep = {}
    if not spec:
        return keep
    for part in spec.split(";"):
        part = part.strip()
        if not part:
            continue
        sheet, _, cols = part.partition(":")
        keep[sheet.strip()] = {c.strip().upper() for c in cols.split(",") if c.strip()}
    return keep


def header_row(ws, max_scan=15):
    """First row in the top of the sheet that has at least two text cells."""
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, max_scan)):
        texts = [c for c in row if isinstance(c.value, str) and c.value.strip()]
        if len(texts) >= 2:
            return row[0].row, {c.column_letter: c.value for c in texts}
    return None, {}


def looks_like_label_int(v):
    return isinstance(v, int) and (1990 <= v <= 2100 or 1 <= v <= 12)


def scramble_number(v, scale, noise, is_percent, rng):
    if v == 0:
        return v
    factor = (1 + rng.uniform(-noise, noise)) * (1 if is_percent else scale)
    new = v * factor
    if isinstance(v, int):
        new = int(round(new))
        if new == 0:
            new = 1 if v > 0 else -1
        return new
    return round(new, 4 if is_percent else 2)


REF = re.compile(r"(?:'((?:[^']|'')+)'|([A-Za-z0-9_.]+))!\$?([A-Z]{1,3})\$?\d*(?::\$?([A-Z]{1,3})\$?\d*)?")
STRING_LIT = re.compile(r'"(?:[^"]|"")*"')
SHEET_REF = re.compile(r"(?:'(?:[^']|'')+'|[A-Za-z0-9_.]+)!")
CELL_REF = re.compile(r"\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?\d+:\$?\d+")
OWN_REF = re.compile(r"(?<![A-Za-z0-9_])\$?([A-Z]{1,3})\$?\d+(?::\$?([A-Z]{1,3})\$?\d+)?(?![A-Za-z0-9_(])")
NUMBER = re.compile(r"(?<![A-Za-z_])\d+(?:\.\d+)?")
HARMLESS = {"365", "360", "12", "100", "1000", "52", "30", "31", "7", "4"}


def referenced_columns(wb, sheets):
    """Columns of `sheets` that formulas anywhere in the workbook point at (e.g. SUMIFS criteria ranges)."""
    from openpyxl.utils import column_index_from_string, get_column_letter
    cols = {s: set() for s in sheets}
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if not (isinstance(c.value, str) and c.value.startswith("=")):
                    continue
                found = [((q.replace("''", "'") if q else p), c1, c2) for q, p, c1, c2 in REF.findall(c.value)]
                # Unqualified refs (no "Sheet!") point at the formula's own sheet, e.g. SUMIFS(D5:D9,$H$5:$H$9,"Included")
                if ws.title in cols:
                    own = SHEET_REF.sub("\0", STRING_LIT.sub("", c.value))
                    for m in OWN_REF.finditer(own):
                        if m.start() > 0 and own[m.start() - 1] == "\0":
                            continue  # this one had a sheet prefix; handled above
                        found.append((ws.title, m.group(1), m.group(2) or ""))
                for name, c1, c2 in found:
                    if name in cols:
                        a = column_index_from_string(c1)
                        b = column_index_from_string(c2) if c2 else a
                        for i in range(min(a, b), max(a, b) + 1):
                            cols[name].add(get_column_letter(i))
    return cols


def has_typed_numbers(formula):
    """True if a formula contains typed-in numbers that could be real figures (e.g. =12500+3400)."""
    f = STRING_LIT.sub("", formula)
    f = SHEET_REF.sub("", f)
    f = CELL_REF.sub("", f)
    for n in NUMBER.findall(f):
        if n in HARMLESS:
            continue
        try:
            x = float(n)
        except ValueError:
            continue
        if x >= 13 or ("." in n and x not in (0.5,)):
            return True
    return False


def pick_file():
    """Open a macOS 'choose file' window, starting in ~/Documents/CleanCar if it exists."""
    import subprocess
    start = os.path.expanduser("~/Documents/CleanCar")
    loc = ' default location (POSIX file "%s")' % start if os.path.isdir(start) else ""
    script = 'POSIX path of (choose file with prompt "Pick the REAL workbook to scramble"%s)' % loc
    try:
        out = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    except FileNotFoundError:
        sys.exit("No file given, and the file picker is only available on a Mac.")
    path = out.stdout.strip()
    if out.returncode != 0 or not path:
        sys.exit("No file picked. Nothing was changed.")
    return path


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", nargs="?", help="real workbook (.xlsx); omit to pick it in a Finder window")
    ap.add_argument("output", nargs="?", help="where to save the dummy copy (default: dummy_<name>.xlsx next to the input)")
    ap.add_argument("--noise", type=float, default=0.15)
    ap.add_argument("--scrub-text", default="", help='comma-separated sheet names, e.g. "Data_PL,Data_BS"')
    ap.add_argument("--keep", default="", help='columns to leave alone, e.g. "Data_PL:A,B;Data_BS:A"')
    args = ap.parse_args()

    src = os.path.abspath(os.path.expanduser(args.input)) if args.input else ""
    if not src or not os.path.isfile(src):
        if src:
            print("Could not find: %s\nPick the workbook in the window that opens..." % src)
        src = pick_file()
    if args.output:
        dst = os.path.abspath(os.path.expanduser(args.output))
    else:
        dst = os.path.join(os.path.dirname(src), "dummy_" + os.path.basename(src))
    if src == dst:
        sys.exit("Output must be a different file from the input.")
    if not src.lower().endswith((".xlsx", ".xlsm")):
        sys.exit("Input must be an .xlsx or .xlsm file.")

    rng = random.SystemRandom()  # unpredictable; nothing is seeded or saved
    scale = rng.choice([rng.uniform(0.55, 0.85), rng.uniform(1.15, 1.45)])  # never close to 1.0
    keep = parse_keep(args.keep)
    scrub_sheets = {s.strip() for s in args.scrub_text.split(",") if s.strip()}
    text_map = {}

    wb = openpyxl.load_workbook(src, data_only=False)  # keep formulas as formulas

    # Strip document properties that can identify the company or people.
    p = wb.properties
    for attr in ("creator", "lastModifiedBy", "title", "subject", "description",
                 "keywords", "category", "identifier", "contentStatus"):
        try:
            setattr(p, attr, None)
        except Exception:
            pass

    # Text columns that formulas look up (e.g. a "Line Item" column used by SUMIFS) must not be
    # scrubbed, or the statements would show $0. Other text (vendors, memos) still gets scrubbed.
    lookup_cols = referenced_columns(wb, scrub_sheets) if scrub_sheets else {}

    report = []
    flagged = []
    for ws in wb.worksheets:
        try:
            ws._pivots = []  # pivot caches can contain copies of the source data
        except Exception:
            pass

        hdr_row, headers = header_row(ws)
        id_cols = {col for col, text in headers.items() if ID_HEADER.search(str(text))}
        keep_cols = keep.get(ws.title, set()) | id_cols
        text_keep = keep_cols | lookup_cols.get(ws.title, set())

        changed = kept = formulas = texts_scrubbed = typed = 0
        for row in ws.iter_rows():
            for c in row:
                if c.comment is not None:
                    c.comment = None
                v = c.value
                if v is None:
                    continue
                if isinstance(v, str):
                    if v.startswith("="):
                        formulas += 1
                        if has_typed_numbers(v):
                            typed += 1
                            flagged.append("%s!%s" % (ws.title, c.coordinate))
                    elif ws.title in scrub_sheets and (hdr_row is None or c.row > hdr_row) \
                            and c.column_letter not in text_keep:
                        if v not in text_map:
                            text_map[v] = "Text_%04d" % (len(text_map) + 1)
                        c.value = text_map[v]
                        texts_scrubbed += 1
                    continue
                if isinstance(v, bool) or isinstance(v, (datetime, date, time, timedelta)):
                    continue
                if not isinstance(v, (int, float)):
                    continue
                if c.column_letter in keep_cols or looks_like_label_int(v):
                    kept += 1
                    continue
                is_pct = "%" in (c.number_format or "")
                c.value = scramble_number(v, scale, args.noise, is_pct, rng)
                changed += 1

        report.append((ws.title, ws.sheet_state, changed, kept, formulas, typed, texts_scrubbed,
                       sorted(keep_cols), sorted(lookup_cols.get(ws.title, set()) - keep_cols)))

    wb.save(dst)

    print("\nSaved dummy workbook to: %s\n" % dst)
    print("%-26s %-8s %9s %5s %8s %13s %8s  %s" % ("Sheet", "Visible", "Scrambled", "Kept", "Formulas",
                                                   "Typed-in nums", "Scrubbed", "Text kept for lookups"))
    for title, state, ch, kp, fm, ty, sc, cols, lk in report:
        print("%-26s %-8s %9d %5d %8d %13d %8d  %s" % (title[:26], state, ch, kp, fm, ty, sc, ",".join(lk) or "-"))
    if flagged:
        print("\nFormulas with typed-in numbers (cell addresses only). These numbers were NOT scrambled.")
        print("Open these cells and check whether they hold real figures:")
        for i in range(0, min(len(flagged), 60), 6):
            print("   " + "  ".join(flagged[i:i + 6]))
        if len(flagged) > 60:
            print("   ... and %d more" % (len(flagged) - 60))
    print("\nNext steps:")
    print("  1. Open the dummy file in Excel and press Save once (so formula results are stored).")
    print("  2. Check the Income Statement and Balance Sheet show numbers (not all $0).")
    print("  3. Look through every sheet, including hidden ones, and confirm no real figures or names remain.")
    print("  4. Only then copy the dummy file into the 4150PG folder.\n")


if __name__ == "__main__":
    main()
