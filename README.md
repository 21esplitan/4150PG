# CleanCar Financial Analysis Dashboard

A Progressive Web App (PWA) that turns one CleanCar location's financial statements into a financial statement analysis dashboard. Built for the 4150 final project.

**Team:** Deacon Colwell, Tanner Esplin, Jacob Ostler, Wade Philips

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
| — | **Client memo** (Deliverable 2) | Wade Philips |

Each owner documents their process (inputs, workbook cells/tabs used, formulas, assumptions, sources) so #4 and #5 can be built from it.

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
- [ ] Cost of equity via **CAPM** (risk-free rate, market risk premium, beta)
- [ ] **Pure-play beta** from comparable public companies
- [ ] **Hamada** unlevering and relevering to the site's capital structure
- [ ] Cost of debt via **yield to maturity**
- [ ] Capital-structure weights and the final WACC
- [ ] Market inputs shown with their sources

#### 2. Three-statement forecast
- [ ] Forecast **income statement**
- [ ] Forecast **balance sheet** with an **external funds needed (EFN)** plug
- [ ] **Cash flow statement** derived from the forecast
- [ ] **Free cash flow**

#### 3. Short-term asset management
- [ ] **DSO**, **DIO**, **DPO**
- [ ] **Cash conversion cycle**
- [ ] Benchmark comparison and gaps
- [ ] Credit-policy change analysis

#### 4. Recommendations
- [ ] Specific, quantified recommendations with dollar impact where measurable

---

## Requirements checklist

- [ ] Installable **PWA** (web app manifest + service worker)
- [ ] Hosted at a **public web address**
- [ ] Reads the workbook in the browser, with **no network calls carrying client data**
- [ ] Works with a future year's workbook in the same layout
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
app/
  index.html          Dashboard page (Content-Security-Policy blocks all network requests)
  css/styles.css
  js/
    main.js           Reads the uploaded workbook and passes data to each section
    xlsx-reader.js    Dependency-free .xlsx reader (runs in the browser)
    statements.js     Finds statement lines by label: Income Statement A/B/D, Balance Sheet A/B/C
    wacc.js           #1 WACC calculations (pure functions)
    wacc-ui.js        #1 WACC dashboard section
  tests/index.html    Unit tests (local development only)
scripts/
  make_dummy.py       Makes a scrambled copy of a workbook that is safe to share (run it yourself)
```

**Adding a section (#2, #3):** create `js/<name>.js` (calculations) and `js/<name>-ui.js` exporting
`mount<Name>(rootElement)` that returns `{ setData(data) }`, then register it in `js/main.js`.
Use `pick(data.is, ...)` / `pick(data.bs, ...)` from `statements.js` to read lines by label.

## Running locally

ES modules need a local web server (opening `index.html` directly won't work):

```bash
cd ~/Desktop/4150PG
python3 -m http.server 8765 --bind 127.0.0.1
```

- App: http://127.0.0.1:8765/app/
- Tests: http://127.0.0.1:8765/app/tests/ (add `?wb=/<dummy file>.xlsx` to also load a dummy workbook)

## Deployment

_TBD (e.g., GitHub Pages, Netlify, or Vercel)._
