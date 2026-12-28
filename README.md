# Expense Tracker

Personal expense and income tracker. Installable web app (PWA) that works offline. All data stays on your device (IndexedDB); nothing is sent anywhere.

## Features
- The phone's Back button closes the open sheet instead of leaving the app; the bulk certificates table keeps an unsaved draft and its Add button always tells you what is missing
- Certificates account: the page explains any gap between the account balance and the total value of the certificates (opening balance not assigned, entries or transfers not tied to a certificate) and lets you list those entries; an unsaved bulk table shows up as a reminder with its total
- "Update to the latest version" button in Settings (clears cached app files, keeps your data)
- Account page: full history of one account for any period (entries and transfers with the balance after each, tap to edit), balance chart and in/out per month
- Certificates account: one deposit account holding any number of certificates, each with its own value, interest rate and payout schedule. Interest is calculated per certificate and added automatically as income (to another account or compounding), with totals across all certificates, per-certificate details and redemption. Add certificates one by one or in bulk (a row per certificate, or paste a list from Excel), and edit or delete several at once. "Edit as table" opens the same table pre-filled with your active certificates (value today, rate, rate is per, dates, payout frequency): change cells or whole columns (including the account each certificate pays its interest into), changed cells are highlighted, and one Save applies everything (new rows add certificates). Bulk add is a table (type or paste whole columns, paste from Excel). For every certificate you choose what the rate covers (per year, per 6 / 3 months, per month, or for the whole term) and how often interest is paid (monthly, quarterly, half-yearly, yearly or at maturity); nothing is assumed. Certificate charts (timeline from opening to maturity, values, maturity ladder, and the interest you will receive each month: stacked bars by certificate, a month list with the payouts behind it and totals per certificate, for 6, 12 or 24 months; the Home screen shows the interest still to come this month and next) that you can sort by maturity date, opening date, value or interest with the amount actually received
- Credit card limits: owed amount, available credit and usage bar per card (warns near and over the limit)
- First-run setup: enter each account and its starting balance before anything else
- Multiple accounts (salary, cash, credit card, other banks) with transfers between them and the balance of each account as of any date
- Quick entry of expenses and income with editable categories (Settings → Categories: add, edit, reorder, archive)
- Turn any paid entry into a recurring payment (tap the entry, then "Turn into a recurring payment"): the recurring payment form opens filled from the entry, and the entry counts as the payment of its month
- Recurring payments page: pick a month and see the total planned, paid and remaining; every payment with its amount, due day, account, category and status; sort, group by account or category, filter by account, category or status; list, calendar and charts views (planned vs paid per month, totals by account and category, biggest payments, month table, key numbers) with your choices saved
- Recurring payments (installments, bills) with a 12-month paid / unpaid grid; marking a month paid creates the matching expense automatically
- Home dashboard: net with month-over-month comparison, savings rate, daily average and month-end forecast, quick add (frequent categories, repeat last entry), per-category monthly budgets, 6-month trend, unpaid payments with one-tap Pay, entries grouped by day with filter and search, backup reminder
- Arabic (RTL) and English UI, light / dark / auto theme (Settings → General)
- Analytics: overview (net, savings rate, averages, quick insights, income vs expenses, top items) plus every expense item and every income item ranked by amount, share, entries, monthly average and change against the period before; tap an item for its monthly chart, what exactly the money went to (by note) and its biggest entries
- Analytics (earlier): variation of any category or income source over 3 / 6 / this year / custom range, repeatability (Regular / Irregular / Occasional), income vs expenses bars
- Backup and restore (JSON), CSV export

## Deploy to GitHub Pages
The production build is written to the repository root, which is what Pages serves (Settings → Pages → Deploy from a branch → `main` / root).
```
npm install
npm run build   # regenerates index.html + hashed assets in the repo root
git add -A && git commit -m "Build" && git push
```
Your app will be at `https://<you>.github.io/<repo>/`.

## Install on your phone
- **iPhone (Safari):** open the link → Share → Add to Home Screen
- **Android (Chrome):** open the link → menu → Install app / Add to Home screen

Open it once with internet so it can cache itself; after that it works offline.

## Your data
Data lives in the browser storage of the device where you use the app, so it is not shared between devices. Use **Settings → Export backup** regularly (and before changing phones or clearing browser data), then **Import backup** to restore.

## Develop
```
npm install
npm run dev     # local dev server (sources in src/)
npm test        # unit tests for the calculation logic
npm run build   # production build into the repo root
```

## Structure
- `src/logic.js` – pure calculation functions (totals, recurring status, analytics, dashboard helpers, budgets); covered by `tests/`
- `src/store.jsx`, `src/db.js` – state, reducer and IndexedDB persistence
- `src/i18n.js` – English / Arabic strings
- `src/Accounts.jsx`, `Home.jsx`, `Payments.jsx`, `Analytics.jsx`, `Settings.jsx`, `AddSheet.jsx`, `PaySheet.jsx` – screens
- `public/` – icons, manifest, service worker (copied to the root by the build)
