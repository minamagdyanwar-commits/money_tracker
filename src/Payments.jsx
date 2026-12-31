import { useEffect, useState } from 'react';
import { useApp } from './store.jsx';
import { currentMonth, fmt, fmtCompact, pad2, payKey, recActiveIn, recurringBreakdown, recurringStats, recurringStatus, sortRecurring } from './logic.js';
import { MONTHS_SHORT, MONTH_INITIALS } from './i18n.js';
import { Field, Icon, Sheet, numericOnly, parseAmount } from './ui.jsx';
import PaySheet from './PaySheet.jsx';
import { MonthsChart, ShareBars, ShareDonut } from './PaymentsCharts.jsx';

// Add or edit a recurring payment. `prefill` + `linkTx` start a new one from an entry that was already paid:
// the form is filled from the entry, and the entry can be counted as the payment of its month.
export function RecurringForm({ rec, prefill, linkTx, onSaved, onClose }) {
  const { state, dispatch, t, toast, catName, accName, monthLabel } = useApp();
  const base = rec ?? prefill;
  const cats = state.categories.filter((c) => c.type === 'expense' && (!c.archived || c.id === base?.categoryId));
  const [name, setName] = useState(base?.name ?? '');
  const [categoryId, setCategoryId] = useState(base?.categoryId ?? cats[0]?.id ?? '');
  const [amount, setAmount] = useState(base ? String(base.amount) : '');
  const [dueDay, setDueDay] = useState(String(base?.dueDay ?? 1));
  const [startMonth, setStartMonth] = useState(base?.startMonth ?? currentMonth());
  const [endMonth, setEndMonth] = useState(base?.endMonth ?? '');
  const [accountId, setAccountId] = useState(base?.accountId ?? '');
  const [link, setLink] = useState(true);
  const value = parseAmount(amount);
  const day = Math.min(28, Math.max(1, parseInt(dueDay, 10) || 1));
  const valid = name.trim() && value > 0 && categoryId && startMonth && (!endMonth || endMonth >= startMonth);
  const txMonth = linkTx ? linkTx.date.slice(0, 7) : null;
  const canLink = !rec && !!linkTx && startMonth && txMonth >= startMonth && (!endMonth || txMonth <= endMonth);

  const save = () => {
    const next = { ...(rec || {}), name: name.trim(), categoryId, amount: value, dueDay: day, startMonth, endMonth: endMonth || undefined, accountId: accountId || undefined };
    if (canLink && link) dispatch({ type: 'rec/saveFromTx', rec: next, txId: linkTx.id });
    else dispatch({ type: 'rec/save', rec: next });
    toast(linkTx ? t('rec.createdFromEntry', { name: next.name }) : t('rec.saved'));
    onSaved?.();
    onClose();
  };
  const remove = () => {
    if (!window.confirm(t('rec.confirmDelete'))) return;
    dispatch({ type: 'rec/delete', id: rec.id });
    onClose();
  };

  return (
    <Sheet title={rec ? t('rec.editTitle') : linkTx ? t('rec.fromEntry') : t('rec.newTitle')} onClose={onClose}>
      <Field label={t('rec.name')}><input type="text" placeholder={t('rec.namePh')} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t('add.category')}>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {cats.map((c) => <option key={c.id} value={c.id}>{catName(c.id)}</option>)}
        </select>
      </Field>
      {state.accounts.filter((a) => !a.archived).length > 1 && (
        <Field label={t('acc.field')}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">—</option>
            {state.accounts.filter((a) => !a.archived || a.id === accountId).map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
          </select>
        </Field>
      )}
      <Field label={t('pay.amount', { cur: state.settings.currency })}><input inputMode="decimal" value={amount} onChange={(e) => setAmount(numericOnly(e.target.value))} /></Field>
      <Field label={t('rec.dueDay')}><input inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, '').slice(0, 2))} /></Field>
      <Field label={t('rec.starts')}><input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} /></Field>
      <Field label={t('rec.ends')}><input type="month" value={endMonth} onChange={(e) => setEndMonth(e.target.value)} /></Field>
      {canLink && (
        <>
          <Field label={t('rec.linkEntry', { month: monthLabel(txMonth) })}><input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} /></Field>
          <div className="muted small">{t('rec.linkHint', { month: monthLabel(txMonth) })}</div>
        </>
      )}
      <button className="btn block" disabled={!valid} onClick={save}>{t('common.save')}</button>
      {rec && <button className="btn danger" onClick={remove}>{t('rec.delete')}</button>}
    </Sheet>
  );
}

export function RecurringList({ onClose }) {
  const { state, t, catName } = useApp();
  const [editing, setEditing] = useState(undefined); // undefined = list, null = new, object = edit
  if (editing !== undefined) return <RecurringForm rec={editing} onClose={() => setEditing(undefined)} />;
  return (
    <Sheet title={t('rec.title')} onClose={onClose}>
      {state.recurring.length === 0 && <div className="empty">{t('rec.hint')}</div>}
      <div className="card" style={{ padding: '4px 16px' }}>
        <div className="list">
          {state.recurring.map((r) => (
            <button key={r.id} className="item" onClick={() => setEditing(r)}>
              <span className="grow">
                <div>{r.name}</div>
                <div className="muted small">{t('rec.day', { cat: catName(r.categoryId), day: r.dueDay })}</div>
              </span>
              <b>{fmt(r.amount)}</b>
            </button>
          ))}
        </div>
      </div>
      <button className="btn" onClick={() => setEditing(null)}>{t('rec.add')}</button>
    </Sheet>
  );
}

const DEFAULT_UI = {
  view: 'list', sort: 'due', group: 'none', account: 'all', category: 'all', status: 'all', ended: false,
  charts: { stats: true, monthly: true, account: true, category: true, top: true, table: true },
};
const CHART_KEYS = ['stats', 'monthly', 'account', 'category', 'top', 'table'];

// Sort / group / filter choices and which charts to show. Saved in the settings so they stay as you left them.
function CustomizeSheet({ ui, update, onClose }) {
  const { state, t, accName, catName } = useApp();
  const usedCats = [...new Set(state.recurring.map((r) => r.categoryId))];
  const seg = (key, options) => (
    <div className="seg" role="group">
      {options.map(([k, label]) => <button key={k} className={ui[key] === k ? 'on' : ''} onClick={() => update({ [key]: k })}>{label}</button>)}
    </div>
  );
  return (
    <Sheet title={t('pay.customizeTitle')} onClose={onClose}>
      <div className="muted small bold">{t('pay.sortBy')}</div>
      {seg('sort', ['due', 'amount', 'name', 'account'].map((k) => [k, t('pay.sort.' + k)]))}
      <div className="muted small bold">{t('pay.groupBy')}</div>
      {seg('group', ['none', 'account', 'category'].map((k) => [k, t('pay.group.' + k)]))}
      <div className="muted small bold">{t('pay.filterStatus')}</div>
      {seg('status', ['all', 'unpaid', 'paid'].map((k) => [k, t('pay.status.' + k)]))}
      <Field label={t('pay.filterAccount')}>
        <select value={ui.account} onChange={(e) => update({ account: e.target.value })}>
          <option value="all">{t('pay.allAccounts')}</option>
          {state.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
          <option value="none">{t('pay.noAccountOpt')}</option>
        </select>
      </Field>
      <Field label={t('pay.filterCategory')}>
        <select value={ui.category} onChange={(e) => update({ category: e.target.value })}>
          <option value="all">{t('pay.allCategories')}</option>
          {usedCats.map((id) => <option key={id} value={id}>{catName(id)}</option>)}
        </select>
      </Field>
      <Field label={t('pay.showEnded')}><input type="checkbox" checked={ui.ended} onChange={(e) => update({ ended: e.target.checked })} /></Field>
      <div className="muted small bold">{t('pay.chartsToShow')}</div>
      <div className="chips">
        {CHART_KEYS.map((k) => (
          <button key={k} className={'chip' + (ui.charts[k] ? ' on' : '')} aria-pressed={ui.charts[k]} onClick={() => update({ charts: { ...ui.charts, [k]: !ui.charts[k] } })}>{t('pay.ch.' + k)}</button>
        ))}
      </div>
      <button className="btn secondary" onClick={() => update({ ...DEFAULT_UI, charts: { ...DEFAULT_UI.charts } })}>{t('pay.reset')}</button>
      <button className="btn block" onClick={onClose}>{t('pay.done')}</button>
    </Sheet>
  );
}

export default function Payments() {
  const { state, dispatch, t, lang, accName, catName, catColor, monthLabel, monthShort, dayLabel } = useApp();
  const nowMonth = currentMonth();
  const nowYear = Number(nowMonth.slice(0, 4));
  const [year, setYear] = useState(nowYear);
  const [focus, setFocus] = useState(nowMonth);
  const [pay, setPay] = useState(null);
  const [edit, setEdit] = useState(undefined); // undefined closed, null new, object edit
  const [manage, setManage] = useState(false);
  const [custom, setCustom] = useState(false);
  const cur = state.settings.currency;
  const ui = { ...DEFAULT_UI, ...(state.settings.payUi || {}), charts: { ...DEFAULT_UI.charts, ...(state.settings.payUi?.charts || {}) } };
  const update = (patch) => dispatch({ type: 'settings', settings: { payUi: { ...ui, ...patch } } });
  const shortNames = MONTHS_SHORT[lang];
  // keep the focused month visible in the month strip
  useEffect(() => {
    document.querySelector('.mchip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [focus, year]);

  const accountLabel = (id) => (id ? accName(id) : t('pay.noAccount'));
  const filtered = state.recurring.filter((r) => (ui.account === 'all' || (ui.account === 'none' ? !r.accountId : r.accountId === ui.account)) && (ui.category === 'all' || r.categoryId === ui.category));
  const stats = recurringStats(filtered, state.payments, state.transactions, year, nowMonth);
  const fm = stats.months.find((m) => m.month === focus) ?? stats.months[0];
  const pct = fm.planned ? Math.min(100, (fm.paid / fm.planned) * 100) : 0;
  const statusOf = (r) => recurringStatus(r, focus, state.payments, nowMonth);
  const paymentOf = (r) => {
    const p = state.payments[payKey(r.id, focus)];
    return p ? state.transactions.find((x) => x.id === p.txId) : null;
  };
  const filtersOn = ui.account !== 'all' || ui.category !== 'all';

  // rows of the list for the focused month
  const rows = sortRecurring(
    filtered.filter((r) => {
      if (!ui.ended && !recActiveIn(r, focus)) return false;
      const st = statusOf(r);
      if (ui.status === 'paid') return st === 'paid';
      if (ui.status === 'unpaid') return st === 'unpaid' || st === 'upcoming';
      return true;
    }),
    ui.sort,
    (id) => accountLabel(id)
  );
  const groups = [];
  for (const r of rows) {
    const key = ui.group === 'account' ? r.accountId || '' : ui.group === 'category' ? r.categoryId : 'all';
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, items: [], total: 0 }));
    g.items.push(r);
    if (recActiveIn(r, focus)) g.total += r.amount;
  }
  const groupLabel = (key) => (ui.group === 'account' ? accountLabel(key) : ui.group === 'category' ? catName(key) : '');

  const byAccount = recurringBreakdown(filtered, focus, (r) => r.accountId || '');
  const byCategory = recurringBreakdown(filtered, focus, (r) => r.categoryId);
  const accColor = (key) => state.accounts.find((a) => a.id === key)?.color ?? '#7A7F85';
  const top = filtered.filter((r) => recActiveIn(r, focus)).sort((a, b) => b.amount - a.amount).slice(0, 8);

  const Row = ({ r }) => {
    const st = statusOf(r);
    const tx = paymentOf(r);
    const active = recActiveIn(r, focus);
    const tag = st === 'paid' ? 'ok' : st === 'unpaid' ? 'warn' : 'plain';
    return (
      <div className="pay-row" style={{ opacity: active ? 1 : 0.5 }}>
        <button className="pay-main" onClick={() => active && setPay({ rec: r, month: focus })} aria-label={r.name}>
          <span className="dot" style={{ background: catColor(r.categoryId), width: 12, height: 12 }} />
          <span className="grow">
            <div className="bold" dir="auto">{r.name}</div>
            <div className="muted small">{t('pay.dueDay', { day: r.dueDay })} · {r.accountId ? t('pay.from', { name: accName(r.accountId) }) : t('pay.noAccount')}</div>
            {tx && <div className="muted small">{t('pay.rowPaidOn', { date: dayLabel(tx.date) })}{tx.amount !== r.amount ? ' · ' + t('pay.paidAmount', { amt: fmt(tx.amount) }) : ''}{tx.accountId && tx.accountId !== r.accountId ? ' · ' + t('pay.from', { name: accName(tx.accountId) }) : ''}</div>}
            {!active && <div className="muted small">{t('pay.inactive')}</div>}
          </span>
          <span className="pay-amt">
            <b dir="ltr">{fmt(r.amount)}</b>
            {active && <span className={'tag ' + tag}>{t(st === 'paid' ? 'payments.paidL' : st === 'unpaid' ? 'payments.unpaidL' : 'payments.upcomingL')}</span>}
          </span>
        </button>
        <button className="iconbtn" aria-label={t('pay.edit') + ' ' + r.name} onClick={() => setEdit(r)}>✎</button>
      </div>
    );
  };

  const tile = (label, value, sub) => (
    <div className="stat"><div>{label}</div><div dir="ltr">{value}</div>{sub && <span className="small muted stat-sub">{sub}</span>}</div>
  );

  return (
    <div className="screen">
      <div className="row between">
        <div className="h1">{t('payments.title')}</div>
        <div className="row" style={{ gap: 0, fontWeight: 700 }}>
          <button className="iconbtn" aria-label={t('payments.prevYear')} onClick={() => { setYear(year - 1); setFocus(`${year - 1}-${focus.slice(5)}`); }}><Icon name="left" size={20} className="flip" /></button>
          {year}
          <button className="iconbtn" aria-label={t('payments.nextYear')} onClick={() => { setYear(year + 1); setFocus(`${year + 1}-${focus.slice(5)}`); }}><Icon name="right" size={20} className="flip" /></button>
        </div>
      </div>

      <div className="hero">
        <div className="row between">
          <span className="label">{t('pay.focusPlanned', { month: monthLabel(focus) })}</span>
          {filtersOn && <span className="label">{t('pay.filtered')}</span>}
        </div>
        <div className="big" dir="ltr">{fmt(fm.planned)} <small>{cur}</small></div>
        <div className="pair">
          <div><span className="label">{t('pay.focusPaid')}</span><b style={{ color: 'var(--income)' }}>{fmt(fm.paid)}</b></div>
          <div><span className="label">{t('pay.focusLeft')}</span><b style={{ color: 'var(--expense)' }}>{fmt(fm.left)}</b></div>
        </div>
        <div className="bar"><i style={{ width: pct + '%' }} /></div>
        <div className="label small">{t('pay.yearLine', { paid: fmt(stats.paid), planned: fmt(stats.planned) })}</div>
      </div>

      <div className="month-strip" role="group" aria-label={t('pay.tapMonth')}>
        {stats.months.map((m, i) => (
          <button key={m.month} className={'mchip' + (m.month === focus ? ' on' : '')} onClick={() => setFocus(m.month)} aria-pressed={m.month === focus}>
            <span>{shortNames[i].slice(0, 3)}</span>
            <b dir="ltr">{m.planned ? fmtCompact(m.planned) : '—'}</b>
            {m.unpaid > 0 && <i className="mdot" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className="row between" style={{ gap: 8 }}>
        <div className="seg" role="group" style={{ flex: 1 }}>
          {['list', 'grid', 'charts'].map((k) => <button key={k} className={ui.view === k ? 'on' : ''} onClick={() => update({ view: k })}>{t('pay.view.' + k)}</button>)}
        </div>
        <button className="btn small secondary" onClick={() => setCustom(true)}>⚙ {t('pay.customize')}</button>
      </div>

      {state.recurring.length === 0 ? (
        <div className="card">
          <div className="empty">{t('payments.none')}</div>
          <button className="btn" onClick={() => setEdit(null)}>{t('payments.addFirst')}</button>
        </div>
      ) : ui.view === 'list' ? (
        <div className="card">
          {groups.length === 0 ? (
            <div className="empty">{t('pay.noneInMonth')}</div>
          ) : (
            groups.map((g) => (
              <div key={g.key}>
                {ui.group !== 'none' && (
                  <div className="row between group-head">
                    <span dir="auto">{groupLabel(g.key)}</span>
                    <span dir="ltr">{t('pay.groupTotal', { amt: fmt(g.total) + ' ' + cur })}</span>
                  </div>
                )}
                {g.items.map((r) => <Row key={r.id} r={r} />)}
              </div>
            ))
          )}
        </div>
      ) : ui.view === 'grid' ? (
        <div className="card" style={{ padding: '14px 12px' }}>
          <div className="grid-head">
            <div style={{ width: 92, flex: 'none' }} />
            <div className="cells" dir="ltr">{MONTH_INITIALS[lang].map((m, i) => <span className="m" key={i}>{m}</span>)}</div>
          </div>
          {sortRecurring(filtered, ui.sort, accountLabel).map((r) => (
            <div className="grid-row" key={r.id}>
              <button className="grid-name" onClick={() => setEdit(r)} aria-label={t('payments.edit', { name: r.name })}>{r.name}</button>
              <div className="cells" dir="ltr">
                {shortNames.map((mn, i) => {
                  const month = `${year}-${pad2(i + 1)}`;
                  const status = recurringStatus(r, month, state.payments, nowMonth);
                  return <button key={month} className={'cell ' + status} disabled={status === 'none'} aria-label={t('payments.cell', { name: r.name, month: mn, year, status })} onClick={() => setPay({ rec: r, month })} />;
                })}
              </div>
            </div>
          ))}
          <div className="legend">
            <span><i style={{ background: 'var(--accent)' }} />{t('payments.paidL')}</span>
            <span><i style={{ background: 'var(--card)', border: '2px solid var(--danger)' }} />{t('payments.unpaidL')}</span>
            <span><i style={{ background: 'var(--seg)' }} />{t('payments.upcomingL')}</span>
          </div>
        </div>
      ) : (
        <>
          {ui.charts.stats && (
            <div className="stats four">
              {tile(t('pay.stat.avg'), fmt(stats.average) + ' ' + cur)}
              {tile(t('pay.stat.highest'), stats.highest ? fmt(stats.highest.planned) : '—', stats.highest ? monthLabel(stats.highest.month) : '')}
              {tile(t('pay.stat.yearPlanned'), fmt(stats.planned))}
              {tile(t('pay.stat.yearPaid'), fmt(stats.paid), t('pay.stat.remaining') + ' ' + fmt(stats.remaining))}
              {tile(t('pay.stat.active'), stats.activeNow)}
              {tile(t('pay.stat.onTime'), stats.onTimeRate === null ? '—' : stats.onTimeRate + '%')}
            </div>
          )}
          {ui.charts.monthly && (
            <div className="card">
              <h3>{t('pay.ch.monthly')}</h3>
              <MonthsChart months={stats.months} focus={focus} onFocus={setFocus} />
              <div className="legend">
                <span><i style={{ background: 'var(--seg)', border: '1px solid var(--faint)' }} />{t('pay.legendPlanned')}</span>
                <span><i style={{ background: 'var(--accent)' }} />{t('pay.legendPaid')}</span>
              </div>
              <div className="muted small">{t('pay.tapMonth')}</div>
            </div>
          )}
          {ui.charts.account && byAccount.length > 0 && (
            <div className="card">
              <h3>{t('pay.accountChart', { month: monthLabel(focus) })}</h3>
              <ShareBars groups={byAccount} labelOf={accountLabel} colorOf={accColor} />
            </div>
          )}
          {ui.charts.category && byCategory.length > 0 && (
            <div className="card">
              <h3>{t('pay.categoryChart', { month: monthLabel(focus) })}</h3>
              <div className="row" style={{ gap: 14 }}>
                <ShareDonut groups={byCategory} colorOf={catColor} label={t('pay.ch.category')} />
                <div className="grow legend-list">
                  {byCategory.map((g) => (
                    <div key={g.key} className="row" style={{ gap: 8 }}>
                      <span className="dot" style={{ background: catColor(g.key), width: 10, height: 10 }} />
                      <span className="grow" dir="auto">{catName(g.key)}</span>
                      <b dir="ltr">{fmt(g.total)}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {ui.charts.top && top.length > 0 && (
            <div className="card">
              <h3>{t('pay.topChart', { month: monthLabel(focus) })}</h3>
              <ShareBars
                groups={top.map((r) => ({ key: r.id, total: r.amount, count: 1, share: fm.planned ? r.amount / fm.planned : 0 }))}
                labelOf={(id) => state.recurring.find((r) => r.id === id)?.name ?? ''}
                colorOf={(id) => catColor(state.recurring.find((r) => r.id === id)?.categoryId)}
              />
            </div>
          )}
          {ui.charts.table && (
            <div className="card">
              <h3>{t('pay.ch.table')}</h3>
              <div className="table-scroll">
                <table className="mini-table">
                  <thead><tr><th>{t('pay.colMonth')}</th><th>{t('pay.colPlanned')}</th><th>{t('pay.colPaid')}</th><th>{t('pay.colLeft')}</th></tr></thead>
                  <tbody>
                    {stats.months.map((m, i) => (
                      <tr key={m.month} className={m.month === focus ? 'on' : ''} onClick={() => setFocus(m.month)}>
                        <td>{monthShort(m.month)}</td>
                        <td dir="ltr">{fmt(m.planned)}</td>
                        <td dir="ltr">{fmt(m.paid)}</td>
                        <td dir="ltr" className={m.unpaid ? 'bad-text bold' : ''}>{m.unpaid ? fmt(m.unpaid) : '—'}</td>
                      </tr>
                    ))}
                    <tr className="total"><td>Σ</td><td dir="ltr">{fmt(stats.planned)}</td><td dir="ltr">{fmt(stats.paid)}</td><td dir="ltr">{fmt(stats.months.reduce((a, m) => a + m.unpaid, 0))}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <div className="pair" style={{ gap: 10 }}>
        <button className="btn" onClick={() => setEdit(null)}>{t('pay.addNew')}</button>
        {state.recurring.length > 0 && <button className="btn secondary" onClick={() => setManage(true)}>{t('payments.manage')}</button>}
      </div>
      {pay && <PaySheet rec={pay.rec} month={pay.month} onClose={() => setPay(null)} />}
      {edit !== undefined && <RecurringForm rec={edit} onClose={() => setEdit(undefined)} />}
      {manage && <RecurringList onClose={() => setManage(false)} />}
      {custom && <CustomizeSheet ui={ui} update={update} onClose={() => setCustom(false)} />}
    </div>
  );
}
