import { useMemo, useState } from 'react';
import { useApp } from './store.jsx';
import {
  addMonths, currentMonth, describe, fmt, itemBreakdown, largestEntries, monthOf, monthRange, noteBreakdown, periodTotals, previousMonths,
  repeatability, sortItems, pctChange,
} from './logic.js';
import { BarChart, Donut, Field, LineChart, Sheet } from './ui.jsx';
import AddSheet from './AddSheet.jsx';

const PERIODS = ['3', '6', '12', 'ytd', 'all', 'custom'];
const SORTS = ['total', 'count', 'avg', 'change'];

// "▲ 12%" chip; for expenses an increase is the bad direction.
function Change({ pct, badWhenUp, newLabel }) {
  if (pct === null) return newLabel ? <span className="tag plain">{newLabel}</span> : null;
  if (pct === 0) return <span className="tag plain">＝</span>;
  const up = pct > 0;
  return <span className={'tag ' + ((badWhenUp ? !up : up) ? 'ok' : 'warn')}>{up ? '▲' : '▼'} {Math.abs(pct)}%</span>;
}

// Tiny trend line of an item's monthly amounts.
function Spark({ values, color }) {
  const max = Math.max(...values, 1);
  const w = 64;
  const h = 18;
  const pts = values.map((v, i) => `${values.length === 1 ? w / 2 : (i * (w - 4)) / (values.length - 1) + 2},${h - 2 - (v / max) * (h - 4)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ direction: 'ltr', flex: 'none' }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// One ranked row: name, amount, share bar and the numbers that matter.
function ItemRow({ rank, row, max, type, hasPrev, onOpen }) {
  const { t, catName, catColor, state } = useApp();
  const cur = state.settings.currency;
  const color = catColor(row.categoryId);
  return (
    <button className="rank-row" onClick={() => onOpen(row)}>
      <div className="row between">
        <span className="row" style={{ gap: 8, minWidth: 0 }}>
          <span className="muted small rank-n">{rank}</span>
          <span className="dot" style={{ background: color, width: 12, height: 12 }} />
          <span className="bold rank-name">{catName(row.categoryId)}</span>
        </span>
        <span className="bold" dir="ltr">{fmt(row.total)} {cur}</span>
      </div>
      <div className="meter"><i style={{ width: (row.total / max) * 100 + '%', background: color }} /></div>
      <div className="row between small muted">
        <span>{Math.round(row.share * 100)}% · {row.count === 1 ? t('an.entry') : t('an.entries', { n: row.count })} · {t('an.perMonth', { amt: fmt(row.avgPerMonth) })}</span>
        <span className="row" style={{ gap: 6 }}>
          <Spark values={row.monthly} color={color} />
          <Change pct={row.change} badWhenUp={type === 'expense'} newLabel={hasPrev && row.prevTotal === 0 ? t('an.new') : null} />
        </span>
      </div>
    </button>
  );
}

// One item on its own: numbers, monthly chart, what exactly the money went to (by note) and the biggest entries.
function ItemSheet({ detail, months, hasPrev, onClose }) {
  const { state, t, catName, catColor, monthLabel, dayLabel } = useApp();
  const [edit, setEdit] = useState(null);
  const { row, type } = detail;
  const cur = state.settings.currency;
  const stats = describe(row.monthly);
  const rep = repeatability(row.monthly);
  const notes = noteBreakdown(state.transactions, months, type, row.categoryId);
  const biggest = largestEntries(state.transactions, months, type, row.categoryId, 5);
  const onlyBlank = notes.length === 1 && !notes[0].note;
  const stat = (label, value) => <div className="stat"><div>{label}</div><div dir="ltr">{value}</div></div>;

  return (
    <Sheet title={catName(row.categoryId)} onClose={onClose}>
      <div className="muted small">{monthLabel(months[0])} – {monthLabel(months[months.length - 1])}</div>
      <div className="stats">
        {stat(t('an.total'), fmt(row.total))}
        {stat(t('an.avg'), fmt(row.avgPerMonth))}
        {stat(t('an.count'), row.count)}
      </div>
      <div className="stats">
        {stat(t('an.shareLabel'), Math.round(row.share * 100) + '%')}
        {stat(t('an.highest'), fmt(row.max))}
        <div className="stat"><div>{t('an.changeLabel')}</div><div>{hasPrev ? <Change pct={row.change} badWhenUp={type === 'expense'} newLabel={t('an.new')} /> : '—'}</div></div>
      </div>
      <div className="card">
        <div className="row between">
          <h3>{t('an.monthly')}</h3>
          <span className={'tag ' + (rep.label === 'Regular' ? 'ok' : rep.label === 'Irregular' ? 'mid' : 'warn')}>{t('stats.' + rep.label)}</span>
        </div>
        <LineChart months={months} values={row.monthly} color={catColor(row.categoryId)} />
        <div className="muted small">{t('stats.appears', { n: rep.present, total: rep.total })}{rep.present > 1 ? t('stats.varies', { pct: rep.cv ? Math.round(rep.cv * 100) : 0 }) : ''}</div>
        <div className="muted small">{t('stats.min')} {fmt(stats.min)} · {t('stats.avg')} {fmt(stats.avg)} · {t('stats.max')} {fmt(stats.max)}</div>
      </div>
      <div className="card">
        <h3>{t(type === 'expense' ? 'an.where' : 'an.whereIncome')}</h3>
        {onlyBlank && <div className="muted small">{t('an.noteHint')}</div>}
        {notes.slice(0, 8).map((n) => (
          <div key={n.note} className="note-row">
            <div className="row between"><span>{n.note || t('an.noNote')}</span><b dir="ltr">{fmt(n.total)} {cur}</b></div>
            <div className="meter"><i style={{ width: n.share * 100 + '%', background: catColor(row.categoryId) }} /></div>
            <div className="small muted">{Math.round(n.share * 100)}% · {n.count === 1 ? t('an.entry') : t('an.entries', { n: n.count })}</div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>{t('an.largest')}</h3>
        <div className="list">
          {biggest.map((x) => (
            <button key={x.id} className="item" onClick={() => setEdit(x)}>
              <span className="grow">
                <div>{x.note || t('an.noNote')}</div>
                <div className="muted small">{dayLabel(x.date)} {x.date.slice(0, 4)}</div>
              </span>
              <b className={type === 'income' ? 'amount-in' : 'amount-out'} dir="ltr">{fmt(x.amount)}</b>
            </button>
          ))}
        </div>
      </div>
      {edit && <AddSheet tx={edit} onClose={() => setEdit(null)} />}
    </Sheet>
  );
}

export default function Analytics() {
  const { state, t, catName, catColor } = useApp();
  const nowMonth = currentMonth();
  const [period, setPeriod] = useState('6');
  const [from, setFrom] = useState(addMonths(nowMonth, -11));
  const [to, setTo] = useState(nowMonth);
  const [view, setView] = useState('overview');
  const [sort, setSort] = useState('total');
  const [detail, setDetail] = useState(null);
  const cur = state.settings.currency;
  const txs = state.transactions;

  const months = useMemo(() => {
    if (period === '3') return monthRange(addMonths(nowMonth, -2), nowMonth);
    if (period === '6') return monthRange(addMonths(nowMonth, -5), nowMonth);
    if (period === '12') return monthRange(addMonths(nowMonth, -11), nowMonth);
    if (period === 'ytd') return monthRange(`${nowMonth.slice(0, 4)}-01`, nowMonth);
    if (period === 'all') {
      const first = txs.reduce((m, x) => (x.date < m ? x.date : m), `${nowMonth}-01`);
      return monthRange(monthOf(first), nowMonth);
    }
    return from <= to ? monthRange(from, to) : [];
  }, [period, from, to, nowMonth, txs]);
  const prevMonths = useMemo(() => previousMonths(months), [months]);

  const totals = periodTotals(txs, months);
  const prevTotals = periodTotals(txs, prevMonths);
  const hasPrev = prevTotals.income > 0 || prevTotals.expense > 0;
  const exp = useMemo(() => itemBreakdown(txs, months, 'expense', prevMonths), [txs, months, prevMonths]);
  const inc = useMemo(() => itemBreakdown(txs, months, 'income', prevMonths), [txs, months, prevMonths]);
  const incomeSeries = monthlyOf(txs, months, 'income');
  const expenseSeries = monthlyOf(txs, months, 'expense');
  const open = (type) => (row) => setDetail({ row, type });

  const insight = (b, type) => {
    const lines = [];
    if (b.rows[0]) lines.push(t(type === 'expense' ? 'an.biggestExpense' : 'an.biggestIncome', { name: catName(b.rows[0].categoryId), pct: Math.round(b.rows[0].share * 100) }));
    if (b.rows.length > 3) lines.push(t('an.top3', { pct: Math.round(b.rows.slice(0, 3).reduce((a, r) => a + r.share, 0) * 100), what: t(type === 'expense' ? 'an.top3Expense' : 'an.top3Income') }));
    const grow = b.rows.filter((r) => r.change !== null && r.change > 0 && r.total > 0).sort((a, b2) => b2.change - a.change)[0];
    if (grow) lines.push(t(type === 'expense' ? 'an.fastest' : 'an.fastestIncome', { name: catName(grow.categoryId), pct: grow.change }));
    return lines;
  };

  // the ranked list of one type: donut with the biggest shares, sort chips, every item
  const Items = ({ type, b }) => {
    const rows = sortItems(b.rows, sort);
    const max = Math.max(...b.rows.map((r) => r.total), 1);
    const top = b.rows.slice(0, 4);
    const rest = b.rows.slice(4).reduce((a, r) => a + r.share, 0);
    const slices = [...top.map((r) => ({ color: catColor(r.categoryId), share: r.share })), ...(rest > 0 ? [{ color: '#7A7F85', share: rest }] : [])];
    if (!b.rows.length) return <div className="card"><div className="empty">{t('an.itemsEmpty')}</div></div>;
    return (
      <>
        <div className="card">
          <div className="row" style={{ gap: 16 }}>
            <Donut slices={slices} label={t(type === 'expense' ? 'an.allExpenseItems' : 'an.allIncomeItems')} />
            <div className="grow">
              <div className="muted small">{t(type === 'expense' ? 'an.allExpenseItems' : 'an.allIncomeItems')}</div>
              <div className="big-num" dir="ltr">{fmt(b.total)} <small className="muted">{cur}</small></div>
              <div className="muted small">{t('an.items', { n: b.rows.length })} · {t('an.perMonth', { amt: fmt(b.total / (months.length || 1)) })}</div>
            </div>
          </div>
        </div>
        <div className="chips" role="group" aria-label={t('an.sort')}>
          {SORTS.map((k) => <button key={k} className={'chip dark' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{t('an.sort.' + k)}</button>)}
        </div>
        <div className="card ranks">
          {rows.map((r, i) => <ItemRow key={r.categoryId} rank={i + 1} row={r} max={max} type={type} hasPrev={hasPrev} onOpen={open(type)} />)}
        </div>
      </>
    );
  };

  const TopFive = ({ type, b }) => (
    <div className="card">
      <div className="row between">
        <h3>{t(type === 'expense' ? 'an.topExpenses' : 'an.topIncome')}</h3>
        {b.rows.length > 5 && <button className="btn small secondary" onClick={() => setView(type)}>{t('an.seeAll')} ({b.rows.length})</button>}
      </div>
      {b.rows.length === 0 ? <div className="empty">{t('an.itemsEmpty')}</div> : b.rows.slice(0, 5).map((r, i) => <ItemRow key={r.categoryId} rank={i + 1} row={r} max={b.rows[0].total} type={type} hasPrev={hasPrev} onOpen={open(type)} />)}
    </div>
  );

  return (
    <div className="screen">
      <div className="h1">{t('stats.title')}</div>
      <div className="seg" role="group">
        {['overview', 'expense', 'income'].map((k) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{t('an.tab.' + k)}</button>)}
      </div>
      <div className="chips">
        {PERIODS.map((p) => <button key={p} className={'chip dark' + (period === p ? ' on' : '')} onClick={() => setPeriod(p)}>{t('stats.' + p)}</button>)}
      </div>
      {period === 'custom' && (
        <div className="pair" style={{ gap: 8 }}>
          <Field label={t('stats.from')}><input type="month" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t('stats.to')}><input type="month" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      )}

      {months.length === 0 ? (
        <div className="card"><div className="empty">{t('stats.invalid')}</div></div>
      ) : totals.income === 0 && totals.expense === 0 ? (
        <div className="card"><div className="empty">{t('an.noData')}</div></div>
      ) : view === 'overview' ? (
        <>
          <div className="card">
            <div className="muted small">{t('an.net')}</div>
            <div className="big-num" dir="ltr">{totals.net >= 0 ? '+' : '−'}{fmt(Math.abs(totals.net))} <small className="muted">{cur}</small></div>
            <div className="pair">
              <div className="stat"><div>{t('common.income')}</div><div dir="ltr">{fmt(totals.income)}</div>{hasPrev && <Change pct={pctChange(totals.income, prevTotals.income)} />}</div>
              <div className="stat"><div>{t('common.expenses')}</div><div dir="ltr">{fmt(totals.expense)}</div>{hasPrev && <Change pct={pctChange(totals.expense, prevTotals.expense)} badWhenUp />}</div>
            </div>
            <div className="pair">
              <div className="stat"><div>{t('an.avgMonth')} · {t('common.expenses')}</div><div dir="ltr">{fmt(totals.avgExpense)}</div></div>
              <div className="stat"><div>{t('an.avgMonth')} · {t('common.income')}</div><div dir="ltr">{fmt(totals.avgIncome)}</div></div>
            </div>
            {totals.savingsRate !== null && <div className="small bold">{t('an.savings')}: <span dir="ltr">{totals.savingsRate}%</span></div>}
            {hasPrev && <div className="muted small">{t('an.vsPrev')}</div>}
          </div>
          {(exp.rows.length > 0 || inc.rows.length > 0) && (
            <div className="card">
              <h3>{t('an.insights')}</h3>
              {[...insight(exp, 'expense'), ...insight(inc, 'income')].map((line, i) => <div key={i} className="small">• {line}</div>)}
            </div>
          )}
          <div className="card">
            <h3>{t('stats.ive', { cur })}</h3>
            <BarChart months={months} income={incomeSeries} expense={expenseSeries} />
            <div className="legend">
              <span><i style={{ background: 'var(--chart-income)' }} />{t('common.income')}</span>
              <span><i style={{ background: 'var(--chart-expense)' }} />{t('common.expenses')}</span>
            </div>
          </div>
          <TopFive type="expense" b={exp} />
          <TopFive type="income" b={inc} />
        </>
      ) : view === 'expense' ? (
        <Items type="expense" b={exp} />
      ) : (
        <Items type="income" b={inc} />
      )}
      {detail && <ItemSheet detail={detail} months={months} hasPrev={hasPrev} onClose={() => setDetail(null)} />}
    </div>
  );
}

function monthlyOf(txs, months, type) {
  const idx = new Map(months.map((m, i) => [m, i]));
  const out = months.map(() => 0);
  for (const x of txs) if (x.type === type && idx.has(monthOf(x.date))) out[idx.get(monthOf(x.date))] += x.amount;
  return out;
}
