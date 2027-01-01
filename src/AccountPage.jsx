import { useMemo, useState } from 'react';
import { useApp } from './store.jsx';
import { accountLedger, addMonths, balanceSeries, certReconcile, certSummary, creditStatus, fmt, isoDate, monthOf, monthRange, monthlyFlow, pendingForAccount, periodRange, sortCertRows } from './logic.js';
import { BarChart, Field, Icon, TrendChart } from './ui.jsx';
import { AccountTile, BalanceText, CreditMeter, certRateLine } from './AccountBits.jsx';
import { CertInterest, CertLadder, CertTimeline, CertValues } from './CertCharts.jsx';
import { draftInfo } from './CertSheets.jsx';
import OverrideSheet from './Override.jsx';

const PRESETS = ['month', '3m', '6m', 'year', 'all', 'custom'];
const PAGE = 25;

// One account in full: balance, certificate / card details, a period selector with summary and charts,
// and the complete history (entries and transfers) with the balance after each, tap to edit.
export default function AccountPage({ acc, onBack, onEdit, onTransfer, onAdd, onEditTx, onEditTransfer, onAddCert, onAddMany, onEditTable, onOpenCert, onBulkEdit, onBulkDelete }) {
  const { state, dispatch, t, catName, catColor, accName, dayLabel } = useApp();
  const today = isoDate();
  const cur = state.settings.currency;
  const [preset, setPreset] = useState('3m');
  const [customFrom, setCustomFrom] = useState(`${addMonths(monthOf(today), -2)}-01`);
  const [customTo, setCustomTo] = useState(today);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [certFilter, setCertFilter] = useState('all');
  const [selecting, setSelecting] = useState(false);
  const [sortKey, setSortKey] = useState('maturity');
  const [sortDir, setSortDir] = useState('asc');
  const [view, setView] = useState('timeline');
  const [picked, setPicked] = useState([]);
  const [overriding, setOverriding] = useState(false);

  const range = preset === 'custom' ? { from: customFrom, to: customTo } : periodRange(preset, today);
  const validRange = !range.from || !range.to || range.from <= range.to;
  const full = useMemo(() => accountLedger(acc, state.transactions, state.transfers), [acc, state.transactions, state.transfers]);
  const ledger = useMemo(
    () => (validRange ? accountLedger(acc, state.transactions, state.transfers, range.from, range.to) : { rows: [], opening: 0, closing: 0, inTotal: 0, outTotal: 0 }),
    [acc, state.transactions, state.transfers, range.from, range.to, validRange]
  );
  const nowBalance = full.closing;

  const chartFrom = range.from || full.rows[0]?.date || today;
  const chartTo = range.to || today;
  const series = useMemo(() => (validRange ? balanceSeries(ledger, chartFrom, chartTo) : []), [ledger, chartFrom, chartTo, validRange]);
  const months = useMemo(() => {
    if (!validRange) return [];
    const all = monthRange(monthOf(chartFrom), monthOf(chartTo));
    return all.slice(-24);
  }, [chartFrom, chartTo, validRange]);
  const flow = monthlyFlow(ledger.rows, months);

  const q = query.trim().toLowerCase();
  const label = (r) => (r.kind === 'adjust' ? t('ov.row') : r.kind === 'tx' ? catName(r.tx.categoryId) : t(r.delta > 0 ? 'tr.in' : 'tr.out', { name: accName(r.otherId) }));
  const noteOf = (r) => (r.kind === 'adjust' ? r.adj.note : r.kind === 'tx' ? r.tx.note : r.transfer.note);
  const certIds = new Set((acc.certs || []).map((c) => c.id));
  const certOf = (r) => { const id = r.kind === 'adjust' ? undefined : r.kind === 'tx' ? r.tx.certId : r.transfer.certId; return certIds.has(id) ? id : 'none'; };
  const rows = [...ledger.rows]
    .reverse()
    .filter((r) => (certFilter === 'all' || certOf(r) === certFilter) && (filter === 'all' || (filter === 'in' && r.delta > 0) || (filter === 'out' && r.delta < 0) || (filter === 'transfer' && r.kind === 'transfer')) && (!q || label(r).toLowerCase().includes(q) || (noteOf(r) || '').toLowerCase().includes(q)));
  const groups = [];
  let shown = 0;
  for (const r of rows) {
    if (shown >= limit) break;
    const g = groups[groups.length - 1];
    if (g && g.date === r.date) g.items.push(r);
    else groups.push({ date: r.date, items: [r] });
    shown += 1;
  }

  const isCert = acc.type === 'certificate';
  const cc = creditStatus(acc, nowBalance);
  const pending = pendingForAccount(state.recurring, state.payments, state.transactions, acc.id, monthOf(today));
  const recon = isCert ? certReconcile(acc, state.transactions, state.transfers, today) : null;
  const draft = isCert ? draftInfo(acc.id) : null;
  const summary = isCert ? certSummary(acc, state.transactions, state.transfers, today) : null;
  // sorted list (redeemed ones last) and the active ones for the charts
  const sortedRows = isCert ? sortCertRows(summary.rows.filter((r) => !r.cert.closed), sortKey, sortDir).concat(summary.rows.filter((r) => r.cert.closed)) : [];
  const chartRows = sortedRows.filter((r) => !r.cert.closed);
  const pickSort = (k) => {
    if (k === sortKey) return;
    setSortKey(k);
    setSortDir(k === 'value' || k === 'interest' ? 'desc' : 'asc');
  };
  const stat = (key, value) => (
    <div className="stat"><div>{t(key)}</div><div dir="ltr">{value}</div></div>
  );

  return (
    <div className="screen">
      <div className="row between">
        <button className="iconbtn" aria-label={t('acc.back')} onClick={onBack}><Icon name="left" size={22} className="flip" /></button>
        <div className="h1 grow row" style={{ justifyContent: 'center' }}><AccountTile acc={acc} size={32} />{accName(acc.id)}</div>
        <span style={{ width: 44 }} />
      </div>

      <div className="card">
        <div className="muted small">{t('acc.balance')} · {t('acc.type.' + acc.type)}{acc.archived ? ' ' + t('acc.archivedTag') : ''}</div>
        <div className="big-num"><BalanceText acc={acc} balance={nowBalance} cur={cur} /></div>
        <CreditMeter acc={acc} balance={nowBalance} cur={cur} />
        {cc && (
          <div className="stats four" style={{ marginTop: 10 }}>
            <div className="stat"><div>{t('acc.owedAmt')}</div><div dir="ltr">{fmt(cc.owed)}</div></div>
            <div className="stat"><div>{t('acc.available')}</div><div dir="ltr">{fmt(cc.available)}</div></div>
            <div className="stat"><div>{t('acc.limitLabel')}</div><div dir="ltr">{fmt(cc.limit)}</div></div>
            <div className="stat"><div>{t('acc.pending')}</div><div dir="ltr">{fmt(pending)}</div></div>
          </div>
        )}
        {!cc && pending > 0 && <div className="small muted" style={{ marginTop: 8 }}>{t('acc.pending')}: <b dir="ltr">{fmt(pending)} {cur}</b></div>}
        {cc && pending > 0 && <div className="small muted" style={{ marginTop: 6 }}>{t('acc.availAfter')}: <b dir="ltr">{fmt(cc.available - pending)} {cur}</b></div>}
      </div>

      <div className="chips">
        <button className="btn small" onClick={onAdd}>{t('acc.addEntry')}</button>
        <button className="btn small secondary" onClick={onTransfer}>{t('acc.transfer')}</button>
        {isCert && <button className="btn small secondary" onClick={onAddCert}>{t('cert.add')}</button>}
        {isCert && <button className="btn small secondary" onClick={onAddMany}>{t('cert.addMany')}</button>}
        {!(isCert && acc.certs?.length) && <button className="btn small secondary" onClick={() => setOverriding(true)}>{t('ov.button')}</button>}
        <button className="btn small secondary" onClick={onEdit}>{t('common.edit')}</button>
      </div>
      {overriding && <OverrideSheet acc={acc} onClose={() => setOverriding(false)} />}

      {draft && (
        <div className="card notice">
          <div>{t('cert.draftNotice', { n: draft.n, total: fmt(draft.total) + ' ' + cur })}</div>
          <button className="btn small" onClick={onAddMany}>{t('cert.draftOpen')}</button>
        </div>
      )}
      {isCert && (
        <div className="card">
          <h3>{t('cert.title')} <span className="muted small">({summary.rows.length})</span></h3>
          {summary.rows.length === 0 ? (
            <div className="empty">{t('cert.noCerts')}</div>
          ) : (
            <>
              {recon && Math.abs(recon.diff) >= 0.5 && (
                <div className="card recon" role="status">
                  <div className="bold">{t('cert.recTitle')}</div>
                  <div className="small">{t('cert.recBody', { ledger: fmt(recon.ledger) + ' ' + cur, total: fmt(recon.certTotal) + ' ' + cur, diff: (recon.diff > 0 ? '+' : '−') + fmt(Math.abs(recon.diff)) + ' ' + cur })}</div>
                  {Math.abs(recon.openingGap) >= 0.5 && <div className="small">• {t('cert.recOpening', { amt: (recon.openingGap > 0 ? '+' : '−') + fmt(Math.abs(recon.openingGap)) })}</div>}
                  {Math.abs(recon.untiedEntries) >= 0.5 && <div className="small">• {t('cert.recEntries', { amt: (recon.untiedEntries > 0 ? '+' : '−') + fmt(Math.abs(recon.untiedEntries)) })}</div>}
                  {Math.abs(recon.untiedTransfers) >= 0.5 && <div className="small">• {t('cert.recTransfers', { amt: (recon.untiedTransfers > 0 ? '+' : '−') + fmt(Math.abs(recon.untiedTransfers)) })}</div>}
                  <div className="small muted">{t('cert.recFix')}</div>
                  {recon.untiedCount > 0 && <button className="btn small secondary" onClick={() => { setPreset('all'); setCertFilter('none'); }}>{t('cert.recShow')}</button>}
                </div>
              )}
              <div className="stats four">
                <div className="stat"><div>{t('cert.totalValue')}</div><div dir="ltr">{fmt(summary.value)}</div></div>
                <div className="stat"><div>{t('cert.yearlyInterest')}</div><div dir="ltr">{fmt(summary.yearly)}</div></div>
                <div className="stat"><div>{t('cert.next30')}</div><div dir="ltr">{fmt(summary.next30)}</div></div>
                <div className="stat"><div>{t('cert.earned')}</div><div dir="ltr">{fmt(summary.earned)}</div></div>
              </div>
              <div className="muted small bold">{t('cert.sortBy')}</div>
              <div className="chips" role="group" aria-label={t('cert.sortBy')}>
                {['maturity', 'opening', 'value', 'interest'].map((k) => (
                  <button key={k} className={'chip dark' + (sortKey === k ? ' on' : '')} onClick={() => pickSort(k)}>{t('cert.sort.' + k)}</button>
                ))}
                <button className="chip" onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}>{t(sortDir === 'asc' ? 'cert.dirAsc' : 'cert.dirDesc')}</button>
              </div>
              <div className="seg" role="group">
                {['timeline', 'values', 'ladder', 'interest', 'none'].map((k) => (
                  <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{t('cert.view.' + k)}</button>
                ))}
              </div>
              {view !== 'none' && (
                chartRows.length === 0 ? <div className="empty">{t('cert.chartEmpty')}</div> : (
                  <>
                    {view !== 'interest' && <div className="muted small">{t('cert.' + (view === 'timeline' ? 'timelineHint' : view === 'values' ? 'valuesHint' : 'ladderHint'))}</div>}
                    {view === 'timeline' && <CertTimeline rows={chartRows} today={today} onOpen={onOpenCert} />}
                    {view === 'values' && <CertValues rows={chartRows} onOpen={onOpenCert} />}
                    {view === 'ladder' && <CertLadder rows={chartRows} today={today} />}
                    {view === 'interest' && <CertInterest rows={chartRows} today={today} accId={acc.id} onOpen={onOpenCert} />}
                  </>
                )
              )}
              <div className="row between">
                <span className="muted small">{selecting ? t('cert.selected', { n: picked.length }) : ''}</span>
                <span className="row" style={{ gap: 6 }}>
                  {selecting && <button className="btn small secondary" onClick={() => setPicked(picked.length === sortedRows.length ? [] : sortedRows.map((r) => r.cert.id))}>{t('cert.selectAll')}</button>}
                  {!selecting && chartRows.length > 0 && <button className="btn small secondary" onClick={() => onEditTable(chartRows)}>{t('cert.editTable')}</button>}
                  <button className="btn small secondary" onClick={() => { setSelecting(!selecting); setPicked([]); }}>{selecting ? t('cert.selectDone') : t('cert.select')}</button>
                </span>
              </div>
              <div className="list">
                {sortedRows.map((r) => {
                  const on = picked.includes(r.cert.id);
                  return (
                    <button key={r.cert.id} className="item" style={{ opacity: r.cert.closed ? 0.55 : 1 }} onClick={() => (selecting ? setPicked(on ? picked.filter((x) => x !== r.cert.id) : [...picked, r.cert.id]) : onOpenCert(r.cert))}>
                      {selecting && <input type="checkbox" checked={on} readOnly tabIndex={-1} aria-label={r.cert.name} style={{ width: 22, height: 22, flex: 'none' }} />}
                      <span className="grow">
                        <div className="bold">{r.cert.name} {r.cert.closed && <span className="tag plain">{t('cert.closed')}</span>}</div>
                        <div className="muted small">{certRateLine(t, r.cert)}</div>
                        {r.next && <div className="small">{t('cert.next', { date: dayLabel(r.next.date) + (r.next.date.slice(0, 4) !== today.slice(0, 4) ? ' ' + r.next.date.slice(0, 4) : ''), amt: fmt(r.next.amount) + ' ' + cur })}</div>}
                      </span>
                      <b dir="ltr">{fmt(r.balance)}</b>
                    </button>
                  );
                })}
              </div>
              {selecting && picked.length > 0 && (
                <div className="pair" style={{ gap: 10 }}>
                  <button className="btn" onClick={() => onBulkEdit(picked, () => { setSelecting(false); setPicked([]); })}>{t('cert.editSelected', { n: picked.length })}</button>
                  <button className="btn danger" onClick={() => onBulkDelete(picked, () => { setSelecting(false); setPicked([]); })}>{t('cert.deleteSelected')}</button>
                </div>
              )}
            </>
          )}
          <div className="pair" style={{ gap: 10 }}>
            <button className="btn secondary" onClick={onAddCert}>{t('cert.add')}</button>
            <button className="btn secondary" onClick={onAddMany}>{t('cert.addMany')}</button>
          </div>
        </div>
      )}

      <div className="chips" role="group" aria-label={t('acc.period')}>
        {PRESETS.map((p) => (
          <button key={p} className={'chip dark' + (preset === p ? ' on' : '')} onClick={() => { setPreset(p); setLimit(PAGE); }}>{t('acc.p.' + p)}</button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="pair" style={{ gap: 8 }}>
          <Field label={t('acc.from')}><input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} /></Field>
          <Field label={t('acc.to')}><input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} /></Field>
        </div>
      )}
      {!validRange && <div className="small bad-text">{t('stats.invalid')}</div>}

      <div className="stats four">
        {stat('acc.openBal', fmt(ledger.opening))}
        {stat('acc.moneyIn', '+' + fmt(ledger.inTotal))}
        {stat('acc.moneyOut', '−' + fmt(ledger.outTotal))}
        {stat('acc.closeBal', fmt(ledger.closing))}
      </div>

      {series.length > 1 && (
        <div className="card">
          <h3>{t('acc.balanceChart')}</h3>
          <TrendChart points={series} color={acc.color} label={t('acc.balanceChart')} />
        </div>
      )}
      {months.length > 0 && ledger.rows.length > 0 && (
        <div className="card">
          <h3>{t('acc.flowChart')} ({cur})</h3>
          <BarChart months={months} income={flow.income} expense={flow.expense} />
          <div className="legend">
            <span><i style={{ background: 'var(--chart-income)' }} />{t('acc.in')}</span>
            <span><i style={{ background: 'var(--chart-expense)' }} />{t('acc.out')}</span>
          </div>
        </div>
      )}

      <div className="card">
        <h3>{t('acc.history')} <span className="muted small">({rows.length})</span></h3>
        <div className="seg" role="group">
          {[['all', 'acc.filterAll'], ['in', 'acc.filterIn'], ['out', 'acc.filterOut'], ['transfer', 'acc.filterTransfers']].map(([k, key]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setLimit(PAGE); }}>{t(key)}</button>
          ))}
        </div>
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder={t('acc.search')} aria-label={t('acc.search')} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        </label>
        {isCert && summary.rows.length > 0 && (
          <Field label="">
            <select aria-label={t('cert.title')} value={certFilter} onChange={(e) => { setCertFilter(e.target.value); setLimit(PAGE); }}>
              <option value="all">{t('cert.allCerts')}</option>
              <option value="none">{t('cert.filterNone')}</option>
              {summary.rows.map((r) => <option key={r.cert.id} value={r.cert.id}>{r.cert.name}</option>)}
            </select>
          </Field>
        )}
        {rows.length === 0 ? (
          <div className="empty">{t('acc.noRows')}</div>
        ) : (
          <div className="list">
            {groups.map((g) => (
              <div key={g.date} className="day">
                <div className="day-head">{g.date === today ? t('home.today') : `${dayLabel(g.date)} ${g.date.slice(0, 4)}`}</div>
                {g.items.map((r) => (
                  <button key={r.kind + r.id + r.delta} className="item" onClick={() => (r.kind === 'adjust' ? (window.confirm(t('ov.remove')) && dispatch({ type: 'acc/adjDelete', id: acc.id, adjId: r.id })) : r.kind === 'tx' ? onEditTx(r.tx) : onEditTransfer(r.transfer))}>
                    <span className="dot" style={{ background: r.kind === 'tx' ? catColor(r.tx.categoryId) : 'var(--muted)' }} />
                    <span className="grow">
                      <div>{label(r)}</div>
                      <div className="muted small">
                        {r.kind === 'adjust' && <span className="tag" style={{ marginInlineEnd: 6 }}>{t('ov.rowDetail', { from: fmt(r.adj.from), to: fmt(r.adj.to) })}</span>}
                        {r.kind === 'tx' && r.tx.autoInterest && <span className="tag ok" style={{ marginInlineEnd: 6 }}>{t('acc.auto')}</span>}
                        {noteOf(r)}
                      </div>
                    </span>
                    <span style={{ textAlign: 'end' }}>
                      <div className={r.delta > 0 ? 'amount-in' : 'amount-out'} dir="ltr">{r.delta > 0 ? '+' : '−'}{fmt(Math.abs(r.delta))}</div>
                      <div className="muted small" dir="ltr">{fmt(r.balanceAfter)}</div>
                    </span>
                  </button>
                ))}
              </div>
            ))}
            {shown < rows.length && <button className="btn secondary" style={{ marginTop: 10 }} onClick={() => setLimit(limit + PAGE)}>{t('acc.more')}</button>}
          </div>
        )}
        {rows.length > 0 && <div className="muted small">{t('acc.tapToEdit')}</div>}
      </div>
    </div>
  );
}
