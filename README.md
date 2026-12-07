# CleanCar Financial Analysis Dashboard

A Progressive Web App (PWA) that turns one CleanCar location's financial statements into a financial statement analysis dashboard. Built for the 4150 final project.

**Team:** Deacon Colwell, Tanner Esplin, Jacob Ostler, Wade Phillips

> **Privacy:** All client data is processed **in the browser only**. The app never sends the workbook or any figures to a server or an AI service.

---

## Key dates

| Date | Deliverable | Points |
|---|---|---|
| **Dec 7** (in class) | Working application and live demo | 40 |
| **Dec 10, 11:59 PM** | Client memo (PDF) | 40 |
| **Dec 10, 11:59 PM** | Repo files packet (.zip or GitHub link in memo) | 20 |
| | **Total** | **100** |

One submission per team.

---

## Team roles

Work is split by the assignment's learning objectives.

| # | Learning objective | Owner |
|---|---|---|
| 1 | **Cost of capital (WACC):** CAPM, pure-play beta with Hamada unlevering/relevering, yield to maturity, capital-structure weights | Deacon Colwell |
| 2 | **Three-statement forecast:** integrated IS/BS/CFS with an EFN plug, free cash flow | Tanner Esplin |
| 3 | **Short-term asset management:** DSO, DIO, DPO, cash conversion cycle, benchmark gaps, credit-policy changes | Jacob Ostler |
| 4 | **Recommendations:** specific, quantified, defensible | _TBD, after #1–#3 processes are done_ |
| 5 | **Progressive Web App:** dashboard, in-browser-only data processing | _TBD, after #1–#3 processes are done_ |
| — | **Client memo** (Deliverable 2) | Wade Phillips |

Each owner documents their process (inputs, workbook cells/tabs used, formulas, assumptions, sources) so #4 and #5 can be built from it.

> **Status (Dec 4):** working first versions of #1, #2, #3, an executive summary with rules-based recommendations (#4)
> and the PWA shell (#5) are in `app/`. Section owners should review
> their section's method and assumptions, and replace example or default inputs with sourced values for the memo.

---

## What the app does

1. The user uploads the team's CleanCar workbook (`.xlsx`).
2. The app parses it **client-side** and builds the dashboard.
3. It must also work when CleanCar uploads **next year's statements in the same layout**, so nothing can be hard-coded to the current year's numbers.

### Workbook contents (input)
- Two fiscal years (October–September) of the site **income statement** and **balance sheet**
- **Monthly car counts** and **unlimited passes**
- Notes on how **company overhead and debt** are allocated to the site
- Hidden tabs **`Data_PL`** and **`Data_BS`** with the general-ledger detail behind each line

### Dashboard sections

#### 1. Cost of capital (WACC)
- [x] Cost of equity via **CAPM** (risk-free rate, market risk premium, beta)
- [x] **Pure-play beta** from comparable public companies
- [x] **Hamada** unlevering and relevering to the site's capital structure
- [x] Cost of debt via **yield to maturity**
- [x] Capital-structure weights and the final WACC
- [x] Market inputs shown with their sources
- [x] Enter sourced market inputs (risk-free rate, MRP, comparable betas and market values), gathered Dec 5, 2026; each source is in its row. Team choices (Dec 6): equity risk premium 4.62% (Damodaran trailing 12-month), no size premium, median beta of the five comps, cost of debt 8.76% (single-B market yield), site tax 0% (pass-through LLC) Mister Car Wash went private in mid-2026, so its beta is the pre-deal Bloomberg figure
- [ ] Re-check betas and market caps on the valuation date
- [x] **Fill from workbook** button: site tax rate = effective rate, or 0% for the pass-through LLCs; the agreed 8.76% cost of debt is kept and the workbook's implied rate (interest ÷ average debt) is shown only as a check
- [x] Site tax rate 0% (pass-through) and market-yield cost of debt, because the implied rate is too low for a site with weak interest coverage; explain both in the memo

#### 2. Three-statement forecast
- [x] Forecast **income statement** (percent of sales; revenue = unlimited members × price per member per month × 12, plus other revenue such as single washes; members and price each have their own growth rate; other revenue grows by a fixed dollar amount each year, $100,000 by default)
- [x] Forecast **balance sheet** with an **external funds needed (EFN)** plug (new debt or owner funding)
- [x] **Cash flow statement** derived from the forecast (indirect method; checked against the change in cash)
- [x] **Free cash flow**
- [x] Capex default is a maintenance level (5% of revenue, from Mister Car Wash's 2025 non-growth capex guidance), not depreciation; tax rate follows the Cost of Capital tab; lines with a negative base-year balance are held flat instead of growing with revenue; a note appears when last year's capex was negative (asset sales)
- [ ] Review the default assumptions (taken from the latest year) and explain the chosen ones in the memo

#### 3. Short-term asset management
- [x] **DSO**, **DIO**, **DPO**
- [x] **Cash conversion cycle**
- [x] Benchmark comparison and gaps (default benchmark: MCW FY2024 from the course file)
- [x] Credit-policy change analysis (Brigham method; uses the WACC from the Cost of Capital tab as the cost of capital); results under 0.1% of revenue are labeled "too small to matter"
- [x] Payables with a debit (negative) balance count as zero days of supplier credit; credit cards add only credit balances; days always use total cost of sales so they match the benchmark
- [ ] Confirm with the client why accounts payable and credit cards payable have debit balances in the real workbook

#### Overview (opening tab) and 4. Recommendations
- [x] One-screen executive overview: a headline sentence, four key measures (store-level margin, cash earnings ÷ interest, membership share, next year's outside funding), "What's working" / "What needs attention" lists, top 3 actions and a debt & funding box
- [x] Tile colors compare the site with the whole company when the company file is loaded, otherwise with last year; every company comparison on the overview uses the site's current year
- [x] Car-count trend and a site-vs-company chart; everything else (return on capital vs WACC, cash cycle, all recommendations, the memo verdict, member chart, unit economics, workbook check) in a collapsed Details section
- [x] Recommendations in three groups that are never ranked against each other: urgent (debt, funding), actions ranked by the profit they add a year, and one-time cash
- [x] "Print one page" prints the overview only
- [x] Short dollar figures (e.g. $1.25M, ($400K)) on executive views; results first on every tab, with inputs under "Edit assumptions"; the upload box collapses to a "Replace site file" button once a file is loaded
- [ ] Team reviews the recommendations and picks the ones for the memo

#### Site vs. company (optional second upload)
- [x] Upload the **company-wide (consolidated) workbook** on the Site vs. company tab; read only in the browser like the site file
- [x] Reads any layout with an "Account" / "Financial Row" header row and one column per year (calendar years, month columns, a "Total" column); rows found by label
- [x] Maps both files into common categories (site labor, chemicals & supplies, site operating costs, overhead, 4-wall income, operating EBITDA) because the account numbers and layouts differ
- [x] Scorecard: site vs. company on cost ratios, margins, membership share, growth, leverage and DSO, with the **dollar value of each gap** at the company's rate
- [x] Defaults to the site's latest fiscal year, paired with the company year that overlaps it most, and says how many months overlap; both can be changed
- [x] Company debt ÷ assets leaves out right-of-use lease assets (the site file doesn't carry leased sites); "biggest gap" is a cost line, never the 4-wall total; overhead is shown for context, not graded; warns when the company's monthly and annual revenue totals differ
- [x] Revenue per location (number of locations is an input, default 30) and the site's share of company revenue
- [x] Overview picks up the comparison: a verdict sentence, a compact site-vs-company table, and recommendations sized to the company average (labor, chemicals & supplies, site operating costs, membership share), replacing the generic labor and membership rules so nothing is counted twice
- [ ] Check the overhead mapping (which company accounts count as G&A) against the real file
- [ ] The real company file's "Total Liabilities" line leaves out long-term loans, so its balance sheet doesn't balance; ask the client for a corrected export or note it in the memo

---

## Requirements checklist

- [x] Installable **PWA** (web app manifest + service worker; works offline after the first visit)
- [ ] Hosted at a **public web address** (see Deployment)
- [x] Reads the workbook in the browser, with **no network calls carrying client data**
- [x] Works with a future year's workbook in the same layout (lines found by label; fiscal years read from headers)
- [ ] Classmates can open the link and run it with our file during the demo

---

## Reference materials

These are on Canvas. **Do not commit the team workbook or other confidential client files to this repo.**

- MCW Financials and Ratios.xlsx
- Car_Wash_MA_Report_2024.pdf
- Raymond James Industry Analysis (car_wash_insight).pdf
- Consolidated Financials(1).xlsx
- Team workbook: Canvas → Groups → *our team* → Files → Final Project

The company figures are real and unaudited, with names changed. Keep the workbook within the team.

---

## Client memo (due Dec 10)

Addressed to CleanCar management about our location:
- What the dashboard shows
- What we recommend, and the dollar impact where we can measure it
- Market inputs used (risk-free rate, market risk premium, comparable companies) **and their sources**
- Link to this GitHub repository

---

## Project structure

Plain HTML/CSS/JavaScript (ES modules). No build step, no libraries, no outside network calls.

```
index.html              Redirects the site root to app/ (for GitHub Pages)
app/
  index.html            Dashboard page (Content-Security-Policy blocks all network requests)
  manifest.webmanifest  PWA manifest (name, icons, standalone display)
  sw.js                 Service worker: caches the app's own files for install/offline. Never sees the workbook.
  icons/                App icons (192, 512, maskable)
  fonts/                Newsreader and IBM Plex Sans (SIL Open Font License) for the Fresh Foam look; served from this repo, nothing loads from outside
  css/styles.css
  js/
    main.js                 Reads the uploaded workbook, passes data to each section, registers the service worker
    format.js               Shared number formatting and assumption storage
    xlsx-reader.js          Dependency-free .xlsx reader (runs in the browser)
    statements.js           Finds statement lines by label; coreFigures() = summary IS/BS; monthly car counts
    summary.js / summary-ui.js                Overview: headline, key measures, flags, actions, charts, details
    wacc.js / wacc-ui.js                      #1 Cost of capital
    forecast.js / forecast-ui.js              #2 Three-statement forecast, EFN, cash flow, FCF
    working-capital.js / working-capital-ui.js  #3 DSO, DIO, DPO, CCC, benchmark gaps, credit policy
    company.js / company-ui.js                Site vs. company: reads the consolidated workbook, common categories, scorecard
  tests/index.html      Unit tests (local development only)
scripts/
  make_dummy.py       Makes a scrambled copy of a workbook that is safe to share (run it yourself)
                      For the company-wide workbook add --names-file (see the top of the script)
```

**Adding a section:** create `js/<name>.js` (calculations) and `js/<name>-ui.js` exporting
`mount<Name>(rootElement)` that returns `{ setData(data) }`, then register it in `js/main.js`.
Use `pick(data.is, ...)` / `pick(data.bs, ...)` from `statements.js` to read lines by label.

## Running locally

ES modules need a local web server (opening `index.html` directly won't work):

```bash
cd ~/Desktop/4150PG
python3 -m http.server 8765 --bind 127.0.0.1
```

- App: http://127.0.0.1:8765/app/
- Tests: http://127.0.0.1:8765/app/tests/ (add `?wb=/<dummy file>.xlsx` to also load a dummy workbook,
  and `&co=/<company dummy file>.xlsx` for the company-wide one)

## Deployment

GitHub Pages (free for public repos). The repo owner (21esplitan) turns it on once:

1. GitHub → the 4150PG repo → **Settings → Pages**.
2. Source: **Deploy from a branch** → branch **main**, folder **/ (root)** → Save.
3. After a minute the app is live at `https://21esplitan.github.io/4150PG/` (the root redirects to `/app/`).

Every push to `main` redeploys. When app files change, bump `VERSION` in `app/sw.js` so installed copies update.
Pages serves only the code: the workbook is never uploaded, so nothing confidential is hosted.

**Check the PWA in Chrome:** open the live URL → DevTools → Application → Manifest / Service workers, or use the
**Install app** button in the header (or the install icon in the address bar).
