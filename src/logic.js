// Pure calculation helpers (no DOM, no React) so they can be unit tested with node --test.

export const pad2 = (n) => String(n).padStart(2, '0');
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export const currentMonth = (d = new Date()) => monthOf(isoDate(d));

export function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad2((idx % 12) + 1)}`;
}

export function monthRange(from, to) {
  const out = [];
  let m = from;
  while (m <= to && out.length < 600) {
    out.push(m);
    m = addMonths(m, 1);
  }
  return out;
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');

export function totals(txs, month) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, net: income - expense };
}

export function categoryShares(txs, month, type = 'expense') {
  const map = new Map();
  let sum = 0;
  for (const t of txs) {
    if (t.type !== type || monthOf(t.date) !== month) continue;
    map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amount);
    sum += t.amount;
  }
  return [...map.entries()]
    .map(([categoryId, total]) => ({ categoryId, total, share: sum ? total / sum : 0 }))
    .sort((a, b) => b.total - a.total);
}

// ---- recurring payments -------------------------------------------------

export const payKey = (recId, month) => `${recId}|${month}`;

export function recurringStatus(rec, month, payments, nowMonth) {
  if (month < rec.startMonth || (rec.endMonth && month > rec.endMonth)) return 'none';
  if (payments[payKey(rec.id, month)]) return 'paid';
  return month <= nowMonth ? 'unpaid' : 'upcoming';
}

export function yearPlan(recurring, payments, txs, year, nowMonth) {
  let planned = 0;
  let paid = 0;
  for (const rec of recurring) {
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${pad2(m)}`;
      const status = recurringStatus(rec, month, payments, nowMonth);
      if (status === 'none') continue;
      planned += rec.amount;
      if (status === 'paid') {
        const tx = txs.find((t) => t.id === payments[payKey(rec.id, month)].txId);
        paid += tx ? tx.amount : rec.amount;
      }
    }
  }
  return { planned, paid };
}

export function unpaidForMonth(recurring, payments, month, nowMonth) {
  return recurring
    .filter((rec) => recurringStatus(rec, month, payments, nowMonth) === 'unpaid')
    .map((rec) => ({ rec, overdue: month < nowMonth }));
}

// How urgent an unpaid payment is: overdue (past month or past its due day),
// soon (due within 7 days) or later.
export function dueBucket(rec, month, nowMonth, today) {
  if (month < nowMonth) return 'overdue';
  const todayDay = Number(today.slice(8, 10));
  const due = Math.min(rec.dueDay || 1, 28);
  if (due < todayDay) return 'overdue';
  if (due - todayDay <= 7) return 'soon';
  return 'later';
}

export const BUCKET_ORDER = { overdue: 0, soon: 1, later: 2 };

// ---- analytics ----------------------------------------------------------

export function monthlySeries(txs, months, type, categoryId = 'all') {
  const idx = new Map(months.map((m, i) => [m, i]));
  const out = months.map(() => 0);
  for (const t of txs) {
    if (t.type !== type) continue;
    if (categoryId !== 'all' && t.categoryId !== categoryId) continue;
    const i = idx.get(monthOf(t.date));
    if (i !== undefined) out[i] += t.amount;
  }
  return out;
}

export function describe(values) {
  if (!values.length) return { avg: 0, min: 0, max: 0, std: 0 };
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const std = Math.sqrt(values.reduce((a, b) => a + (b - avg) ** 2, 0) / values.length);
  return { avg, min: Math.min(...values), max: Math.max(...values), std };
}

export function repeatability(values) {
  const total = values.length;
  const nonZero = values.filter((v) => v > 0);
  const present = nonZero.length;
  const stats = describe(nonZero);
  const cv = stats.avg ? stats.std / stats.avg : 0;
  const presence = total ? present / total : 0;
  let label = 'No data';
  if (present > 0) {
    if (presence >= 0.8 && cv <= 0.25) label = 'Regular';
    else if (presence < 0.5) label = 'Occasional';
    else label = 'Irregular';
  }
  return { present, total, presence, cv, label };
}

// ---- home dashboard -----------------------------------------------------

// Percentage change from prev to cur, or null when there is nothing to compare with.
export function pctChange(cur, prev) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

// Share of income that was kept (0..100). null when there is no income.
export function savingsRate(income, expense) {
  if (!(income > 0)) return null;
  return Math.round(((income - expense) / income) * 100);
}

// Daily average and end-of-month forecast. Only meaningful for the running month.
export function spendPace(expense, month, today) {
  if (monthOf(today) !== month || !(expense > 0)) return null;
  const day = Number(today.slice(8, 10));
  const dim = daysInMonth(month);
  const daily = expense / day;
  return { daily, forecast: expense + daily * (dim - day), daysLeft: dim - day };
}

// Entries grouped by date, newest first, with per-day income / expense totals.
export function groupByDate(txs) {
  const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date));
  const groups = [];
  for (const t of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.date === t.date) last.items.push(t);
    else groups.push({ date: t.date, items: [t], income: 0, expense: 0 });
    const g = groups[groups.length - 1];
    if (t.type === 'income') g.income += t.amount;
    else g.expense += t.amount;
  }
  return groups;
}

// Most used categories over the last `days` days, for one-tap quick add.
export function frequentCategories(txs, type, today, days = 90, n = 4) {
  const since = addDays(today, -days);
  const count = new Map();
  for (const t of txs) {
    if (t.type !== type || t.date < since) continue;
    const c = count.get(t.categoryId) || { n: 0, last: '' };
    c.n += 1;
    if (t.date > c.last) c.last = t.date;
    count.set(t.categoryId, c);
  }
  return [...count.entries()]
    .sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last))
    .slice(0, n)
    .map(([categoryId]) => categoryId);
}

export function lastEntry(txs) {
  let best = null;
  for (const t of txs) if (!best || t.date >= best.date) best = t;
  return best;
}

// Spend against each category's monthly budget. level: ok < 80%, warn < 100%, over >= 100%.
export function budgetStatus(categories, txs, month) {
  const spent = new Map();
  for (const t of txs) {
    if (t.type === 'expense' && monthOf(t.date) === month) {
      spent.set(t.categoryId, (spent.get(t.categoryId) || 0) + t.amount);
    }
  }
  return categories
    .filter((c) => c.type === 'expense' && c.budget > 0)
    .map((cat) => {
      const s = spent.get(cat.id) || 0;
      const ratio = s / cat.budget;
      return { cat, budget: cat.budget, spent: s, ratio, level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

// Whole days since the last backup, or null when never backed up.
export function daysSince(date, today) {
  if (!date) return null;
  return diffDays(date, today);
}

// ---- backup / export ----------------------------------------------------

export function isValidBackup(data) {
  if (!data || typeof data !== 'object') return false;
  return (
    ['categories', 'transactions', 'recurring', 'payments'].every((k) => k in data) &&
    Array.isArray(data.categories) &&
    Array.isArray(data.transactions) &&
    Array.isArray(data.recurring) &&
    typeof data.payments === 'object'
  );
}

export function toCsv(txs, categories, accounts = []) {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const accNames = new Map(accounts.map((a) => [a.id, a.name]));
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'type', 'category', 'amount', 'note', 'account'].join(',')];
  [...txs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((t) => rows.push([t.date, t.type, q(names.get(t.categoryId) || ''), t.amount, q(t.note), q(accNames.get(t.accountId) || '')].join(',')));
  return rows.join('\n');
}

// ---- accounts -----------------------------------------------------------
// An account's balance = opening balance + its income - its expenses
// + transfers in - transfers out, counted up to and including `asOf`.
// Credit cards are ordinary accounts whose balance is negative while money is owed.
// Transfers are not income or expenses, so reports are unaffected by them.

export function accountBalance(acc, txs, transfers, asOf) {
  let balance = acc.openingBalance || 0;
  for (const t of txs) {
    if (t.accountId !== acc.id || t.date > asOf) continue;
    balance += t.type === 'income' ? t.amount : -t.amount;
  }
  for (const tr of transfers) {
    if (tr.date > asOf) continue;
    if (tr.toId === acc.id) balance += tr.amount;
    if (tr.fromId === acc.id) balance -= tr.amount;
  }
  // value overrides: corrections logged when the balance had slipped and the cause was unknown
  for (const a of acc.adjustments || []) if (a.date <= asOf) balance += a.delta;
  return balance;
}

// What the account balance has to be for a typed figure: the balance itself, the amount owed on a card,
// or the amount still available on a card with a limit.
export function balanceFromInput(acc, mode, value) {
  if (mode === 'owed') return -value;
  if (mode === 'available') return value - (acc.creditLimit || 0);
  return value;
}

// Unpaid recurring payments of one account for `month` (YYYY-MM): money that is about to leave the account.
export function pendingForAccount(recs, payments, txs, accId, month) {
  const rows = recurringByMonth(recs.filter((r) => r.accountId === accId), payments, txs, Number(month.slice(0, 4)), month);
  return rows[Number(month.slice(5, 7)) - 1]?.left || 0;
}

// The opening balance that makes the account show `balance` on `date` (entries and transfers up to and including
// that date are kept as they are). Used to correct a wrong starting balance from a figure you know for sure.
export function openingFromBalance(acc, txs, transfers, date, balance) {
  const net = accountBalance({ ...acc, openingBalance: 0 }, txs, transfers, date);
  return Math.round((balance - net) * 100) / 100;
}

// Credit card against its limit: how much is owed, how much can still be used.
// available = limit + balance, so a card with a credit balance (overpaid) has more than its limit.
// Returns null for accounts that are not credit cards or have no limit set.
export function creditStatus(acc, balance) {
  const limit = acc.type === 'credit' ? acc.creditLimit || 0 : 0;
  if (!(limit > 0)) return null;
  const owed = Math.max(-balance, 0);
  const ratio = owed / limit;
  return { limit, owed, available: limit + balance, ratio, level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' };
}

// Balances of the active (non-archived) accounts plus the totals.
export function accountSummary(accounts, txs, transfers, asOf) {
  const rows = accounts.map((acc) => ({ acc, balance: accountBalance(acc, txs, transfers, asOf) }));
  const active = rows.filter((r) => !r.acc.archived);
  const assets = active.reduce((a, r) => a + Math.max(r.balance, 0), 0);
  const owed = active.reduce((a, r) => a + Math.max(-r.balance, 0), 0);
  const cards = active.map((r) => creditStatus(r.acc, r.balance)).filter(Boolean);
  return {
    rows,
    total: active.reduce((a, r) => a + r.balance, 0),
    assets,
    owed,
    hasLimits: cards.length > 0,
    availableCredit: cards.reduce((a, c) => a + Math.max(c.available, 0), 0),
  };
}

// Everything that moved money in or out of one account, newest first.
export function accountActivity(accId, txs, transfers, adjustments = []) {
  const items = [];
  for (const a of adjustments) items.push({ kind: 'adjust', id: a.id, date: a.date, delta: a.delta, adj: a });
  for (const t of txs) {
    if (t.accountId === accId) items.push({ kind: 'tx', id: t.id, date: t.date, delta: t.type === 'income' ? t.amount : -t.amount, tx: t });
  }
  for (const tr of transfers) {
    if (tr.toId === accId) items.push({ kind: 'transfer', id: tr.id, date: tr.date, delta: tr.amount, transfer: tr, otherId: tr.fromId });
    if (tr.fromId === accId) items.push({ kind: 'transfer', id: tr.id, date: tr.date, delta: -tr.amount, transfer: tr, otherId: tr.toId });
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

export function accountInUse(accId, txs, transfers, recurring = []) {
  return txs.some((t) => t.accountId === accId) || transfers.some((t) => t.fromId === accId || t.toId === accId) || recurring.some((r) => r.accountId === accId);
}

export const firstActiveAccount = (accounts) => (accounts.find((a) => !a.archived) || accounts[0] || {}).id;

// ---- account ledger (history of one account) ------------------------------

// Calendar day math is done in UTC on the y-m-d parts. A local day is not always 24 hours long (daylight saving
// makes some 23 or 25), so adding 24 hours to a local midnight can land on the same date and loop forever.
const dayMs = 86400000;
const dayNum = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / dayMs);
};
export const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
};
export const diffDays = (a, b) => dayNum(b) - dayNum(a);

// Every entry and transfer that touched the account between `from` and `to` (inclusive, '' = open ended),
// oldest first, each with the account balance right after it. `opening` is the balance before `from`.
export function accountLedger(acc, txs, transfers, from = '', to = '') {
  const all = accountActivity(acc.id, txs, transfers, acc.adjustments || []).reverse(); // oldest first (stable for same-day items)
  let running = acc.openingBalance || 0;
  const rows = [];
  let opening = running;
  for (const it of all) {
    if (from && it.date < from) {
      running += it.delta;
      opening = running;
      continue;
    }
    if (to && it.date > to) break;
    running += it.delta;
    rows.push({ ...it, balanceAfter: running });
  }
  const inTotal = rows.reduce((a, r) => a + (r.delta > 0 ? r.delta : 0), 0);
  const outTotal = rows.reduce((a, r) => a + (r.delta < 0 ? -r.delta : 0), 0);
  return { rows, opening, closing: opening + inTotal - outTotal, inTotal, outTotal };
}

// Balance over time for a chart: daily up to ~2 months, weekly up to ~13 months, monthly beyond.
export function balanceSeries(ledger, from, to) {
  if (!from || !to || from > to) return [];
  const span = diffDays(from, to);
  const step = span <= 62 ? 1 : span <= 400 ? 7 : 30;
  const points = [];
  let i = 0;
  let balance = ledger.opening;
  for (let d = from, guard = 0; guard < 1000; guard++) {
    const end = d > to ? to : d;
    while (i < ledger.rows.length && ledger.rows[i].date <= end) balance = ledger.rows[i++].balanceAfter;
    points.push({ date: end, value: balance });
    const next = addDays(d, step);
    if (end >= to || !(next > d)) break; // done, or the date failed to advance: never loop forever
    d = next;
  }
  return points;
}

// Money in / out per month for a list of ledger rows.
export function monthlyFlow(rows, months) {
  const idx = new Map(months.map((m, i) => [m, i]));
  const inn = months.map(() => 0);
  const out = months.map(() => 0);
  for (const r of rows) {
    const i = idx.get(monthOf(r.date));
    if (i === undefined) continue;
    if (r.delta > 0) inn[i] += r.delta;
    else out[i] += -r.delta;
  }
  return { income: inn, expense: out };
}

// Start of the period for a preset ('month' | '3m' | '6m' | 'year' | 'all').
export function periodRange(preset, today) {
  const m = monthOf(today);
  if (preset === 'month') return { from: `${m}-01`, to: today };
  if (preset === '3m') return { from: `${addMonths(m, -2)}-01`, to: today };
  if (preset === '6m') return { from: `${addMonths(m, -5)}-01`, to: today };
  if (preset === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  return { from: '', to: '' };
}

// ---- certificates and scheduled interest -----------------------------------
// A deposit account (type 'certificate') holds any number of certificates in `acc.certs`:
//   { id, name, openingAmount, rate (% per year), every: 'monthly'|'quarterly'|'semiannual'|'yearly'|'maturity',
//     firstDate (first payout), startDate (for 'maturity'), maturityDate?, payoutAccountId ('' = reinvest into the
//     certificate), paid: [dates], closed? }
// Each certificate is valued on its own: openingAmount plus the entries and transfers tagged with its `certId`
// (purchase, reinvested interest, redemption), so interest is calculated per certificate. The account balance
// is the ledger balance as usual (its opening balance is the sum of the certificates' opening amounts).
// Interest is credited as income entries, so it shows up in history, charts and analytics.

export const INTEREST_CATEGORY = 'i-interest';
export const EVERY_MONTHS = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };

// Same day of month n months later, clamped to the length of that month (31 Jan + 1 month = 28 Feb).
export function addMonthsToDate(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const target = addMonths(`${y}-${pad2(m)}`, n);
  return `${target}-${pad2(Math.min(d, daysInMonth(target)))}`;
}

export function monthsBetween(a, b) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma) + (db - da) / 30;
}

export const round2 = (n) => Math.round(n * 100) / 100;

// Value of one certificate up to and including `asOf`.
export function certBalance(acc, cert, txs, transfers, asOf) {
  let balance = cert.openingAmount || 0;
  for (const t of txs) {
    if (t.certId !== cert.id || t.accountId !== acc.id || t.date > asOf) continue;
    balance += t.type === 'income' ? t.amount : -t.amount;
  }
  for (const tr of transfers) {
    if (tr.certId !== cert.id || tr.date > asOf) continue;
    if (tr.toId === acc.id) balance += tr.amount;
    if (tr.fromId === acc.id) balance -= tr.amount;
  }
  return balance;
}

// Payout dates that are due (<= today) and not paid yet, oldest first.
export function dueInterestDates(cert, today) {
  if (!cert || cert.closed || !(cert.rate > 0)) return [];
  const paid = new Set(cert.paid || []);
  const out = [];
  if (cert.every === 'maturity') {
    if (cert.maturityDate && cert.maturityDate <= today && !paid.has(cert.maturityDate)) out.push(cert.maturityDate);
    return out;
  }
  const step = EVERY_MONTHS[cert.every];
  if (!step || !cert.firstDate) return [];
  for (let k = 0; k < 240; k++) {
    const d = addMonthsToDate(cert.firstDate, k * step);
    if (d > today || (cert.maturityDate && d > cert.maturityDate)) break;
    if (!paid.has(d)) out.push(d);
  }
  return out;
}

// What period the entered rate covers: per year (18% a year), per 6 months, per 3 months, per month, or for the
// whole term (45% over a 3-year certificate). It is separate from how often the interest is paid out.
export const RATE_BASES = ['year', 'half', 'quarter', 'month', 'term'];
const BASIS_MONTHS = { year: 12, half: 6, quarter: 3, month: 1 };

// Length in months of the period the rate covers (12 when the term is needed but its dates are missing).
export function rateBasisMonths(cert) {
  const basis = cert.rateBasis || 'year';
  if (basis === 'term') {
    const start = cert.startDate;
    return start && cert.maturityDate && cert.maturityDate > start ? monthsBetween(start, cert.maturityDate) : 12;
  }
  return BASIS_MONTHS[basis] || 12;
}

// The same rate expressed per year.
export const annualRate = (cert) => ((cert.rate || 0) * 12) / rateBasisMonths(cert);

// Interest for one payout: balance x rate x (months paid for / months the rate covers).
export function interestFor(cert, balance, date) {
  const payMonths = cert.every === 'maturity' ? monthsBetween(cert.startDate || date, date) : EVERY_MONTHS[cert.every];
  return round2((Math.max(balance, 0) * (cert.rate || 0) * payMonths) / (100 * rateBasisMonths(cert)));
}

// The next `n` payouts after `today`, estimated on `balance` (no compounding).
export function upcomingInterest(cert, balance, today, n = 6) {
  if (!cert || cert.closed || !(cert.rate > 0)) return [];
  const out = [];
  if (cert.every === 'maturity') {
    if (cert.maturityDate && cert.maturityDate > today) out.push({ date: cert.maturityDate, amount: interestFor(cert, balance, cert.maturityDate) });
    return out;
  }
  const step = EVERY_MONTHS[cert.every];
  if (!step || !cert.firstDate) return [];
  for (let k = 0; k < 480 && out.length < n; k++) {
    const d = addMonthsToDate(cert.firstDate, k * step);
    if (cert.maturityDate && d > cert.maturityDate) break;
    if (d > today) out.push({ date: d, amount: interestFor(cert, balance, d) });
  }
  return out;
}

export const nextInterest = (cert, balance, today) => upcomingInterest(cert, balance, today, 1)[0] || null;

// Every certificate of a deposit account valued on its own, plus the totals across all of them.
export function certSummary(acc, txs, transfers, today) {
  const horizon = addDays(today, 30);
  const rows = (acc.certs || []).map((cert) => {
    const balance = certBalance(acc, cert, txs, transfers, today);
    let earned = 0;
    for (const t of txs) if (t.certId === cert.id && t.autoInterest && t.date <= today) earned += t.amount;
    const upcoming = cert.closed ? [] : upcomingInterest(cert, balance, today, 6);
    return { cert, balance, earned, upcoming, next: upcoming[0] || null, yearly: cert.closed ? 0 : (balance * annualRate(cert)) / 100 };
  });
  const active = rows.filter((r) => !r.cert.closed);
  return {
    rows,
    value: active.reduce((a, r) => a + r.balance, 0),
    earned: rows.reduce((a, r) => a + r.earned, 0),
    yearly: active.reduce((a, r) => a + r.yearly, 0),
    next30: active.reduce((a, r) => a + r.upcoming.filter((u) => u.date <= horizon).reduce((x, u) => x + u.amount, 0), 0),
  };
}

// Credits all interest that has come due, certificate by certificate. Returns the same object when nothing
// was due, so callers can skip saving. Interest paid into the certificate itself compounds it.
export function accrueInterest(data, today) {
  let txs = data.transactions;
  let changed = false;
  const accounts = data.accounts.map((acc) => {
    if (acc.type !== 'certificate' || !acc.certs?.length) return acc;
    const certs = acc.certs.map((cert) => {
      const dates = dueInterestDates(cert, today);
      if (!dates.length) return cert;
      const paid = [...(cert.paid || [])];
      for (const d of dates) {
        const amount = interestFor(cert, certBalance(acc, cert, txs, data.transfers, d), d);
        if (amount > 0) {
          txs = [...txs, { id: newId(), type: 'income', amount, categoryId: INTEREST_CATEGORY, date: d, note: cert.name, accountId: cert.payoutAccountId || acc.id, certId: cert.id, sourceId: acc.id, autoInterest: true }];
        }
        paid.push(d);
      }
      changed = true;
      return { ...cert, paid };
    });
    return { ...acc, certs };
  });
  return changed ? { ...data, accounts, transactions: txs } : data;
}

// Adds or updates a certificate; the account's opening balance follows the certificates' opening amounts.
export function saveCert(data, accountId, cert) {
  const accounts = data.accounts.map((acc) => {
    if (acc.id !== accountId) return acc;
    const list = acc.certs || [];
    const certs = list.some((c) => c.id === cert.id) ? list.map((c) => (c.id === cert.id ? cert : c)) : [...list, cert];
    return { ...acc, certs, openingBalance: certs.reduce((a, c) => a + (c.openingAmount || 0), 0) };
  });
  return { ...data, accounts };
}

export function deleteCert(data, accountId, certId) {
  const used = data.transactions.some((t) => t.certId === certId) || data.transfers.some((t) => t.certId === certId);
  if (used) return data;
  const accounts = data.accounts.map((acc) => {
    if (acc.id !== accountId) return acc;
    const certs = (acc.certs || []).filter((c) => c.id !== certId);
    return { ...acc, certs, openingBalance: certs.reduce((a, c) => a + (c.openingAmount || 0), 0) };
  });
  return { ...data, accounts };
}

// Redeeming one certificate (fully or partly): `principal` leaves it, `received` lands in `toId`.
// More received than released is extra interest (income); less is a penalty (expense on the certificate).
export function redeemCertificate(data, { accountId, certId, principal, received, toId, date, note }) {
  const acc = data.accounts.find((a) => a.id === accountId);
  const cert = acc?.certs?.find((c) => c.id === certId);
  if (!cert || !(principal > 0) || !(received >= 0)) return data;
  const balance = certBalance(acc, cert, data.transactions, data.transfers, date);
  const released = Math.min(principal, Math.max(balance, 0));
  const closing = released >= balance - 0.005;
  const transfers = [...data.transfers];
  const txs = [...data.transactions];
  const moved = Math.min(received, released);
  if (toId !== accountId && moved > 0) transfers.push({ id: newId(), date, fromId: accountId, toId, amount: moved, certId, note: note || cert.name });
  if (received > released) txs.push({ id: newId(), type: 'income', amount: round2(received - released), categoryId: INTEREST_CATEGORY, date, note: note || cert.name, accountId: toId });
  if (received < released) txs.push({ id: newId(), type: 'expense', amount: round2(released - received), categoryId: 'c-other', date, note: note || cert.name, accountId, certId });
  const accounts = data.accounts.map((a) => (a.id === accountId ? { ...a, certs: a.certs.map((c) => (c.id === certId && closing ? { ...c, closed: true } : c)) } : a));
  return { ...data, accounts, transfers, transactions: txs };
}

// Older data kept a single certificate's terms on the account (`acc.interest`). Turn that into one
// certificate inside the account and tag the account's entries with it. Safe to run repeatedly.
export function migrateCertificates(data) {
  let changed = false;
  let txs = data.transactions;
  let transfers = data.transfers || [];
  const accounts = data.accounts.map((acc) => {
    if (acc.type !== 'certificate' || acc.certs) return acc;
    changed = true;
    const it = acc.interest;
    const { interest, ...rest } = acc;
    if (!it) return { ...rest, certs: [] };
    const certId = `${acc.id}-c1`;
    const cert = {
      id: certId, name: acc.name, openingAmount: acc.openingBalance || 0, rate: it.rate, every: it.every, firstDate: it.firstDate,
      startDate: it.startDate, maturityDate: it.maturityDate, payoutAccountId: !it.payoutAccountId || it.payoutAccountId === acc.id ? '' : it.payoutAccountId,
      paid: it.paid || [], closed: !!it.closed,
    };
    txs = txs.map((t) => (t.accountId === acc.id || t.sourceId === acc.id ? { ...t, certId } : t));
    transfers = transfers.map((t) => (t.fromId === acc.id || t.toId === acc.id ? { ...t, certId } : t));
    return { ...rest, certs: [cert] };
  });
  return changed ? { ...data, accounts, transactions: txs, transfers } : data;
}

// ---- bulk certificates ------------------------------------------------------

// A certificate from its terms. `startDate` is the day it was placed: the first interest is one period
// later. Unless `includePast`, interest that already came due before today is marked as handled
// (the user has already received and logged it), so only future payouts are credited.
export function buildCert({ name, value, rate, rateBasis = 'year', every, startDate, maturityDate, payoutAccountId }, today, includePast = false) {
  const cert = {
    id: newId(),
    name,
    openingAmount: value,
    rate,
    rateBasis,
    every,
    startDate,
    maturityDate: maturityDate || undefined,
    firstDate: every === 'maturity' ? undefined : addMonthsToDate(startDate, EVERY_MONTHS[every]),
    payoutAccountId: payoutAccountId || '',
    paid: [],
  };
  return includePast ? cert : { ...cert, paid: dueInterestDates(cert, today) };
}

export const saveCerts = (data, accountId, certs) => certs.reduce((acc, cert) => saveCert(acc, accountId, cert), data);

// Change the terms of several certificates at once. Only the keys present in `changes` are touched
// (rate, every, payoutAccountId, maturityDate). A new frequency re-anchors the schedule on the day
// the certificate was placed, starting after today. Certificates that cannot be re-anchored
// (no start date to anchor on) are skipped and counted.
export function bulkEditCerts(data, accountId, certIds, changes, today) {
  const ids = new Set(certIds);
  let skipped = 0;
  let edited = 0;
  const accounts = data.accounts.map((acc) => {
    if (acc.id !== accountId) return acc;
    const certs = (acc.certs || []).map((cert) => {
      if (!ids.has(cert.id) || cert.closed) return cert;
      let next = { ...cert };
      if (changes.rate !== undefined) next.rate = changes.rate;
      if (changes.payoutAccountId !== undefined) next.payoutAccountId = changes.payoutAccountId;
      if (changes.maturityDate !== undefined) next.maturityDate = changes.maturityDate || undefined;
      if (changes.rateBasis !== undefined) {
        // "for the whole term" needs both the opening and the maturity date to know how long the term is
        if (changes.rateBasis === 'term' && !(cert.startDate && next.maturityDate)) {
          skipped += 1;
          return cert;
        }
        next.rateBasis = changes.rateBasis;
      }
      if (changes.every !== undefined && changes.every !== cert.every) {
        const anchor = cert.startDate || cert.firstDate;
        if (!anchor || (changes.every === 'maturity' && !next.maturityDate)) {
          skipped += 1;
          return cert;
        }
        next.every = changes.every;
        if (changes.every === 'maturity') {
          next.startDate = anchor;
          next.firstDate = undefined;
        } else {
          const step = EVERY_MONTHS[changes.every];
          let k = 1;
          while (addMonthsToDate(anchor, k * step) <= today && k < 600) k++;
          next.startDate = cert.startDate || anchor;
          next.firstDate = addMonthsToDate(anchor, k * step);
        }
      }
      edited += 1;
      return next;
    });
    return { ...acc, certs };
  });
  return { data: { ...data, accounts }, edited, skipped };
}

// Deletes the unused ones among `certIds`; the rest (they have entries) stay.
export function deleteCerts(data, accountId, certIds) {
  let out = data;
  let deleted = 0;
  for (const id of certIds) {
    const before = out;
    out = deleteCert(out, accountId, id);
    if (out !== before) deleted += 1;
  }
  return { data: out, deleted, kept: certIds.length - deleted };
}

const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const westernDigits = (s) => s.replace(/[٠-٩]/g, (d) => String(EASTERN_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',');
const EVERY_WORDS = {
  monthly: ['monthly', 'month', 'm', '1', 'شهري', 'شهر', 'كل شهر'],
  quarterly: ['quarterly', 'quarter', 'q', '3', 'ربع سنوي', 'ربع', 'كل 3 شهور', 'كل ٣ شهور'],
  semiannual: ['semiannual', 'semi-annual', 'semi', 'half', '6', 'نصف سنوي', 'نصف', 'كل 6 شهور'],
  yearly: ['yearly', 'annual', 'annually', 'year', 'y', '12', 'سنوي', 'سنة', 'كل سنة'],
  maturity: ['maturity', 'at maturity', 'end', 'في آخر المدة', 'آخر المدة', 'اخر المدة', 'نهاية المدة', 'عند الاستحقاق'],
};
export function parseEvery(text) {
  const w = westernDigits(String(text || '')).trim().toLowerCase();
  return Object.keys(EVERY_WORDS).find((k) => EVERY_WORDS[k].includes(w)) || null;
}

export function parseDateText(text) {
  const w = westernDigits(String(text || '')).trim();
  let m = w.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  let y;
  let mo;
  let d;
  if (m) [, y, mo, d] = m;
  else if ((m = w.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    [, d, mo, y] = m; // day first
    if (y.length === 2) y = '20' + y;
  } else return null;
  const date = `${y}-${pad2(Number(mo))}-${pad2(Number(d))}`;
  return Number(mo) >= 1 && Number(mo) <= 12 && Number(d) >= 1 && Number(d) <= daysInMonth(`${y}-${pad2(Number(mo))}`) ? date : null;
}

// Lines of "value, rate, start date, frequency[, maturity date]" separated by tabs, commas, semicolons or |.
// Pasted from a spreadsheet this just works. Unreadable lines are counted, not guessed.
export function parseCertLines(text, today) {
  const rows = [];
  let skipped = 0;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells = line.split(/\t|;|\||,(?=\s*\D*\d{1,2}\s*,)|,(?!\d{3}\b)/).map((c) => c.trim());
    const value = parseFloat(westernDigits(cells[0] || '').replace(/[,\s]/g, ''));
    const rate = parseFloat(westernDigits(cells[1] || '').replace('%', '').replace(',', '.'));
    const startDate = cells[2] ? parseDateText(cells[2]) : today;
    const every = cells[3] ? parseEvery(cells[3]) : 'monthly';
    const maturityDate = cells[4] ? parseDateText(cells[4]) : '';
    if (!(value > 0) || !(rate > 0) || !startDate || !every || (cells[4] && !maturityDate)) {
      skipped += 1;
      continue;
    }
    rows.push({ value, rate, startDate, every, maturityDate: maturityDate || '' });
  }
  return { rows, skipped };
}

// ---- reading cells (typed or pasted) for the certificates table ----------------

// A rate typed with a decimal comma ("18,5") means 18.5; with both ("1,234.5") the comma is a thousands separator.
export function parseRateText(text) {
  const w = westernDigits(String(text ?? '')).replace(/[%\s]/g, '');
  const n = w.includes('.') ? parseFloat(w.replace(/,/g, '')) : parseFloat(w.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

export function parseNumberText(text) {
  const n = parseFloat(westernDigits(String(text ?? '')).replace(/[,\s%]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

const BASIS_WORDS = {
  year: ['year', 'yearly', 'annual', 'annually', 'per year', 'pa', 'p.a.', '12', 'سنوي', 'سنويا', 'سنويًا', 'في السنة', 'كل سنة'],
  half: ['half', 'half year', 'semiannual', 'semi-annual', 'per 6 months', '6', 'نصف سنوي', 'كل 6 شهور', 'كل ٦ شهور'],
  quarter: ['quarter', 'quarterly', 'per 3 months', '3', 'ربع سنوي', 'كل 3 شهور', 'كل ٣ شهور'],
  month: ['month', 'monthly', 'per month', '1', 'شهري', 'شهريا', 'شهريًا', 'في الشهر', 'كل شهر'],
  term: ['term', 'whole term', 'total', 'cumulative', 'over the term', 'المدة', 'المدة كلها', 'عن المدة', 'عن المدة كلها', 'كامل المدة', 'تراكمي', 'اجمالي', 'إجمالي'],
};
export function parseBasis(text) {
  const w = westernDigits(String(text || '')).trim().toLowerCase();
  return Object.keys(BASIS_WORDS).find((k) => BASIS_WORDS[k].includes(w)) || null;
}

// One table cell: returns the normalised text to keep, or null when the text cannot be read.
// col is 'value' | 'rate' | 'basis' | 'every' | 'startDate' | 'maturityDate'. Empty text clears a cell.
export function parseCertCell(col, text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  if (col === 'value' || col === 'rate') {
    const n = col === 'rate' ? parseRateText(raw) : parseNumberText(raw);
    return n > 0 ? String(n) : null;
  }
  if (col === 'basis') return parseBasis(raw);
  if (col === 'every') return parseEvery(raw);
  if (col === 'startDate' || col === 'maturityDate') return parseDateText(raw);
  if (col === 'name') return raw;
  return null;
}

// ---- certificate charts: sorting, timeline and maturity ladder -------------------

// Sort certificate rows (from certSummary) by 'maturity' date, 'opening' date or 'value'.
// Certificates without that date always go last, whichever direction is chosen.
export function sortCertRows(rows, key, dir = 'asc') {
  const numeric = key === 'value' || key === 'interest';
  const val = (r) => (key === 'value' ? r.balance : key === 'interest' ? r.yearly : key === 'opening' ? r.cert.startDate || '' : r.cert.maturityDate || '');
  const missing = (r) => !numeric && !val(r);
  return [...rows].sort((a, b) => {
    const ma = missing(a);
    const mb = missing(b);
    if (ma || mb) return ma === mb ? 0 : ma ? 1 : -1;
    const x = val(a);
    const y = val(b);
    const c = numeric ? x - y : x.localeCompare(y);
    return dir === 'asc' ? c : -c;
  });
}

// Positions (0..100 %) for a timeline of certificates from their opening date to their maturity date.
// A certificate without a maturity date runs off the right edge (`open`); without an opening date it starts at the left edge.
export function certTimeline(rows, today) {
  const starts = rows.map((r) => r.cert.startDate).filter(Boolean);
  const ends = rows.map((r) => r.cert.maturityDate).filter(Boolean);
  let from = [...starts, today].sort()[0];
  let to = [...ends, addMonthsToDate(today, 6)].sort().slice(-1)[0];
  if (diffDays(from, to) < 120) to = addDays(from, 120);
  const span = diffDays(from, to);
  const pct = (d) => Math.min(100, Math.max(0, (diffDays(from, d) / span) * 100));
  const bars = rows.map((r) => {
    const s = r.cert.startDate;
    const e = r.cert.maturityDate;
    const left = s ? pct(s) : 0;
    const right = e ? pct(e) : 100;
    const width = Math.max(right - left, 1.5);
    const elapsed = s && e && e > s ? Math.min(1, Math.max(0, diffDays(s, today) / diffDays(s, e))) : s && today >= s ? 1 : 0;
    return { id: r.cert.id, left, width, open: !e, noStart: !s, elapsed, matured: !!e && e <= today };
  });
  // axis labels: every January for long spans, otherwise the first of each quarter or month
  const ticks = [];
  const months = Math.round(span / 30.4);
  const step = months > 42 ? 12 : months > 15 ? 3 : 1;
  let m = monthOf(from);
  m = addMonths(m, 1);
  for (let guard = 0; guard < 400; guard++, m = addMonths(m, 1)) {
    const d = `${m}-01`;
    if (d > to) break;
    const mm = Number(m.slice(5, 7));
    if (step === 12 ? mm !== 1 : step === 3 ? (mm - 1) % 3 !== 0 : false) continue;
    ticks.push({ date: d, pct: pct(d), kind: mm === 1 ? 'year' : 'month' });
  }
  return { from, to, todayPct: pct(today), bars, ticks };
}

// How much matures when: buckets by month, quarter or year (by how far the maturities stretch), gaps included.
// Matured certificates that were not redeemed yet land in their own month and are flagged `due`.
export function maturityLadder(rows, today) {
  const withDate = rows.filter((r) => r.cert.maturityDate && !r.cert.closed);
  if (!withDate.length) return { unit: 'month', buckets: [] };
  const first = monthOf(withDate.map((r) => r.cert.maturityDate).sort()[0]);
  const last = monthOf(withDate.map((r) => r.cert.maturityDate).sort().slice(-1)[0]);
  const spanMonths = (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + (Number(last.slice(5)) - Number(first.slice(5))) + 1;
  const unit = spanMonths <= 14 ? 'month' : spanMonths <= 48 ? 'quarter' : 'year';
  const keyOf = (date) => {
    const y = date.slice(0, 4);
    const mo = Number(date.slice(5, 7));
    return unit === 'month' ? monthOf(date) : unit === 'quarter' ? `${y}-Q${Math.ceil(mo / 3)}` : y;
  };
  const nextKey = (k) => {
    if (unit === 'month') return addMonths(k, 1);
    if (unit === 'year') return String(Number(k) + 1);
    const [y, q] = k.split('-Q').map(Number);
    return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`;
  };
  const map = new Map();
  for (const r of withDate) {
    const k = keyOf(r.cert.maturityDate);
    const b = map.get(k) || { key: k, amount: 0, count: 0, due: false };
    b.amount += r.balance;
    b.count += 1;
    if (r.cert.maturityDate <= today) b.due = true;
    map.set(k, b);
  }
  const buckets = [];
  let k = keyOf(`${first}-01`);
  const lastKey = keyOf(`${last}-01`);
  for (let guard = 0; guard < 200; guard++) {
    buckets.push(map.get(k) || { key: k, amount: 0, count: 0, due: false });
    if (k === lastKey) break;
    k = nextKey(k);
  }
  return { unit, buckets };
}

// 1,250,000 -> "1.3M", 45,000 -> "45k", 800 -> "800" (for labels with little room).
export function fmtCompact(n) {
  const v = Math.abs(n);
  if (v >= 1e6) return `${(n / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (v >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(n));
}

// Why a certificates account's balance can differ from the total value of its certificates.
// The balance is the account's ledger; a certificate's value only counts its opening amount and the entries and
// transfers tied to it (purchase, reinvested interest, redemption). Anything else on the account is "not tied".
export function certReconcile(acc, txs, transfers, today) {
  const certs = acc.certs || [];
  const ids = new Set(certs.map((c) => c.id));
  const ledger = accountBalance(acc, txs, transfers, today);
  const certTotal = certs.reduce((a, c) => a + certBalance(acc, c, txs, transfers, today), 0);
  const openingGap = (acc.openingBalance || 0) - certs.reduce((a, c) => a + (c.openingAmount || 0), 0);
  let untiedEntries = 0;
  let untiedTransfers = 0;
  let untiedCount = 0;
  for (const t of txs) {
    if (t.accountId !== acc.id || t.date > today || ids.has(t.certId)) continue;
    untiedEntries += t.type === 'income' ? t.amount : -t.amount;
    untiedCount += 1;
  }
  for (const tr of transfers) {
    if (tr.date > today || ids.has(tr.certId)) continue;
    if (tr.toId === acc.id) untiedTransfers += tr.amount;
    else if (tr.fromId === acc.id) untiedTransfers -= tr.amount;
    else continue;
    untiedCount += 1;
  }
  return { ledger, certTotal, diff: ledger - certTotal, openingGap, untiedEntries, untiedTransfers, untiedCount };
}

// First payout date of a schedule anchored on `anchor` and paid every `every`, strictly after `today`
// (no back-dated interest is created when a schedule is re-anchored).
export function nextAnchoredDate(anchor, every, today) {
  const step = EVERY_MONTHS[every];
  if (!anchor || !step) return undefined;
  let k = 1;
  while (addMonthsToDate(anchor, k * step) <= today && k < 600) k++;
  return addMonthsToDate(anchor, k * step);
}

// Edit certificates from a table. `edits` are existing certificates with their new values
// ({ certId, name?, value?, rate, rateBasis, every, startDate, maturityDate }); `creates` are new rows
// (the terms buildCert takes). Changing the value of a certificate adjusts its starting value by the
// difference to what it is worth today, so the account balance follows. A new payout frequency or
// opening date re-anchors the schedule after today; nothing is back-dated and entries are never touched.
export function applyCertTable(data, accountId, { edits = [], creates = [] }, today, includePast = false) {
  let out = data;
  let updated = 0;
  let added = 0;
  for (const e of edits) {
    const acc = out.accounts.find((a) => a.id === accountId);
    const cert = acc?.certs?.find((c) => c.id === e.certId);
    if (!cert || cert.closed) continue;
    const next = { ...cert };
    if (e.name !== undefined && String(e.name).trim()) next.name = String(e.name).trim();
    if (e.value !== undefined) {
      const balance = certBalance(acc, cert, out.transactions, out.transfers, today);
      if (Math.abs(e.value - balance) > 0.004) next.openingAmount = round2((cert.openingAmount || 0) + e.value - balance);
    }
    if (e.rate !== undefined) next.rate = e.rate;
    if (e.rateBasis !== undefined) next.rateBasis = e.rateBasis;
    if (e.payoutAccountId !== undefined) next.payoutAccountId = e.payoutAccountId;
    if (e.maturityDate !== undefined) next.maturityDate = e.maturityDate || undefined;
    if (e.startDate !== undefined) next.startDate = e.startDate || undefined;
    const everyChanged = e.every !== undefined && e.every !== cert.every;
    const startChanged = e.startDate !== undefined && (e.startDate || undefined) !== cert.startDate;
    if (e.every !== undefined) next.every = e.every;
    if (next.every === 'maturity') {
      next.firstDate = undefined;
    } else if (everyChanged || startChanged) {
      next.firstDate = nextAnchoredDate(next.startDate || cert.firstDate, next.every, today) ?? cert.firstDate;
    }
    const keys = ['name', 'openingAmount', 'rate', 'rateBasis', 'every', 'startDate', 'maturityDate', 'firstDate', 'payoutAccountId'];
    if (keys.some((k) => next[k] !== cert[k])) {
      out = saveCert(out, accountId, next);
      updated += 1;
    }
  }
  for (const c of creates) {
    out = saveCert(out, accountId, buildCert(c, today, includePast));
    added += 1;
  }
  return { data: out, updated, added };
}

// ---- analytics: overview and item-by-item breakdown ----------------------------

// Income, expenses, net and savings rate over a list of months, with monthly averages.
export function periodTotals(txs, months) {
  const set = new Set(months);
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (!set.has(monthOf(t.date))) continue;
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  const n = months.length || 1;
  return { income, expense, net: income - expense, savingsRate: savingsRate(income, expense), avgIncome: income / n, avgExpense: expense / n };
}

// The same number of months right before `months` (to compare a period with the one before it).
export function previousMonths(months) {
  if (!months.length) return [];
  return monthRange(addMonths(months[0], -months.length), addMonths(months[0], -1));
}

// Every item (category) of one type over `months`: total, share, entries, monthly average, biggest single entry,
// the monthly amounts, and the change against `prevMonths`. Sorted by total, biggest first.
export function itemBreakdown(txs, months, type, prevMonths = []) {
  const idx = new Map(months.map((m, i) => [m, i]));
  const prevSet = new Set(prevMonths);
  const rows = new Map();
  const prev = new Map();
  let total = 0;
  for (const t of txs) {
    if (t.type !== type) continue;
    const m = monthOf(t.date);
    if (idx.has(m)) {
      let r = rows.get(t.categoryId);
      if (!r) {
        r = { categoryId: t.categoryId, total: 0, count: 0, max: 0, monthly: months.map(() => 0) };
        rows.set(t.categoryId, r);
      }
      r.total += t.amount;
      r.count += 1;
      r.max = Math.max(r.max, t.amount);
      r.monthly[idx.get(m)] += t.amount;
      total += t.amount;
    } else if (prevSet.has(m)) {
      prev.set(t.categoryId, (prev.get(t.categoryId) || 0) + t.amount);
    }
  }
  const n = months.length || 1;
  const list = [...rows.values()]
    .map((r) => ({ ...r, share: total ? r.total / total : 0, avgPerMonth: r.total / n, prevTotal: prev.get(r.categoryId) || 0, change: pctChange(r.total, prev.get(r.categoryId) || 0) }))
    .sort((a, b) => b.total - a.total);
  return { rows: list, total };
}

// What exactly the money in one item went to: entries grouped by their note (case and spacing ignored).
export function noteBreakdown(txs, months, type, categoryId) {
  const set = new Set(months);
  const groups = new Map();
  let total = 0;
  for (const t of txs) {
    if (t.type !== type || t.categoryId !== categoryId || !set.has(monthOf(t.date))) continue;
    const label = (t.note || '').trim();
    const key = label.toLowerCase();
    const g = groups.get(key) || { note: label, total: 0, count: 0 };
    g.total += t.amount;
    g.count += 1;
    groups.set(key, g);
    total += t.amount;
  }
  return [...groups.values()].map((g) => ({ ...g, share: total ? g.total / total : 0 })).sort((a, b) => b.total - a.total);
}

export function largestEntries(txs, months, type, categoryId, n = 5) {
  const set = new Set(months);
  return txs
    .filter((t) => t.type === type && t.categoryId === categoryId && set.has(monthOf(t.date)))
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
    .slice(0, n);
}

// Sort breakdown rows by 'total' | 'count' | 'avg' | 'change' (biggest first).
export function sortItems(rows, key) {
  const val = { total: (r) => r.total, count: (r) => r.count, avg: (r) => r.avgPerMonth, change: (r) => (r.change === null ? -Infinity : r.change) }[key] || ((r) => r.total);
  return [...rows].sort((a, b) => val(b) - val(a) || b.total - a.total);
}

// ---- expected interest, month by month ----------------------------------------

// The payouts of one certificate after `today` up to `endDate`, with amounts calculated on its current value.
// A certificate that pays its interest into itself compounds: each payout raises the value used for the next one.
export function projectPayouts(cert, balance, today, endDate) {
  const out = [];
  if (!cert || cert.closed || !(cert.rate > 0)) return out;
  let bal = balance;
  if (cert.every === 'maturity') {
    if (cert.maturityDate && cert.maturityDate > today && cert.maturityDate <= endDate) out.push({ date: cert.maturityDate, amount: interestFor(cert, bal, cert.maturityDate) });
    return out;
  }
  const step = EVERY_MONTHS[cert.every];
  if (!step || !cert.firstDate) return out;
  for (let k = 0; k < 600; k++) {
    const d = addMonthsToDate(cert.firstDate, k * step);
    if (d > endDate || (cert.maturityDate && d > cert.maturityDate)) break;
    if (d <= today) continue;
    const amount = interestFor(cert, bal, d);
    out.push({ date: d, amount });
    if (!cert.payoutAccountId) bal += amount;
  }
  return out;
}

// Interest expected in each of the next `months` months (this month first) over the given certificate rows
// ({ cert, balance }). Each month has its total and the payouts behind it (certificate, date, amount, account).
export function interestSchedule(rows, today, months = 12) {
  const first = monthOf(today);
  const keys = monthRange(first, addMonths(first, months - 1));
  const byMonth = new Map(keys.map((k) => [k, { key: k, total: 0, items: [] }]));
  const end = `${keys[keys.length - 1]}-31`;
  const perCert = new Map();
  for (const r of rows) {
    if (r.cert.closed) continue;
    for (const p of projectPayouts(r.cert, r.balance, today, end)) {
      const m = byMonth.get(monthOf(p.date));
      if (!m) continue;
      m.total += p.amount;
      m.items.push({ certId: r.cert.id, date: p.date, amount: p.amount, toId: r.cert.payoutAccountId || '', accId: r.accId });
      perCert.set(r.cert.id, (perCert.get(r.cert.id) || 0) + p.amount);
    }
  }
  const list = keys.map((k) => {
    const m = byMonth.get(k);
    m.items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
    m.total = round2(m.total);
    return m;
  });
  const total = round2(list.reduce((a, m) => a + m.total, 0));
  const best = list.reduce((b, m) => (m.total > (b?.total ?? 0) ? m : b), null);
  const next = list.flatMap((m) => m.items).sort((a, b) => a.date.localeCompare(b.date))[0] || null;
  return { months: list, total, average: total / months, best, next, perCert };
}

// Interest schedule across every certificates account (each row remembers its account).
export function interestScheduleAll(accounts, txs, transfers, today, months = 12) {
  const rows = [];
  for (const acc of accounts) {
    if (acc.type !== 'certificate' || acc.archived) continue;
    for (const r of certSummary(acc, txs, transfers, today).rows) rows.push({ ...r, accId: acc.id });
  }
  return interestSchedule(rows, today, months);
}

// ---- turning an entry into a recurring payment ------------------------------------

// Creates the recurring payment `rec` and, when the entry's month is inside its range and not paid yet,
// counts the entry as that month's payment (so the entry shows as paid and later months show as due).
export function saveRecurringFromTx(data, rec, txId) {
  const id = rec.id || newId();
  const saved = { ...rec, id };
  const recurring = data.recurring.some((r) => r.id === id) ? data.recurring.map((r) => (r.id === id ? saved : r)) : [...data.recurring, saved];
  const tx = data.transactions.find((t) => t.id === txId);
  if (!tx) return { ...data, recurring };
  const month = monthOf(tx.date);
  const key = payKey(id, month);
  const inRange = month >= saved.startMonth && (!saved.endMonth || month <= saved.endMonth);
  if (!inRange || data.payments[key]) return { ...data, recurring };
  return {
    ...data,
    recurring,
    payments: { ...data.payments, [key]: { txId } },
    transactions: data.transactions.map((t) => (t.id === txId ? { ...t, recurringId: id, month } : t)),
  };
}

// ---- recurring payments: monthly totals, breakdowns and stats ------------------------

export const recActiveIn = (rec, month) => month >= rec.startMonth && (!rec.endMonth || month <= rec.endMonth);

// For each month of `year`: what the active recurring payments add up to (planned), what was actually paid
// (the amount of the entry that settled it), what is still unpaid up to `nowMonth`, and counts.
export function recurringByMonth(recs, payments, txs, year, nowMonth) {
  const txById = new Map(txs.map((t) => [t.id, t]));
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${pad2(i + 1)}`;
    const row = { month, planned: 0, paid: 0, unpaid: 0, left: 0, count: 0, paidCount: 0 };
    for (const rec of recs) {
      if (!recActiveIn(rec, month)) continue;
      row.count += 1;
      row.planned += rec.amount;
      const p = payments[payKey(rec.id, month)];
      if (p) {
        row.paidCount += 1;
        row.paid += txById.get(p.txId)?.amount ?? rec.amount;
      } else {
        row.left += rec.amount; // not paid yet (overdue, due now or coming)
        if (month <= nowMonth) row.unpaid += rec.amount; // overdue or due now
      }
    }
    return row;
  });
}

// Group the payments active in `month` by `keyOf(rec)` (account, category...): total, count, share, the payments.
export function recurringBreakdown(recs, month, keyOf) {
  const groups = new Map();
  let total = 0;
  for (const rec of recs) {
    if (!recActiveIn(rec, month)) continue;
    const key = keyOf(rec);
    const g = groups.get(key) || { key, total: 0, count: 0, items: [] };
    g.total += rec.amount;
    g.count += 1;
    g.items.push(rec);
    groups.set(key, g);
    total += rec.amount;
  }
  return [...groups.values()].map((g) => ({ ...g, share: total ? g.total / total : 0 })).sort((a, b) => b.total - a.total);
}

// Headline numbers for a year: planned and paid in total, average and highest month, how many payments are
// active, and how often they were paid on or before their due day (among the ones that were paid).
export function recurringStats(recs, payments, txs, year, nowMonth) {
  const months = recurringByMonth(recs, payments, txs, year, nowMonth);
  const txById = new Map(txs.map((t) => [t.id, t]));
  let onTime = 0;
  let measured = 0;
  for (const rec of recs) {
    for (const m of months) {
      const p = payments[payKey(rec.id, m.month)];
      const tx = p && txById.get(p.txId);
      if (!tx || !recActiveIn(rec, m.month)) continue;
      measured += 1;
      if (tx.date <= `${m.month}-${pad2(Math.min(rec.dueDay || 1, 28))}`) onTime += 1;
    }
  }
  const planned = months.reduce((a, m) => a + m.planned, 0);
  const paid = months.reduce((a, m) => a + m.paid, 0);
  const best = months.reduce((b, m) => (m.planned > (b?.planned ?? 0) ? m : b), null);
  const activeNow = recs.filter((r) => recActiveIn(r, months.some((m) => m.month === nowMonth) ? nowMonth : `${year}-01`)).length;
  return { months, planned, paid, remaining: months.reduce((a, m) => a + m.left, 0), average: planned / 12, highest: best, activeNow, onTimeRate: measured ? Math.round((onTime / measured) * 100) : null, measured };
}

// Sort recurring payments for the list: 'due' (day of month), 'amount' (biggest first), 'name', 'account'.
export function sortRecurring(recs, key, accName = () => '') {
  const by = {
    due: (a, b) => (a.dueDay || 1) - (b.dueDay || 1) || a.name.localeCompare(b.name),
    amount: (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
    account: (a, b) => accName(a.accountId).localeCompare(accName(b.accountId)) || (a.dueDay || 1) - (b.dueDay || 1),
  };
  return [...recs].sort(by[key] || by.due);
}
