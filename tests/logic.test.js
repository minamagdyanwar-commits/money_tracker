import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.js';

const tx = (date, type, amount, categoryId = 'c1') => ({ id: date + amount + categoryId, date, type, amount, categoryId });

test('addMonths / monthRange cross year boundaries', () => {
  assert.equal(L.addMonths('2026-01', -1), '2025-12');
  assert.equal(L.addMonths('2026-12', 1), '2027-01');
  assert.deepEqual(L.monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
});

test('daysInMonth handles leap years', () => {
  assert.equal(L.daysInMonth('2024-02'), 29);
  assert.equal(L.daysInMonth('2026-02'), 28);
  assert.equal(L.daysInMonth('2026-10'), 31);
});

test('totals and categoryShares', () => {
  const txs = [tx('2026-10-01', 'income', 1000), tx('2026-10-02', 'expense', 300, 'a'), tx('2026-10-03', 'expense', 100, 'b'), tx('2026-09-03', 'expense', 50)];
  assert.deepEqual(L.totals(txs, '2026-10'), { income: 1000, expense: 400, net: 600 });
  const s = L.categoryShares(txs, '2026-10');
  assert.equal(s[0].categoryId, 'a');
  assert.equal(s[0].share, 0.75);
});

test('recurringStatus', () => {
  const rec = { id: 'r', startMonth: '2026-03', endMonth: '2026-12', amount: 10 };
  assert.equal(L.recurringStatus(rec, '2026-02', {}, '2026-10'), 'none');
  assert.equal(L.recurringStatus(rec, '2026-05', {}, '2026-10'), 'unpaid');
  assert.equal(L.recurringStatus(rec, '2026-05', { 'r|2026-05': { txId: 'x' } }, '2026-10'), 'paid');
  assert.equal(L.recurringStatus(rec, '2026-11', {}, '2026-10'), 'upcoming');
});

test('dueBucket', () => {
  const rec = { dueDay: 10 };
  assert.equal(L.dueBucket(rec, '2026-09', '2026-10', '2026-10-05'), 'overdue');
  assert.equal(L.dueBucket(rec, '2026-10', '2026-10', '2026-10-15'), 'overdue');
  assert.equal(L.dueBucket(rec, '2026-10', '2026-10', '2026-10-05'), 'soon');
  assert.equal(L.dueBucket({ dueDay: 28 }, '2026-10', '2026-10', '2026-10-05'), 'later');
});

test('repeatability labels', () => {
  assert.equal(L.repeatability([100, 100, 100, 100]).label, 'Regular');
  assert.equal(L.repeatability([0, 0, 0, 50]).label, 'Occasional');
  assert.equal(L.repeatability([0, 0, 0]).label, 'No data');
});

test('pctChange and savingsRate', () => {
  assert.equal(L.pctChange(120, 100), 20);
  assert.equal(L.pctChange(50, 100), -50);
  assert.equal(L.pctChange(50, 0), null);
  assert.equal(L.savingsRate(1000, 400), 60);
  assert.equal(L.savingsRate(1000, 1500), -50);
  assert.equal(L.savingsRate(0, 10), null);
});

test('spendPace only for the running month', () => {
  const p = L.spendPace(1000, '2026-10', '2026-10-10');
  assert.equal(p.daily, 100);
  assert.equal(p.forecast, 3100);
  assert.equal(p.daysLeft, 21);
  assert.equal(L.spendPace(1000, '2026-09', '2026-10-10'), null);
  assert.equal(L.spendPace(0, '2026-10', '2026-10-10'), null);
});

test('groupByDate sums per day, newest first', () => {
  const g = L.groupByDate([tx('2026-10-01', 'expense', 5), tx('2026-10-02', 'income', 50), tx('2026-10-02', 'expense', 7)]);
  assert.equal(g.length, 2);
  assert.equal(g[0].date, '2026-10-02');
  assert.equal(g[0].income, 50);
  assert.equal(g[0].expense, 7);
});

test('frequentCategories ranks by use inside the window', () => {
  const txs = [tx('2026-10-01', 'expense', 1, 'a'), tx('2026-10-02', 'expense', 1, 'b'), tx('2026-10-03', 'expense', 1, 'b'), tx('2025-01-01', 'expense', 1, 'old'), tx('2026-10-03', 'income', 1, 'i')];
  assert.deepEqual(L.frequentCategories(txs, 'expense', '2026-10-10'), ['b', 'a']);
});

test('budgetStatus levels', () => {
  const cats = [
    { id: 'a', type: 'expense', budget: 100 },
    { id: 'b', type: 'expense', budget: 100 },
    { id: 'c', type: 'expense', budget: 100 },
    { id: 'd', type: 'expense' },
  ];
  const txs = [tx('2026-10-01', 'expense', 50, 'a'), tx('2026-10-01', 'expense', 85, 'b'), tx('2026-10-01', 'expense', 120, 'c'), tx('2026-09-01', 'expense', 999, 'a')];
  const s = L.budgetStatus(cats, txs, '2026-10');
  assert.deepEqual(s.map((x) => [x.cat.id, x.level]), [['c', 'over'], ['b', 'warn'], ['a', 'ok']]);
});

test('daysSince', () => {
  assert.equal(L.daysSince('2026-10-01', '2026-10-31'), 30);
  assert.equal(L.daysSince(undefined, '2026-10-31'), null);
});

test('backup validation and csv', () => {
  assert.equal(L.isValidBackup({ categories: [], transactions: [], recurring: [], payments: {} }), true);
  assert.equal(L.isValidBackup({ categories: [] }), false);
  const csv = L.toCsv([{ date: '2026-10-01', type: 'expense', amount: 5, categoryId: 'a', note: 'say "hi"' }], [{ id: 'a', name: 'Food' }]);
  assert.equal(csv.split('\n')[1], '2026-10-01,expense,"Food",5,"say ""hi""",""');
});

test('accountBalance: opening, entries, transfers and as-of date', () => {
  const main = { id: 'm', openingBalance: 1000 };
  const card = { id: 'c', openingBalance: -500 };
  const txs = [
    { ...tx('2026-10-01', 'income', 5000), accountId: 'm' },
    { ...tx('2026-10-02', 'expense', 200), accountId: 'c' },
    { ...tx('2026-11-01', 'expense', 100), accountId: 'm' },
  ];
  const transfers = [{ id: 't', date: '2026-10-05', fromId: 'm', toId: 'c', amount: 700 }];
  assert.equal(L.accountBalance(main, txs, transfers, '2026-10-31'), 1000 + 5000 - 700);
  assert.equal(L.accountBalance(card, txs, transfers, '2026-10-31'), -500 - 200 + 700);
  assert.equal(L.accountBalance(main, txs, transfers, '2026-10-03'), 6000);
  assert.equal(L.accountBalance(main, txs, transfers, '2026-12-01'), 5200);
});

test('accountSummary totals ignore archived accounts and split assets / owed', () => {
  const accounts = [{ id: 'a', openingBalance: 300 }, { id: 'b', openingBalance: -100 }, { id: 'z', openingBalance: 999, archived: true }];
  const s = L.accountSummary(accounts, [], [], '2026-10-31');
  assert.equal(s.total, 200);
  assert.equal(s.assets, 300);
  assert.equal(s.owed, 100);
  assert.equal(s.rows.length, 3);
});

test('transfers never change income / expense totals', () => {
  const transfers = [{ id: 't', date: '2026-10-05', fromId: 'm', toId: 'c', amount: 700 }];
  assert.deepEqual(L.totals([], '2026-10'), { income: 0, expense: 0, net: 0 });
  assert.equal(L.accountActivity('c', [], transfers)[0].delta, 700);
  assert.equal(L.accountActivity('m', [], transfers)[0].delta, -700);
});

test('accountInUse / firstActiveAccount', () => {
  assert.equal(L.accountInUse('a', [{ accountId: 'a' }], [], []), true);
  assert.equal(L.accountInUse('a', [], [{ fromId: 'x', toId: 'a' }], []), true);
  assert.equal(L.accountInUse('a', [], [], []), false);
  assert.equal(L.firstActiveAccount([{ id: 'x', archived: true }, { id: 'y' }]), 'y');
});

test('creditStatus: owed, available and level against the limit', () => {
  const card = { type: 'credit', creditLimit: 10000 };
  assert.deepEqual(L.creditStatus(card, -2500), { limit: 10000, owed: 2500, available: 7500, ratio: 0.25, level: 'ok' });
  assert.equal(L.creditStatus(card, -8500).level, 'warn');
  const over = L.creditStatus(card, -11000);
  assert.equal(over.level, 'over');
  assert.equal(over.available, -1000);
  assert.equal(L.creditStatus(card, 500).available, 10500); // overpaid card
  assert.equal(L.creditStatus({ type: 'credit' }, -100), null); // no limit set
  assert.equal(L.creditStatus({ type: 'bank', creditLimit: 5000 }, -100), null); // not a card
});

test('accountSummary reports available credit across active cards', () => {
  const accounts = [
    { id: 'a', type: 'bank', openingBalance: 1000 },
    { id: 'c1', type: 'credit', creditLimit: 10000, openingBalance: -2000 },
    { id: 'c2', type: 'credit', creditLimit: 5000, openingBalance: -6000 },
    { id: 'c3', type: 'credit', creditLimit: 9000, openingBalance: 0, archived: true },
  ];
  const s = L.accountSummary(accounts, [], [], '2026-10-31');
  assert.equal(s.hasLimits, true);
  assert.equal(s.availableCredit, 8000); // 8000 + 0 (over-limit card counts as 0) ; archived ignored
  assert.equal(L.accountSummary([{ id: 'a', type: 'bank' }], [], [], '2026-10-31').hasLimits, false);
});

test('accountLedger: opening, running balance and totals for a period', () => {
  const acc = { id: 'a', openingBalance: 1000 };
  const txs = [
    { ...tx('2026-09-10', 'income', 500), accountId: 'a' },
    { ...tx('2026-10-05', 'expense', 200), accountId: 'a' },
    { ...tx('2026-10-20', 'income', 300), accountId: 'a' },
    { ...tx('2026-11-02', 'expense', 50), accountId: 'a' },
  ];
  const transfers = [{ id: 't', date: '2026-10-12', fromId: 'a', toId: 'b', amount: 400 }];
  const l = L.accountLedger(acc, txs, transfers, '2026-10-01', '2026-10-31');
  assert.equal(l.opening, 1500);
  assert.deepEqual(l.rows.map((r) => r.balanceAfter), [1300, 900, 1200]);
  assert.equal(l.inTotal, 300);
  assert.equal(l.outTotal, 600);
  assert.equal(l.closing, 1200);
  assert.equal(L.accountLedger(acc, txs, transfers).rows.length, 5);
  assert.equal(L.accountLedger(acc, txs, transfers).opening, 1000);
});

test('balanceSeries samples the running balance', () => {
  const acc = { id: 'a', openingBalance: 100 };
  const txs = [{ ...tx('2026-10-02', 'income', 50), accountId: 'a' }];
  const l = L.accountLedger(acc, txs, [], '2026-10-01', '2026-10-03');
  assert.deepEqual(L.balanceSeries(l, '2026-10-01', '2026-10-03'), [
    { date: '2026-10-01', value: 100 }, { date: '2026-10-02', value: 150 }, { date: '2026-10-03', value: 150 },
  ]);
  const long = L.accountLedger(acc, txs, [], '2026-01-01', '2026-12-31');
  assert.ok(L.balanceSeries(long, '2026-01-01', '2026-12-31').length < 60);
});

test('monthlyFlow splits money in and out per month', () => {
  const rows = [{ date: '2026-10-01', delta: 100 }, { date: '2026-10-02', delta: -30 }, { date: '2026-11-01', delta: -5 }];
  assert.deepEqual(L.monthlyFlow(rows, ['2026-10', '2026-11']), { income: [100, 0], expense: [30, 5] });
});

test('addMonthsToDate clamps to short months; monthsBetween', () => {
  assert.equal(L.addMonthsToDate('2026-01-31', 1), '2026-02-28');
  assert.equal(L.addMonthsToDate('2026-11-15', 3), '2027-02-15');
  assert.equal(L.monthsBetween('2026-01-15', '2027-01-15'), 12);
});

test('dueInterestDates: monthly schedule, paid dates and maturity are respected', () => {
  const it = { rate: 18, every: 'monthly', firstDate: '2026-08-15', paid: ['2026-08-15'] };
  assert.deepEqual(L.dueInterestDates(it, '2026-10-20'), ['2026-09-15', '2026-10-15']);
  assert.deepEqual(L.dueInterestDates({ ...it, maturityDate: '2026-09-30' }, '2026-10-20'), ['2026-09-15']);
  assert.deepEqual(L.dueInterestDates({ rate: 10, every: 'maturity', startDate: '2025-10-01', maturityDate: '2026-10-01' }, '2026-10-02'), ['2026-10-01']);
  assert.deepEqual(L.dueInterestDates({ ...it, closed: true }, '2026-10-20'), []);
});

test('interestFor: monthly, quarterly and at-maturity amounts', () => {
  assert.equal(L.interestFor({ rate: 18, every: 'monthly' }, 100000), 1500);
  assert.equal(L.interestFor({ rate: 12, every: 'quarterly' }, 100000), 3000);
  assert.equal(L.interestFor({ rate: 10, every: 'maturity', startDate: '2025-10-01' }, 100000, '2026-10-01'), 10000);
  assert.equal(L.interestFor({ rate: 10, every: 'monthly' }, -5), 0);
});


const certAcc = (certs, extra = {}) => ({ id: 'c', type: 'certificate', name: 'Deposits', openingBalance: certs.reduce((a, x) => a + (x.openingAmount || 0), 0), certs, ...extra });
const mkCert = (extra = {}) => ({ id: 'k1', name: 'Cert A', openingAmount: 100000, rate: 12, every: 'monthly', firstDate: '2026-09-01', payoutAccountId: 'bank', paid: [], ...extra });

test('certBalance values each certificate on its own', () => {
  const k1 = mkCert();
  const k2 = mkCert({ id: 'k2', openingAmount: 0, name: 'Cert B' });
  const acc = certAcc([k1, k2]);
  const transfers = [{ id: 't', date: '2026-10-01', fromId: 'bank', toId: 'c', amount: 5000, certId: 'k2' }, { id: 't2', date: '2026-10-05', fromId: 'c', toId: 'bank', amount: 2000, certId: 'k1' }];
  assert.equal(L.certBalance(acc, k1, [], transfers, '2026-10-31'), 98000);
  assert.equal(L.certBalance(acc, k2, [], transfers, '2026-10-31'), 5000);
  assert.equal(L.certBalance(acc, k2, [], transfers, '2026-09-30'), 0);
  assert.equal(L.accountBalance(acc, [], transfers, '2026-10-31'), 100000 + 5000 - 2000);
});

test('accrueInterest: several certificates, each at its own rate, once only', () => {
  const k1 = mkCert({ rate: 12 });
  const k2 = mkCert({ id: 'k2', name: 'Cert B', openingAmount: 50000, rate: 24, every: 'quarterly', firstDate: '2026-10-01' });
  const data = { accounts: [certAcc([k1, k2]), { id: 'bank', type: 'bank', openingBalance: 0 }], transactions: [], transfers: [] };
  const a = L.accrueInterest(data, '2026-10-05');
  const byCert = (id) => a.transactions.filter((t) => t.certId === id);
  assert.deepEqual(byCert('k1').map((t) => t.amount), [1000, 1000]); // 100000 * 12% / 12 for Sep 1 and Oct 1
  assert.deepEqual(byCert('k2').map((t) => t.amount), [3000]); // 50000 * 24% / 4
  assert.ok(a.transactions.every((t) => t.accountId === 'bank' && t.categoryId === 'i-interest' && t.autoInterest));
  assert.equal(L.accrueInterest(a, '2026-10-05'), a);
  assert.deepEqual(a.accounts[0].certs[1].paid, ['2026-10-01']);
});

test('accrueInterest reinvesting compounds that certificate only', () => {
  const k = mkCert({ openingAmount: 1200, payoutAccountId: '' });
  const other = mkCert({ id: 'k2', name: 'Other', openingAmount: 1200, payoutAccountId: 'bank' });
  const a = L.accrueInterest({ accounts: [certAcc([k, other]), { id: 'bank', type: 'bank' }], transactions: [], transfers: [] }, '2026-10-05');
  assert.deepEqual(a.transactions.filter((t) => t.certId === 'k1').map((t) => t.amount), [12, 12.12]);
  assert.deepEqual(a.transactions.filter((t) => t.certId === 'k2').map((t) => t.amount), [12, 12]);
  assert.equal(L.certBalance(a.accounts[0], a.accounts[0].certs[0], a.transactions, [], '2026-10-05'), 1224.12);
});

test('certSummary totals and upcoming payouts', () => {
  const k1 = mkCert({ rate: 12, firstDate: '2026-09-15', paid: ['2026-09-15', '2026-10-15'] });
  const k2 = mkCert({ id: 'k2', name: 'B', openingAmount: 50000, rate: 24, every: 'monthly', firstDate: '2026-09-20' });
  const k3 = mkCert({ id: 'k3', name: 'C', openingAmount: 7000, closed: true });
  const txs = [{ id: 'x', type: 'income', amount: 1000, certId: 'k1', autoInterest: true, accountId: 'bank', date: '2026-09-15' }];
  const s = L.certSummary(certAcc([k1, k2, k3]), txs, [], '2026-10-20');
  assert.equal(s.value, 150000);
  assert.equal(s.earned, 1000);
  assert.equal(s.yearly, 100000 * 0.12 + 50000 * 0.24);
  assert.deepEqual(s.rows[0].next, { date: '2026-11-15', amount: 1000 });
  assert.equal(s.rows[2].yearly, 0);
  assert.equal(s.next30, 1000); // only k1 (11-15) falls within 30 days of 10-20; k2's next payout is 11-20
  assert.equal(L.upcomingInterest(k1, 100000, '2026-10-20', 3).length, 3);
});

test('redeemCertificate redeems one certificate and leaves the others', () => {
  const k1 = mkCert();
  const k2 = mkCert({ id: 'k2', name: 'B', openingAmount: 20000 });
  const base = () => ({ accounts: [certAcc([k1, k2]), { id: 'bank', type: 'bank', openingBalance: 0 }], transactions: [], transfers: [] });
  const more = L.redeemCertificate(base(), { accountId: 'c', certId: 'k1', principal: 100000, received: 101000, toId: 'bank', date: '2026-10-10' });
  assert.equal(more.transfers[0].certId, 'k1');
  assert.equal(more.transfers[0].amount, 100000);
  assert.equal(more.transactions[0].amount, 1000);
  assert.equal(more.accounts[0].certs[0].closed, true);
  assert.equal(more.accounts[0].certs[1].closed, undefined);
  assert.equal(L.certBalance(more.accounts[0], more.accounts[0].certs[0], more.transactions, more.transfers, '2026-10-10'), 0);
  assert.equal(L.accountBalance(more.accounts[0], more.transactions, more.transfers, '2026-10-10'), 20000);
  const less = L.redeemCertificate(base(), { accountId: 'c', certId: 'k1', principal: 100000, received: 98000, toId: 'bank', date: '2026-10-10' });
  assert.equal(less.transactions[0].type, 'expense');
  assert.equal(L.certBalance(less.accounts[0], less.accounts[0].certs[0], less.transactions, less.transfers, '2026-10-10'), 0);
  const part = L.redeemCertificate(base(), { accountId: 'c', certId: 'k1', principal: 40000, received: 40000, toId: 'bank', date: '2026-10-10' });
  assert.equal(part.accounts[0].certs[0].closed, undefined);
  assert.equal(L.certBalance(part.accounts[0], part.accounts[0].certs[0], part.transactions, part.transfers, '2026-10-10'), 60000);
});

test('saveCert keeps the opening balance in step; deleteCert only when unused', () => {
  const data = { accounts: [certAcc([])], transactions: [], transfers: [] };
  const a = L.saveCert(data, 'c', mkCert({ openingAmount: 1000 }));
  const b = L.saveCert(a, 'c', mkCert({ id: 'k2', openingAmount: 500 }));
  assert.equal(b.accounts[0].openingBalance, 1500);
  assert.equal(L.saveCert(b, 'c', mkCert({ openingAmount: 2000 })).accounts[0].certs.length, 2);
  assert.equal(L.deleteCert(b, 'c', 'k2').accounts[0].openingBalance, 1000);
  const used = { ...b, transfers: [{ id: 't', certId: 'k2', fromId: 'x', toId: 'c', amount: 1, date: '2026-01-01' }] };
  assert.equal(L.deleteCert(used, 'c', 'k2'), used);
});

test('migrateCertificates turns the old single-interest account into one certificate', () => {
  const old = { id: 'c', type: 'certificate', name: 'NBE', openingBalance: 30000, interest: { rate: 18, every: 'monthly', firstDate: '2026-09-01', payoutAccountId: 'bank', paid: ['2026-09-01'] } };
  const reinv = { id: 'r', type: 'certificate', name: 'R', openingBalance: 1000, interest: { rate: 12, every: 'monthly', firstDate: '2026-09-01', payoutAccountId: 'r', paid: [] } };
  const data = {
    accounts: [old, reinv, { id: 'bank', type: 'bank' }],
    transactions: [{ id: 'a', accountId: 'bank', sourceId: 'c', type: 'income', amount: 450 }, { id: 'b', accountId: 'bank', type: 'income', amount: 5 }],
    transfers: [{ id: 't', fromId: 'bank', toId: 'c', amount: 10, date: '2026-01-01' }],
  };
  const m = L.migrateCertificates(data);
  assert.equal(m.accounts[0].interest, undefined);
  assert.deepEqual(m.accounts[0].certs[0], { id: 'c-c1', name: 'NBE', openingAmount: 30000, rate: 18, every: 'monthly', firstDate: '2026-09-01', startDate: undefined, maturityDate: undefined, payoutAccountId: 'bank', paid: ['2026-09-01'], closed: false });
  assert.equal(m.accounts[1].certs[0].payoutAccountId, '');
  assert.equal(m.transactions[0].certId, 'c-c1');
  assert.equal(m.transactions[1].certId, undefined);
  assert.equal(m.transfers[0].certId, 'c-c1');
  assert.equal(L.migrateCertificates(m), m);
});

test('i18n: no duplicate keys and both languages have the same keys', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
  for (const [name, start] of [['ar', 'const ar = {'], ['en', 'const en = {']]) {
    const from = src.indexOf(start);
    const body = src.slice(from, src.indexOf('\n};', from));
    const keys = [...body.matchAll(/'([a-zA-Z0-9_.\- ]+)':/g)].map((m) => m[1]);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    assert.deepEqual(dupes, [], `${name} has duplicate keys`);
  }
  const { DICT } = await import('../src/i18n.js');
  assert.deepEqual(Object.keys(DICT.ar).sort(), Object.keys(DICT.en).sort());
});

test('buildCert: first interest one period after the start date; past interest skipped unless asked', () => {
  const terms = { name: 'A', value: 100000, rate: 18, every: 'monthly', startDate: '2026-08-10', payoutAccountId: 'bank' };
  const skip = L.buildCert(terms, '2026-11-12');
  assert.equal(skip.firstDate, '2026-09-10');
  assert.deepEqual(skip.paid, ['2026-09-10', '2026-10-10', '2026-11-10']);
  assert.equal(skip.openingAmount, 100000);
  const incl = L.buildCert(terms, '2026-11-12', true);
  assert.deepEqual(incl.paid, []);
  const q = L.buildCert({ ...terms, every: 'quarterly' }, '2026-11-12');
  assert.equal(q.firstDate, '2026-11-10');
  assert.deepEqual(q.paid, ['2026-11-10']);
  const m = L.buildCert({ ...terms, every: 'maturity', maturityDate: '2027-08-10' }, '2026-11-12');
  assert.equal(m.firstDate, undefined);
  assert.deepEqual(m.paid, []);
});

test('buildCert then accrue: only future payouts are credited when past interest is skipped', () => {
  const c = L.buildCert({ name: 'A', value: 12000, rate: 12, every: 'monthly', startDate: '2026-08-10', payoutAccountId: 'bank' }, '2026-11-12');
  const data = { accounts: [{ id: 'c', type: 'certificate', openingBalance: 12000, certs: [c] }, { id: 'bank', type: 'bank' }], transactions: [], transfers: [] };
  assert.equal(L.accrueInterest(data, '2026-11-12'), data);
  const later = L.accrueInterest(data, '2026-12-11');
  assert.deepEqual(later.transactions.map((t) => [t.date, t.amount]), [['2026-12-10', 120]]);
});

test('saveCerts adds many at once and keeps the opening balance as their sum', () => {
  const base = { accounts: [{ id: 'c', type: 'certificate', certs: [] }], transactions: [], transfers: [] };
  const certs = [1, 2, 3].map((i) => L.buildCert({ name: 'C' + i, value: i * 1000, rate: 10, every: 'yearly', startDate: '2026-01-01' }, '2026-11-12'));
  const out = L.saveCerts(base, 'c', certs);
  assert.equal(out.accounts[0].certs.length, 3);
  assert.equal(out.accounts[0].openingBalance, 6000);
});

test('bulkEditCerts: rate and payout account for many; frequency re-anchors after today; skips what cannot', () => {
  const mk = (id, extra = {}) => ({ id, name: id, openingAmount: 1000, rate: 10, every: 'monthly', startDate: '2026-08-10', firstDate: '2026-09-10', payoutAccountId: 'bank', paid: [], ...extra });
  const data = { accounts: [{ id: 'c', type: 'certificate', certs: [mk('a'), mk('b'), mk('old', { startDate: undefined }), mk('closed', { closed: true })] }], transactions: [], transfers: [] };
  const r1 = L.bulkEditCerts(data, 'c', ['a', 'b', 'closed'], { rate: 15, payoutAccountId: '' }, '2026-11-12');
  assert.deepEqual(r1.data.accounts[0].certs.map((c) => [c.rate, c.payoutAccountId]), [[15, ''], [15, ''], [10, 'bank'], [10, 'bank']]);
  assert.equal(r1.edited, 2);
  const r2 = L.bulkEditCerts(data, 'c', ['a'], { every: 'quarterly' }, '2026-11-12');
  assert.equal(r2.data.accounts[0].certs[0].every, 'quarterly');
  assert.equal(r2.data.accounts[0].certs[0].firstDate, '2027-02-10'); // 08-10 +3,+6 (11-10 is past), next 2027-02-10? 
  const r3 = L.bulkEditCerts(data, 'c', ['a'], { every: 'maturity' }, '2026-11-12');
  assert.equal(r3.skipped, 1); // no maturity date to pay out on
  const r4 = L.bulkEditCerts(data, 'c', ['a', 'b'], { every: 'maturity', maturityDate: '2027-08-10' }, '2026-11-12');
  assert.equal(r4.data.accounts[0].certs[0].firstDate, undefined);
  assert.equal(r4.data.accounts[0].certs[0].maturityDate, '2027-08-10');
});

test('deleteCerts removes the unused ones only', () => {
  const data = { accounts: [{ id: 'c', type: 'certificate', certs: [{ id: 'a', openingAmount: 1 }, { id: 'b', openingAmount: 2 }] }], transactions: [{ id: 't', certId: 'b' }], transfers: [] };
  const r = L.deleteCerts(data, 'c', ['a', 'b']);
  assert.equal(r.deleted, 1);
  assert.equal(r.kept, 1);
  assert.deepEqual(r.data.accounts[0].certs.map((c) => c.id), ['b']);
});

test('parseEvery / parseDateText understand English, Arabic and spreadsheet formats', () => {
  assert.equal(L.parseEvery('شهري'), 'monthly');
  assert.equal(L.parseEvery('Quarterly'), 'quarterly');
  assert.equal(L.parseEvery('ربع سنوي'), 'quarterly');
  assert.equal(L.parseEvery('نصف سنوي'), 'semiannual');
  assert.equal(L.parseEvery('Annual'), 'yearly');
  assert.equal(L.parseEvery('في آخر المدة'), 'maturity');
  assert.equal(L.parseEvery('whenever'), null);
  assert.equal(L.parseDateText('2026-03-01'), '2026-03-01');
  assert.equal(L.parseDateText('01/05/2026'), '2026-05-01');
  assert.equal(L.parseDateText('١٥/٠٣/٢٠٢٦'), '2026-03-15');
  assert.equal(L.parseDateText('31/02/2026'), null);
  assert.equal(L.parseDateText('soon'), null);
});

test('parseCertLines reads pasted rows and counts the unreadable ones', () => {
  const text = ['100000, 18, 2026-03-01, شهري', '50,000\t21%\t01/05/2026\tربع سنوي', '٢٠٠٠٠;١٥;١٠/٠٦/٢٠٢٦;Annual', '75000 | 17 | 2026-02-01 | maturity | 2027-02-01', 'garbage line', '1000, 0, 2026-01-01, monthly', '30000, 19'].join('\n');
  const { rows, skipped } = L.parseCertLines(text, '2026-11-12');
  assert.equal(skipped, 2);
  assert.deepEqual(rows.map((r) => [r.value, r.rate, r.startDate, r.every, r.maturityDate]), [
    [100000, 18, '2026-03-01', 'monthly', ''],
    [50000, 21, '2026-05-01', 'quarterly', ''],
    [20000, 15, '2026-06-10', 'yearly', ''],
    [75000, 17, '2026-02-01', 'maturity', '2027-02-01'],
    [30000, 19, '2026-11-12', 'monthly', ''],
  ]);
});

test('rate basis: the rate can cover a year, part of a year, or the whole term, independent of how often it is paid', () => {
  const base = { rate: 18, every: 'monthly', startDate: '2026-01-01', maturityDate: '2029-01-01' };
  // 18% per year paid monthly
  assert.equal(L.interestFor({ ...base, rateBasis: 'year' }, 100000), 1500);
  assert.equal(L.interestFor(base, 100000), 1500); // no basis = per year (older certificates)
  // 45% for the whole 3-year term paid monthly: 100000 x 45% / 36
  assert.equal(L.interestFor({ ...base, rate: 45, rateBasis: 'term' }, 100000), 1250);
  // 45% for the whole term paid at maturity = all of it
  assert.equal(L.interestFor({ ...base, rate: 45, rateBasis: 'term', every: 'maturity' }, 100000, '2029-01-01'), 45000);
  // 4.5% every quarter paid quarterly, and paid monthly
  assert.equal(L.interestFor({ ...base, rate: 4.5, rateBasis: 'quarter', every: 'quarterly' }, 100000), 4500);
  assert.equal(L.interestFor({ ...base, rate: 4.5, rateBasis: 'quarter', every: 'monthly' }, 100000), 1500);
  // 1.5% per month paid yearly
  assert.equal(L.interestFor({ ...base, rate: 1.5, rateBasis: 'month', every: 'yearly' }, 100000), 18000);
  // missing dates for "whole term": falls back to a 12 month term rather than dividing by nothing
  assert.equal(L.rateBasisMonths({ rate: 10, rateBasis: 'term' }), 12);
  assert.equal(L.annualRate({ ...base, rate: 45, rateBasis: 'term' }), 15);
  assert.equal(L.annualRate({ rate: 4.5, rateBasis: 'quarter' }), 18);
});

test('certSummary yearly interest uses the annualised rate', () => {
  const cert = { id: 'k', name: 'T', openingAmount: 100000, rate: 45, rateBasis: 'term', every: 'monthly', startDate: '2026-01-01', maturityDate: '2029-01-01', firstDate: '2026-02-01', paid: [] };
  const s = L.certSummary({ id: 'c', type: 'certificate', certs: [cert] }, [], [], '2026-06-15');
  assert.equal(s.yearly, 15000);
  assert.equal(s.rows[0].next.amount, 1250);
});

test('buildCert keeps the rate basis; accrual follows it', () => {
  const c = L.buildCert({ name: 'T', value: 36000, rate: 36, rateBasis: 'term', every: 'monthly', startDate: '2026-08-10', maturityDate: '2029-08-10', payoutAccountId: 'bank' }, '2026-11-12');
  assert.equal(c.rateBasis, 'term');
  const data = { accounts: [{ id: 'c', type: 'certificate', openingBalance: 36000, certs: [c] }, { id: 'bank', type: 'bank' }], transactions: [], transfers: [] };
  assert.deepEqual(L.accrueInterest(data, '2026-12-11').transactions.map((t) => [t.date, t.amount]), [['2026-12-10', 360]]); // 36000 x 36% / 36
});

test('parseBasis / parseCertCell read table cells in English and Arabic', () => {
  assert.equal(L.parseBasis('سنوي'), 'year');
  assert.equal(L.parseBasis('Annual'), 'year');
  assert.equal(L.parseBasis('عن المدة كلها'), 'term');
  assert.equal(L.parseBasis('ربع سنوي'), 'quarter');
  assert.equal(L.parseBasis('?'), null);
  assert.equal(L.parseCertCell('value', '100,000'), '100000');
  assert.equal(L.parseCertCell('rate', '١٨٫٥%'), '18.5');
  assert.equal(L.parseCertCell('rate', 'abc'), null);
  assert.equal(L.parseCertCell('value', ''), '');
  assert.equal(L.parseCertCell('startDate', '05/03/2026'), '2026-03-05');
  assert.equal(L.parseCertCell('maturityDate', '2029-03-05'), '2029-03-05');
  assert.equal(L.parseCertCell('every', 'شهري'), 'monthly');
  assert.equal(L.parseCertCell('basis', 'term'), 'term');
});

test('bulkEditCerts can change the rate basis; "term" needs both dates', () => {
  const mk = (id, extra = {}) => ({ id, name: id, openingAmount: 1000, rate: 10, every: 'monthly', startDate: '2026-08-10', maturityDate: '2029-08-10', firstDate: '2026-09-10', payoutAccountId: 'bank', paid: [], ...extra });
  const data = { accounts: [{ id: 'c', type: 'certificate', certs: [mk('a'), mk('nodates', { maturityDate: undefined }), mk('q')] }], transactions: [], transfers: [] };
  const r = L.bulkEditCerts(data, 'c', ['a', 'nodates'], { rateBasis: 'term' }, '2026-11-12');
  assert.equal(r.data.accounts[0].certs[0].rateBasis, 'term');
  assert.equal(r.data.accounts[0].certs[1].rateBasis, undefined);
  assert.equal(r.skipped, 1);
  assert.equal(L.bulkEditCerts(data, 'c', ['q'], { rateBasis: 'quarter' }, '2026-11-12').data.accounts[0].certs[2].rateBasis, 'quarter');
});

const rowOf = (id, balance, startDate, maturityDate, extra = {}) => ({ balance, cert: { id, startDate, maturityDate, ...extra } });

test('sortCertRows sorts by maturity, opening and value; certificates without the date go last', () => {
  const rows = [rowOf('a', 100, '2026-03-01', '2028-03-01'), rowOf('b', 300, '2025-01-01', '2027-01-01'), rowOf('c', 200, undefined, undefined), rowOf('d', 50, '2026-06-01', '2026-12-01')];
  const ids = (key, dir) => L.sortCertRows(rows, key, dir).map((r) => r.cert.id).join('');
  assert.equal(ids('maturity', 'asc'), 'dbac');
  assert.equal(ids('maturity', 'desc'), 'abdc');
  assert.equal(ids('opening', 'asc'), 'badc');
  assert.equal(ids('opening', 'desc'), 'dabc');
  assert.equal(ids('value', 'desc'), 'bcad');
  assert.equal(ids('value', 'asc'), 'dacb');
});

test('certTimeline places each certificate between its opening and maturity dates', () => {
  const rows = [rowOf('a', 1, '2026-01-01', '2027-01-01'), rowOf('open', 1, '2026-07-01', undefined), rowOf('nostart', 1, undefined, '2026-12-01')];
  const t = L.certTimeline(rows, '2026-07-01');
  assert.equal(t.from, '2026-01-01');
  assert.equal(t.to, '2027-01-01');
  const [a, open, nostart] = t.bars;
  assert.equal(a.left, 0);
  assert.ok(Math.abs(a.width - 100) < 0.001);
  assert.ok(Math.abs(a.elapsed - 181 / 365) < 0.001);
  assert.equal(open.open, true);
  assert.equal(open.left + open.width, 100);
  assert.equal(nostart.noStart, true);
  assert.equal(nostart.left, 0);
  assert.ok(t.todayPct > 40 && t.todayPct < 60);
  assert.ok(t.ticks.length >= 5 && t.ticks.every((x) => x.pct >= 0 && x.pct <= 100));
  // a lone certificate still gets a usable axis
  const solo = L.certTimeline([rowOf('s', 1, '2026-07-01', '2026-08-01')], '2026-07-15');
  assert.ok(diffDaysOf(solo.from, solo.to) >= 120);
});
const diffDaysOf = (a, b) => L.diffDays(a, b);

test('maturityLadder groups the money by month, quarter or year, with gaps and overdue flags', () => {
  const rows = [rowOf('a', 100, '2026-01-01', '2026-12-15'), rowOf('b', 50, '2026-01-01', '2026-12-30'), rowOf('c', 70, '2026-01-01', '2027-02-10'), rowOf('x', 999, '2026-01-01', '2027-03-01', { closed: true }), rowOf('n', 5, '2026-01-01', undefined)];
  const m = L.maturityLadder(rows, '2026-12-20');
  assert.equal(m.unit, 'month');
  assert.deepEqual(m.buckets.map((b) => [b.key, b.amount]), [['2026-12', 150], ['2027-01', 0], ['2027-02', 70]]);
  assert.equal(m.buckets[0].due, true); // one of the two December maturities is already past
  assert.equal(m.buckets[2].due, false);
  const long = L.maturityLadder([rowOf('a', 1, '2026-01-01', '2026-03-01'), rowOf('b', 2, '2026-01-01', '2028-09-01')], '2026-01-01');
  assert.equal(long.unit, 'quarter');
  assert.deepEqual([long.buckets[0].key, long.buckets[long.buckets.length - 1].key], ['2026-Q1', '2028-Q3']);
  const years = L.maturityLadder([rowOf('a', 1, '2026-01-01', '2026-03-01'), rowOf('b', 2, '2026-01-01', '2032-09-01')], '2026-01-01');
  assert.equal(years.unit, 'year');
  assert.equal(years.buckets.length, 7);
  assert.deepEqual(L.maturityLadder([rowOf('n', 1, '2026-01-01', undefined)], '2026-01-01').buckets, []);
});

test('fmtCompact', () => {
  assert.deepEqual([800, 1250, 45000, 1250000, 12000000].map(L.fmtCompact), ['800', '1.3k', '45k', '1.3M', '12M']);
});

test('parseRateText / parseCertCell: thousands commas in values, decimal commas in rates', () => {
  assert.equal(L.parseRateText('18,5'), 18.5);
  assert.equal(L.parseRateText('18.5%'), 18.5);
  assert.equal(L.parseRateText('١٨٫٥'), 18.5);
  assert.equal(L.parseCertCell('rate', '21,5'), '21.5');
  assert.equal(L.parseNumberText('75,000'), 75000);
  assert.equal(L.parseNumberText('1,250,000'), 1250000);
});

test('certReconcile explains the gap between the account balance and the certificates total', () => {
  const k1 = { id: 'k1', name: 'A', openingAmount: 400000, rate: 10, every: 'monthly', paid: [] };
  const k2 = { id: 'k2', name: 'B', openingAmount: 250000, rate: 10, every: 'monthly', paid: [] };
  const acc = { id: 'c', type: 'certificate', openingBalance: 650000, certs: [k1, k2] };
  // consistent account: no gap
  const clean = L.certReconcile(acc, [], [], '2026-11-30');
  assert.equal(clean.diff, 0);
  assert.equal(clean.certTotal, 650000);
  // a plain transfer out of 75,000 (not tied to a certificate) makes the balance lower than the certificates total
  const transfers = [{ id: 't', date: '2026-11-01', fromId: 'c', toId: 'bank', amount: 75000 }];
  const r = L.certReconcile(acc, [], transfers, '2026-11-30');
  assert.equal(r.ledger, 575000);
  assert.equal(r.certTotal, 650000);
  assert.equal(r.diff, -75000);
  assert.equal(r.untiedTransfers, -75000);
  assert.equal(r.untiedCount, 1);
  // an expense on the account and an unassigned opening amount are explained too
  const acc2 = { ...acc, openingBalance: 700000 };
  const txs = [{ id: 'x', accountId: 'c', type: 'expense', amount: 5000, date: '2026-11-02' }, { id: 'y', accountId: 'c', type: 'income', amount: 100, date: '2026-11-03', certId: 'k1' }];
  const r2 = L.certReconcile(acc2, txs, [], '2026-11-30');
  assert.equal(r2.openingGap, 50000);
  assert.equal(r2.untiedEntries, -5000);
  assert.equal(r2.diff, r2.openingGap + r2.untiedEntries + r2.untiedTransfers);
  // tied entries (certId of an existing certificate) never count as a gap
  assert.equal(r2.ledger - r2.certTotal, 45000);
});

test('applyCertTable: edit values and terms of many certificates, and add new ones', () => {
  const mk = (id, extra = {}) => ({ id, name: id, openingAmount: 100000, rate: 10, rateBasis: 'year', every: 'monthly', startDate: '2026-01-10', firstDate: '2026-12-10', maturityDate: '2028-01-10', payoutAccountId: 'bank', paid: [], ...extra });
  const funded = mk('f', { openingAmount: 0, startDate: undefined });
  const base = () => ({
    accounts: [{ id: 'c', type: 'certificate', openingBalance: 200000, certs: [mk('a'), mk('b'), funded] }, { id: 'bank', type: 'bank' }],
    transactions: [],
    transfers: [{ id: 't', date: '2026-06-01', fromId: 'bank', toId: 'c', amount: 100000, certId: 'f' }],
  });
  const today = '2026-11-30';
  // values: a 100k -> 120k, funded f 100k -> 130k (its starting value adjusts by +30k, not set to 130k)
  const r = L.applyCertTable(base(), 'c', { edits: [{ certId: 'a', value: 120000 }, { certId: 'f', value: 130000 }, { certId: 'b', value: 100000 }] }, today);
  const acc = r.data.accounts[0];
  assert.equal(r.updated, 2);
  assert.equal(acc.certs[0].openingAmount, 120000);
  assert.equal(acc.certs[2].openingAmount, 30000);
  assert.equal(L.certBalance(acc, acc.certs[2], r.data.transactions, r.data.transfers, today), 130000);
  assert.equal(acc.openingBalance, 120000 + 100000 + 30000);
  assert.equal(L.accountBalance(acc, r.data.transactions, r.data.transfers, today), 350000);
  // rate / basis / maturity / name in one go; no change at all -> same data, nothing counted
  const t = L.applyCertTable(base(), 'c', { edits: [{ certId: 'b', name: 'B2', rate: 12, rateBasis: 'term', maturityDate: '2029-01-10' }] }, today);
  assert.deepEqual([t.data.accounts[0].certs[1].name, t.data.accounts[0].certs[1].rate, t.data.accounts[0].certs[1].rateBasis, t.data.accounts[0].certs[1].maturityDate], ['B2', 12, 'term', '2029-01-10']);
  const same = L.applyCertTable(base(), 'c', { edits: [{ certId: 'a', value: 100000, rate: 10, rateBasis: 'year', every: 'monthly', startDate: '2026-01-10', maturityDate: '2028-01-10' }] }, today);
  assert.equal(same.updated, 0);
  // frequency change re-anchors after today; opening date change too; at maturity clears the first payout date
  const q = L.applyCertTable(base(), 'c', { edits: [{ certId: 'a', every: 'quarterly' }] }, today);
  assert.equal(q.data.accounts[0].certs[0].firstDate, '2027-01-10'); // Jan 10 +3 = Apr 10 2026 ... first after 2026-11-30
  const m = L.applyCertTable(base(), 'c', { edits: [{ certId: 'a', every: 'maturity', maturityDate: '2028-01-10' }] }, today);
  assert.equal(m.data.accounts[0].certs[0].firstDate, undefined);
  // new rows are created like the bulk add and counted
  const n = L.applyCertTable(base(), 'c', { creates: [{ name: 'New', value: 5000, rate: 9, rateBasis: 'year', every: 'yearly', startDate: '2026-11-01', payoutAccountId: 'bank' }] }, today);
  assert.equal(n.added, 1);
  assert.equal(n.data.accounts[0].certs.length, 4);
  assert.equal(n.data.accounts[0].openingBalance, 200000 + 5000);
  // redeemed certificates are left alone
  const closed = base();
  closed.accounts[0].certs[0].closed = true;
  assert.equal(L.applyCertTable(closed, 'c', { edits: [{ certId: 'a', value: 1 }] }, today).updated, 0);
});

test('parseCertCell reads a name cell as typed', () => {
  assert.equal(L.parseCertCell('name', '  NBE 3y  '), 'NBE 3y');
});

test('nextAnchoredDate gives the first payout date after today', () => {
  assert.equal(L.nextAnchoredDate('2026-01-31', 'monthly', '2026-11-30'), '2026-12-31');
  assert.equal(L.nextAnchoredDate('2026-08-10', 'quarterly', '2026-11-30'), '2027-02-10');
  assert.equal(L.nextAnchoredDate('2026-08-10', 'maturity', '2026-11-30'), undefined);
});

test('applyCertTable can change where each certificate pays its interest', () => {
  const mk = (id, pay) => ({ id, name: id, openingAmount: 1000, rate: 12, rateBasis: 'year', every: 'monthly', startDate: '2026-01-10', firstDate: '2026-12-10', payoutAccountId: pay, paid: [] });
  const data = { accounts: [{ id: 'c', type: 'certificate', openingBalance: 3000, certs: [mk('a', 'bank'), mk('b', 'bank'), mk('r', '')] }, { id: 'bank', type: 'bank' }, { id: 'cash', type: 'cash' }], transactions: [], transfers: [] };
  const r = L.applyCertTable(data, 'c', { edits: [{ certId: 'a', payoutAccountId: 'cash' }, { certId: 'b', payoutAccountId: 'bank' }, { certId: 'r', payoutAccountId: '' }] }, '2026-11-30');
  assert.deepEqual(r.data.accounts[0].certs.map((c) => c.payoutAccountId), ['cash', 'bank', '']);
  assert.equal(r.updated, 1); // only the one that really changed
  // a new row carries its own payout account, and interest goes where each certificate says
  const n = L.applyCertTable(r.data, 'c', { creates: [{ name: 'N', value: 1200, rate: 12, rateBasis: 'year', every: 'monthly', startDate: '2026-10-01', payoutAccountId: 'cash' }] }, '2026-11-30', true);
  const acc = L.accrueInterest(n.data, '2026-12-11');
  const byPayout = (id) => acc.transactions.filter((t) => t.accountId === id).length;
  assert.ok(byPayout('cash') >= 1);
});

const tx2 = (date, type, amount, categoryId, note = '') => ({ id: date + amount + categoryId + note, date, type, amount, categoryId, note });

test('periodTotals and previousMonths', () => {
  const txs = [tx2('2026-10-01', 'income', 1000, 'i1'), tx2('2026-10-02', 'expense', 300, 'a'), tx2('2026-11-02', 'expense', 100, 'a'), tx2('2026-09-02', 'expense', 999, 'a')];
  const p = L.periodTotals(txs, ['2026-10', '2026-11']);
  assert.deepEqual([p.income, p.expense, p.net, p.savingsRate, p.avgExpense], [1000, 400, 600, 60, 200]);
  assert.deepEqual(L.previousMonths(['2026-10', '2026-11']), ['2026-08', '2026-09']);
  assert.deepEqual(L.previousMonths([]), []);
});

test('itemBreakdown ranks items with share, average, count, biggest entry and change vs the previous period', () => {
  const txs = [
    tx2('2026-10-01', 'expense', 600, 'food'), tx2('2026-11-01', 'expense', 400, 'food'),
    tx2('2026-11-05', 'expense', 100, 'fun'), tx2('2026-10-06', 'expense', 100, 'fun'),
    tx2('2026-09-01', 'expense', 500, 'food'), tx2('2026-09-02', 'expense', 50, 'fun'),
    tx2('2026-10-07', 'income', 5000, 'salary'),
  ];
  const months = ['2026-10', '2026-11'];
  const b = L.itemBreakdown(txs, months, 'expense', L.previousMonths(months));
  assert.equal(b.total, 1200);
  assert.deepEqual(b.rows.map((r) => r.categoryId), ['food', 'fun']);
  const food = b.rows[0];
  assert.deepEqual([food.total, food.count, food.max, food.avgPerMonth, food.share, food.monthly], [1000, 2, 600, 500, 1000 / 1200, [600, 400]]);
  assert.equal(food.prevTotal, 500);
  assert.equal(food.change, 100);
  assert.equal(b.rows[1].change, 300); // 200 now vs 50 before
  assert.equal(L.itemBreakdown(txs, months, 'income').rows[0].categoryId, 'salary');
  assert.equal(L.itemBreakdown(txs, months, 'income', []).rows[0].change, null); // nothing to compare with
});

test('noteBreakdown groups by note ignoring case and spacing; largestEntries; sortItems', () => {
  const txs = [tx2('2026-10-01', 'expense', 50, 'food', 'Lunch'), tx2('2026-10-02', 'expense', 70, 'food', ' lunch '), tx2('2026-10-03', 'expense', 40, 'food', 'coffee'), tx2('2026-10-04', 'expense', 10, 'food', ''), tx2('2026-10-05', 'expense', 999, 'other', 'x')];
  const n = L.noteBreakdown(txs, ['2026-10'], 'expense', 'food');
  assert.deepEqual(n.map((x) => [x.note, x.total, x.count]), [['Lunch', 120, 2], ['coffee', 40, 1], ['', 10, 1]]);
  assert.ok(Math.abs(n[0].share - 120 / 170) < 1e-9);
  assert.deepEqual(L.largestEntries(txs, ['2026-10'], 'expense', 'food', 2).map((t) => t.amount), [70, 50]);
  const rows = [{ categoryId: 'a', total: 100, count: 5, avgPerMonth: 20, change: 10 }, { categoryId: 'b', total: 300, count: 1, avgPerMonth: 60, change: null }, { categoryId: 'c', total: 200, count: 9, avgPerMonth: 40, change: 80 }];
  assert.deepEqual(L.sortItems(rows, 'total').map((r) => r.categoryId), ['b', 'c', 'a']);
  assert.deepEqual(L.sortItems(rows, 'count').map((r) => r.categoryId), ['c', 'a', 'b']);
  assert.deepEqual(L.sortItems(rows, 'change').map((r) => r.categoryId), ['c', 'a', 'b']);
});

// Daylight saving: a local day can be 23 or 25 hours long. Date math must still move exactly one calendar day
// (it used to add 24 hours to local midnight, which stayed on the same date on the 25 hour day and froze the account page).
test('date math is exact in time zones with daylight saving', async () => {
  const { execFileSync } = await import('node:child_process');
  const code = `
    import * as L from ${JSON.stringify(new URL('../src/logic.js', import.meta.url).href)};
    const out = {};
    // every day of a year, one step at a time: must advance by exactly one day each time
    let d = '2026-01-01', bad = 0;
    for (let i = 0; i < 365; i++) { const n = L.addDays(d, 1); if (L.diffDays(d, n) !== 1) bad++; d = n; }
    out.bad = bad; out.end = d;
    out.fallBack = L.addDays('2026-10-29', 1) + ' ' + L.addDays('2026-11-01', 1) + ' ' + L.addDays('2026-03-08', 1);
    out.diff = L.diffDays('2026-10-01', '2026-12-01');
    out.back = L.addDays('2026-11-02', -1);
    out.since = L.daysSince('2026-10-01', '2026-12-01');
    // the account chart: daily points across the whole autumn change must reach the end date
    const acc = { id: 'a', openingBalance: 10 };
    const led = L.accountLedger(acc, [], [], '2026-10-01', '2026-12-01');
    const s = L.balanceSeries(led, '2026-10-01', '2026-12-01');
    out.points = s.length; out.first = s[0].date; out.last = s[s.length - 1].date;
    console.log(JSON.stringify(out));
  `;
  for (const tz of ['Africa/Cairo', 'America/New_York', 'Europe/London', 'Australia/Sydney', 'UTC']) {
    const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ: tz } }).toString());
    assert.equal(out.bad, 0, `${tz}: a day step did not advance exactly one day`);
    assert.equal(out.end, '2027-01-01', tz);
    assert.equal(out.diff, 61, tz);
    assert.equal(out.since, 61, tz);
    assert.equal(out.back, '2026-11-01', tz);
    assert.equal(out.fallBack, '2026-10-30 2026-11-02 2026-03-09', tz);
    assert.deepEqual([out.points, out.first, out.last], [62, '2026-10-01', '2026-12-01'], tz);
  }
});

const certOf = (id, extra = {}) => ({ id, name: id, openingAmount: 0, rate: 12, rateBasis: 'year', every: 'monthly', startDate: '2026-01-10', firstDate: '2026-12-10', maturityDate: '2028-01-10', payoutAccountId: 'bank', paid: [], ...extra });

test('projectPayouts: schedule after today, stops at maturity, compounds when paying into the certificate', () => {
  const today = '2026-12-02';
  const m = L.projectPayouts(certOf('a'), 100000, today, '2027-03-31');
  assert.deepEqual(m.map((p) => [p.date, p.amount]), [['2026-12-10', 1000], ['2027-01-10', 1000], ['2027-02-10', 1000], ['2027-03-10', 1000]]);
  assert.deepEqual(L.projectPayouts(certOf('a', { maturityDate: '2027-01-31' }), 100000, today, '2027-12-31').length, 2);
  const c = L.projectPayouts(certOf('c', { payoutAccountId: '' }), 100000, today, '2027-02-28');
  assert.deepEqual(c.map((p) => p.amount), [1000, 1010, 1020.1]);
  const q = L.projectPayouts(certOf('q', { every: 'quarterly', firstDate: '2026-11-10' }), 100000, today, '2027-12-31');
  assert.deepEqual(q.map((p) => p.date), ['2027-02-10', '2027-05-10', '2027-08-10', '2027-11-10']);
  const mat = L.projectPayouts(certOf('x', { every: 'maturity', startDate: '2026-04-01', maturityDate: '2027-04-01' }), 50000, today, '2027-12-31');
  assert.deepEqual(mat.map((p) => [p.date, p.amount]), [['2027-04-01', 6000]]);
  assert.deepEqual(L.projectPayouts(certOf('x', { closed: true }), 1, today, '2030-01-01'), []);
  assert.deepEqual(L.projectPayouts(certOf('x', { every: 'maturity', maturityDate: '2027-04-01' }), 50000, today, '2027-03-31'), []); // beyond the horizon
});

test('interestSchedule totals each of the next months and the payouts behind them', () => {
  const rows = [
    { cert: certOf('a', { rate: 12 }), balance: 100000, accId: 'c' },
    { cert: certOf('b', { rate: 24, every: 'quarterly', firstDate: '2026-12-20' }), balance: 50000, accId: 'c' },
    { cert: certOf('gone', { closed: true }), balance: 999999, accId: 'c' },
  ];
  const s = L.interestSchedule(rows, '2026-12-02', 4);
  assert.deepEqual(s.months.map((m) => m.key), ['2026-12', '2027-01', '2027-02', '2027-03']);
  assert.deepEqual(s.months.map((m) => m.total), [1000 + 3000, 1000, 1000, 1000 + 3000]);
  assert.equal(s.total, 10000);
  assert.equal(s.average, 2500);
  assert.equal(s.best.key, '2026-12');
  assert.deepEqual(s.months[0].items.map((i) => [i.certId, i.date, i.amount]), [['a', '2026-12-10', 1000], ['b', '2026-12-20', 3000]]);
  assert.deepEqual(s.next && [s.next.certId, s.next.date], ['a', '2026-12-10']);
  assert.equal(s.perCert.get('a'), 4000);
  assert.deepEqual(L.interestSchedule([], '2026-12-02', 3).months.map((m) => m.total), [0, 0, 0]);
});

test('interestScheduleAll covers every active certificates account; sortCertRows can sort by interest', () => {
  const acc = { id: 'c', type: 'certificate', openingBalance: 100000, certs: [certOf('a', { openingAmount: 100000 })] };
  const archived = { id: 'old', type: 'certificate', archived: true, openingBalance: 5, certs: [certOf('z', { openingAmount: 5000 })] };
  const s = L.interestScheduleAll([acc, archived, { id: 'bank', type: 'bank' }], [], [], '2026-12-02', 2);
  assert.deepEqual(s.months.map((m) => m.total), [1000, 1000]);
  assert.equal(s.months[0].items[0].accId, 'c');
  const rows = [{ cert: { id: 'x' }, balance: 1, yearly: 10 }, { cert: { id: 'y' }, balance: 99, yearly: 500 }, { cert: { id: 'z' }, balance: 50, yearly: 70 }];
  assert.equal(L.sortCertRows(rows, 'interest', 'desc').map((r) => r.cert.id).join(''), 'yzx');
  assert.equal(L.sortCertRows(rows, 'interest', 'asc').map((r) => r.cert.id).join(''), 'xzy');
});

test('saveRecurringFromTx: the entry becomes the payment of its month, later months show as due', () => {
  const tx = { id: 'x', type: 'expense', amount: 450, categoryId: 'c-bills', date: '2026-12-05', note: 'Internet', accountId: 'a' };
  const data = { recurring: [], payments: {}, transactions: [tx] };
  const rec = { name: 'Internet', categoryId: 'c-bills', amount: 450, dueDay: 5, startMonth: '2026-12' };
  const out = L.saveRecurringFromTx(data, rec, 'x');
  assert.equal(out.recurring.length, 1);
  const id = out.recurring[0].id;
  assert.ok(id);
  assert.deepEqual(out.payments, { [`${id}|2026-12`]: { txId: 'x' } });
  assert.deepEqual([out.transactions[0].recurringId, out.transactions[0].month], [id, '2026-12']);
  assert.equal(L.recurringStatus(out.recurring[0], '2026-12', out.payments, '2026-12'), 'paid');
  assert.equal(L.recurringStatus(out.recurring[0], '2027-01', out.payments, '2026-12'), 'upcoming');
  assert.equal(L.recurringStatus(out.recurring[0], '2027-01', out.payments, '2027-01'), 'unpaid');
  // starting after the entry's month: the recurring payment is created but the entry is not counted
  const later = L.saveRecurringFromTx(data, { ...rec, startMonth: '2027-01' }, 'x');
  assert.deepEqual(later.payments, {});
  assert.equal(later.transactions[0].recurringId, undefined);
  // ending before the entry's month, or an unknown entry id: same
  assert.deepEqual(L.saveRecurringFromTx(data, { ...rec, startMonth: '2026-01', endMonth: '2026-11' }, 'x').payments, {});
  assert.equal(L.saveRecurringFromTx(data, rec, 'nope').recurring.length, 1);
  // an earlier start gives the months in between as unpaid, the entry's own month as paid
  const early = L.saveRecurringFromTx(data, { ...rec, startMonth: '2026-10' }, 'x');
  const r = early.recurring[0];
  assert.deepEqual(['2026-10', '2026-11', '2026-12'].map((m) => L.recurringStatus(r, m, early.payments, '2026-12')), ['unpaid', 'unpaid', 'paid']);
  // the month already has a payment: nothing is overwritten
  const taken = L.saveRecurringFromTx({ ...data, payments: { 'r1|2026-12': { txId: 'other' } } }, { ...rec, id: 'r1' }, 'x');
  assert.equal(taken.payments['r1|2026-12'].txId, 'other');
});

const mkRec = (id, extra = {}) => ({ id, name: id, categoryId: 'c-bills', amount: 100, dueDay: 5, startMonth: '2026-01', accountId: 'a1', ...extra });

test('recurringByMonth totals the planned, paid and unpaid amounts of each month', () => {
  const recs = [mkRec('r1', { amount: 1000 }), mkRec('r2', { amount: 400, startMonth: '2026-03', endMonth: '2026-09' }), mkRec('r3', { amount: 50, startMonth: '2027-01' })];
  const txs = [{ id: 't1', amount: 980 }, { id: 't2', amount: 410 }];
  const payments = { 'r1|2026-10': { txId: 't1' }, 'r2|2026-09': { txId: 't2' } };
  const m = L.recurringByMonth(recs, payments, txs, 2026, '2026-10');
  assert.equal(m.length, 12);
  assert.deepEqual([m[0].planned, m[0].count], [1000, 1]);
  assert.deepEqual([m[2].planned, m[2].count], [1400, 2]); // March: r1 + r2
  assert.equal(m[9].planned, 1000); // October: r2 ended in September
  assert.deepEqual([m[9].paid, m[9].paidCount, m[9].unpaid], [980, 1, 0]);
  assert.deepEqual([m[8].paid, m[8].unpaid], [410, 1000]); // September: r2 paid (actual 410), r1 unpaid
  assert.equal(m[10].unpaid, 0); // November is after "now": not overdue yet
  assert.deepEqual([m[10].left, m[9].left, m[8].left], [1000, 0, 1000]); // left = not paid yet, overdue or coming
  assert.equal(L.recurringByMonth(recs, payments, txs, 2027, '2026-10')[0].planned, 1050);
});

test('recurringBreakdown groups the month by account or category with totals and shares', () => {
  const recs = [mkRec('a', { amount: 600, accountId: 'bank' }), mkRec('b', { amount: 300, accountId: 'card', categoryId: 'c-fun' }), mkRec('c', { amount: 100, accountId: 'bank' }), mkRec('old', { amount: 999, accountId: 'bank', endMonth: '2026-05' })];
  const byAcc = L.recurringBreakdown(recs, '2026-10', (r) => r.accountId || '');
  assert.deepEqual(byAcc.map((g) => [g.key, g.total, g.count]), [['bank', 700, 2], ['card', 300, 1]]);
  assert.equal(byAcc[0].share, 0.7);
  assert.deepEqual(L.recurringBreakdown(recs, '2026-10', (r) => r.categoryId).map((g) => [g.key, g.total]), [['c-bills', 700], ['c-fun', 300]]);
  assert.deepEqual(L.recurringBreakdown(recs, '2026-03', (r) => r.accountId).map((g) => g.total), [1699, 300]);
});

test('recurringStats: yearly numbers and the on-time rate', () => {
  const recs = [mkRec('r1', { amount: 100, dueDay: 10 }), mkRec('r2', { amount: 300, dueDay: 1 })];
  const txs = [{ id: 'a', amount: 100, date: '2026-10-08' }, { id: 'b', amount: 300, date: '2026-10-03' }, { id: 'c', amount: 100, date: '2026-09-10' }];
  const payments = { 'r1|2026-10': { txId: 'a' }, 'r2|2026-10': { txId: 'b' }, 'r1|2026-09': { txId: 'c' } };
  const s = L.recurringStats(recs, payments, txs, 2026, '2026-10');
  assert.equal(s.planned, 12 * 400);
  assert.equal(s.paid, 500);
  assert.equal(s.remaining, 12 * 400 - (100 + 300 + 100)); // the planned amount of every payment not paid yet
  assert.equal(s.average, 400);
  assert.equal(s.highest.planned, 400);
  assert.equal(s.activeNow, 2);
  assert.equal(s.measured, 3);
  assert.equal(s.onTimeRate, 67); // r1 on time twice (8th, 10th), r2 paid on the 3rd for a due day of the 1st
  assert.equal(L.recurringStats([], {}, [], 2026, '2026-10').onTimeRate, null);
});

test('sortRecurring by due day, amount, name or account', () => {
  const recs = [mkRec('b', { amount: 50, dueDay: 20, accountId: 'z' }), mkRec('a', { amount: 900, dueDay: 5, accountId: 'y' }), mkRec('c', { amount: 300, dueDay: 12, accountId: 'x' })];
  const names = { x: 'Cash', y: 'Bank', z: 'Card' };
  const ids = (k) => L.sortRecurring(recs, k, (id) => names[id] || '').map((r) => r.id).join('');
  assert.equal(ids('due'), 'acb');
  assert.equal(ids('amount'), 'acb');
  assert.equal(ids('name'), 'abc');
  assert.deepEqual(L.sortRecurring(recs, 'account', (id) => names[id]).map((r) => names[r.accountId]), ['Bank', 'Card', 'Cash']);
});

test('openingFromBalance: known balance on a date gives the opening that reproduces it, later entries still count', () => {
  const acc = { id: 'a', openingBalance: 999999 };
  const txs = [
    { id: '1', date: '2026-01-05', type: 'income', amount: 5000, accountId: 'a' },
    { id: '2', date: '2026-01-10', type: 'expense', amount: 700, accountId: 'a' },
    { id: '3', date: '2026-02-01', type: 'expense', amount: 300, accountId: 'a' },
  ];
  const transfers = [{ id: 't', date: '2026-01-20', fromId: 'b', toId: 'a', amount: 1000 }];
  const open = L.openingFromBalance(acc, txs, transfers, '2026-01-31', 10000);
  assert.equal(open, 10000 - (5000 - 700 + 1000));
  const fixed = { ...acc, openingBalance: open };
  assert.equal(L.accountBalance(fixed, txs, transfers, '2026-01-31'), 10000);
  assert.equal(L.accountBalance(fixed, txs, transfers, '2026-12-31'), 9700);
  // credit card: owing 2000 on that day = balance -2000
  assert.equal(L.accountBalance({ ...acc, openingBalance: L.openingFromBalance(acc, txs, transfers, '2026-01-31', -2000) }, txs, transfers, '2026-01-31'), -2000);
});

test('value override: adjustments count in balance and ledger; owed/available modes; pending per account', () => {
  const acc = { id: 'a', type: 'credit', creditLimit: 50000, openingBalance: -1000, adjustments: [{ id: 'j', date: '2026-03-01', delta: -500, from: -1000, to: -1500 }] };
  assert.equal(L.accountBalance(acc, [], [], '2026-02-28'), -1000);
  assert.equal(L.accountBalance(acc, [], [], '2026-03-01'), -1500);
  const led = L.accountLedger(acc, [], [], '', '');
  assert.equal(led.rows.length, 1);
  assert.equal(led.rows[0].kind, 'adjust');
  assert.equal(led.closing, -1500);
  assert.equal(L.balanceFromInput(acc, 'owed', 2000), -2000);
  assert.equal(L.balanceFromInput(acc, 'available', 45000), -5000);
  assert.equal(L.balanceFromInput(acc, 'balance', 7), 7);
  const recs = [{ id: 'r1', accountId: 'a', amount: 300, startMonth: '2026-01', day: 5 }, { id: 'r2', accountId: 'b', amount: 900, startMonth: '2026-01', day: 5 }];
  const p = L.pendingForAccount(recs, {}, [], 'a', '2026-03');
  assert.equal(p, 300);
});
