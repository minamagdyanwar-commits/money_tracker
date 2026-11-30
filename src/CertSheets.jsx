import { useEffect, useRef, useState } from 'react';
import { useApp } from './store.jsx';
import { RATE_BASES, addDays, addMonthsToDate, annualRate, bulkEditCerts, buildCert, certBalance, certSummary, dueInterestDates, fmt, interestFor, isoDate, newId, parseCertCell, parseCertLines, parseNumberText, parseRateText } from './logic.js';
import { Field, Sheet, numericOnly, parseAmount } from './ui.jsx';
import { certRateLine } from './AccountBits.jsx';

const EVERY = ['monthly', 'quarterly', 'semiannual', 'yearly', 'maturity'];

// Add or edit one certificate inside a certificates account.
export function CertForm({ accId, cert, onClose }) {
  const { state, dispatch, t, toast, accName } = useApp();
  const editing = !!cert;
  const today = isoDate();
  const acc = state.accounts.find((a) => a.id === accId);
  const cur = state.settings.currency;
  const others = state.accounts.filter((a) => !a.archived && a.id !== accId && a.type !== 'certificate');
  const [name, setName] = useState(cert?.name ?? '');
  const [amount, setAmount] = useState(cert?.openingAmount ? String(cert.openingAmount) : '');
  const [rate, setRate] = useState(cert?.rate ? String(cert.rate) : '');
  const [every, setEvery] = useState(cert?.every ?? 'monthly');
  const [basis, setBasis] = useState(cert?.rateBasis ?? 'year');
  const [firstDate, setFirstDate] = useState(cert?.firstDate ?? addMonthsToDate(today, 1));
  const [startDate, setStartDate] = useState(cert?.startDate ?? today);
  const [maturityDate, setMaturityDate] = useState(cert?.maturityDate ?? '');
  const [payTo, setPayTo] = useState(editing ? cert.payoutAccountId || 'self' : others[0]?.id ?? 'self');
  const [fundFrom, setFundFrom] = useState('');
  const [includePast, setIncludePast] = useState(false);
  const value = parseAmount(amount) || 0;
  const rateValue = parseAmount(rate);
  const needsTerm = every === 'maturity' || basis === 'term';
  const datesOk = (needsTerm ? startDate && maturityDate && maturityDate > startDate : firstDate) && (!maturityDate || !startDate || maturityDate > startDate);
  const valid = name.trim() && rateValue > 0 && datesOk && (editing || value > 0);

  const save = () => {
    const id = cert?.id ?? newId();
    const funded = !editing && fundFrom && value > 0;
    const next = {
      ...(cert || {}),
      id,
      name: name.trim(),
      openingAmount: funded ? 0 : value,
      rate: rateValue,
      rateBasis: basis,
      every,
      firstDate: every === 'maturity' ? undefined : firstDate,
      startDate: needsTerm ? startDate : cert?.startDate,
      maturityDate: maturityDate || undefined,
      payoutAccountId: payTo === 'self' ? '' : payTo,
      paid: cert?.paid ?? [],
    };
    // A new certificate does not backfill interest that came due before today unless asked to.
    if (!editing && !includePast) next.paid = dueInterestDates(next, today);
    dispatch({ type: 'cert/save', accountId: accId, cert: next });
    if (funded) dispatch({ type: 'transfer/save', transfer: { fromId: fundFrom, toId: accId, amount: value, date: today, note: name.trim(), certId: id } });
    toast(t('acc.saved'));
    onClose();
  };
  const used = editing && (state.transactions.some((x) => x.certId === cert.id) || state.transfers.some((x) => x.certId === cert.id));
  const remove = () => {
    if (!window.confirm(t('cert.confirmDelete'))) return;
    dispatch({ type: 'cert/delete', accountId: accId, certId: cert.id });
    onClose();
  };

  return (
    <Sheet title={editing ? t('cert.editTitle') : t('cert.newTitle')} onClose={onClose}>
      <div className="muted small">{accName(acc.id)}</div>
      <Field label={t('cert.name')}><input type="text" placeholder={t('cert.namePh')} value={name} autoFocus={!editing} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t(editing ? 'cert.openingValue' : 'cert.amount', { cur })}>
        <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(numericOnly(e.target.value))} />
      </Field>
      <div className="muted small">{t('cert.valueHint')}</div>
      {!editing && others.length > 0 && (
        <>
          <Field label={t('cert.fundFrom')}>
            <select value={fundFrom} onChange={(e) => setFundFrom(e.target.value)}>
              <option value="">{t('cert.fundNone')}</option>
              {others.map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
            </select>
          </Field>
          <div className="muted small">{t('cert.fundHint')}</div>
        </>
      )}
      <div className="muted small bold">{t('cert.section')}</div>
      <Field label={t('cert.rate')}>
        <input inputMode="decimal" placeholder="0" value={rate} onChange={(e) => setRate(numericOnly(e.target.value))} />
      </Field>
      <div className="muted small">{t('cert.basis')}</div>
      <div className="chips">
        {RATE_BASES.map((k) => <button key={k} className={'chip' + (basis === k ? ' on' : '')} onClick={() => setBasis(k)}>{t('cert.basis.' + k)}</button>)}
      </div>
      <div className="muted small">{t('cert.every')}</div>
      <div className="chips">
        {EVERY.map((k) => <button key={k} className={'chip' + (every === k ? ' on' : '')} onClick={() => setEvery(k)}>{t('cert.' + k)}</button>)}
      </div>
      <div className="muted small">{t('cert.basisHelp')}</div>
      {needsTerm && <Field label={t('cert.startDate')}><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>}
      {every !== 'maturity' && <Field label={t('cert.first')}><input type="date" value={firstDate} onChange={(e) => setFirstDate(e.target.value)} /></Field>}
      <Field label={t(needsTerm ? 'cert.maturityDate' : 'cert.maturityOpt')}><input type="date" value={maturityDate} onChange={(e) => setMaturityDate(e.target.value)} /></Field>
      {valid && <div className="small bold">{t('cert.colPayout')} {fmt(interestFor({ rate: rateValue, rateBasis: basis, every, startDate, maturityDate }, value || cert?.openingAmount || 0, every === 'maturity' ? maturityDate : today))} {cur}</div>}
      <Field label={t('cert.payTo')}>
        <select value={payTo} onChange={(e) => setPayTo(e.target.value)}>
          <option value="self">{t('cert.reinvest')}</option>
          {others.map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
        </select>
      </Field>
      {!editing && (
        <>
          <Field label={t('cert.includePast')}><input type="checkbox" checked={includePast} onChange={(e) => setIncludePast(e.target.checked)} /></Field>
          <div className="muted small">{t('cert.includePastHint')}</div>
        </>
      )}
      <div className="muted small">{t('cert.autoHint')}</div>
      <button className="btn block" disabled={!valid} onClick={save}>{t('common.save')}</button>
      {editing && !used && <button className="btn danger" onClick={remove}>{t('cert.deleteBtn')}</button>}
      {used && <div className="muted small">{t('cert.hasEntries')}</div>}
    </Sheet>
  );
}

// Breaking one certificate: how much leaves it, how much actually arrived and where.
export function RedeemSheet({ accId, cert, onClose }) {
  const { state, dispatch, t, toast, accName } = useApp();
  const cur = state.settings.currency;
  const today = isoDate();
  const acc = state.accounts.find((a) => a.id === accId);
  const balance = Math.max(Math.round(certBalance(acc, cert, state.transactions, state.transfers, today) * 100) / 100, 0);
  const targets = state.accounts.filter((a) => !a.archived && a.id !== accId && a.type !== 'certificate');
  const preferred = targets.find((a) => a.id === cert.payoutAccountId) || targets[0];
  const [principal, setPrincipal] = useState(String(balance));
  const [received, setReceived] = useState(String(balance));
  const [touched, setTouched] = useState(false);
  const [toId, setToId] = useState(preferred?.id ?? '');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const p = parseAmount(principal);
  const r = parseAmount(received);
  const valid = p > 0 && r >= 0 && toId && date;

  const save = () => {
    dispatch({ type: 'cert/redeem', redeem: { accountId: accId, certId: cert.id, principal: p, received: r, toId, date, note: note.trim() } });
    toast(t('cert.redeemDone', { amt: fmt(r), cur }));
    onClose();
  };

  return (
    <Sheet title={t('cert.redeemTitle', { name: cert.name })} onClose={onClose}>
      <div className="muted">{t('cert.balanceNow', { amt: fmt(balance), cur })}</div>
      <Field label={t('cert.principalOut', { cur })}>
        <input inputMode="decimal" value={principal} onChange={(e) => { setPrincipal(numericOnly(e.target.value)); if (!touched) setReceived(numericOnly(e.target.value)); }} />
      </Field>
      <Field label={t('cert.received', { cur })}>
        <input inputMode="decimal" value={received} onChange={(e) => { setReceived(numericOnly(e.target.value)); setTouched(true); }} />
      </Field>
      <Field label={t('cert.receiveIn')}>
        <select value={toId} onChange={(e) => setToId(e.target.value)}>{targets.map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}</select>
      </Field>
      <Field label={t('add.date')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label={t('add.note')}><input type="text" placeholder={t('add.optional')} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="muted small">{t('cert.redeemHint')}</div>
      <button className="btn block" disabled={!valid} onClick={save}>{t('cert.redeem')}</button>
    </Sheet>
  );
}

// One certificate on its own: value, rate, what it has paid, what it will pay next.
export function CertDetail({ accId, certId, onClose, onEdit, onRedeem, onEditTx }) {
  const { state, t, accName, dayLabel } = useApp();
  const acc = state.accounts.find((a) => a.id === accId);
  const cert = acc?.certs?.find((c) => c.id === certId);
  if (!cert) return null;
  const cur = state.settings.currency;
  const today = isoDate();
  const row = certSummary({ ...acc, certs: [cert] }, state.transactions, state.transfers, today).rows[0];
  const payouts = state.transactions.filter((x) => x.certId === cert.id && x.autoInterest).sort((a, b) => b.date.localeCompare(a.date));
  const matured = !cert.closed && cert.maturityDate && cert.maturityDate <= today;

  return (
    <Sheet title={cert.name} onClose={onClose}>
      <div className="card">
        <div className="muted small">{t('cert.value')}{cert.closed ? ` · ${t('cert.closed')}` : ''}</div>
        <div className="big-num" dir="ltr">{fmt(row.balance)} {cur}</div>
        <div className="small muted">{certRateLine(t, cert)}</div>
        {matured && <span className="tag mid" style={{ alignSelf: 'flex-start' }}>{t('cert.matured')}</span>}
        {cert.maturityDate && <div className="small muted">{t('cert.maturityDate')}: {cert.maturityDate}</div>}
        <div className="small muted">{t('cert.paidInto', { name: cert.payoutAccountId ? accName(cert.payoutAccountId) : t('cert.reinvest') })}</div>
      </div>
      <div className="stats">
        <div className="stat"><div>{t('cert.earned')}</div><div dir="ltr">{fmt(row.earned)}</div></div>
        <div className="stat"><div>{t('cert.yearlyInterest')}</div><div dir="ltr">{fmt(row.yearly)}</div></div>
        <div className="stat"><div>{t('cert.next30')}</div><div dir="ltr">{fmt(row.upcoming.filter((u) => u.date <= addDays(today, 30)).reduce((a, u) => a + u.amount, 0))}</div></div>
      </div>
      <div className="pair" style={{ gap: 10 }}>
        <button className="btn secondary" onClick={onEdit}>{t('common.edit')}</button>
        {!cert.closed && <button className="btn" onClick={onRedeem}>{t('cert.redeem')}</button>}
      </div>
      {row.upcoming.length > 0 && (
        <div className="card">
          <h3>{t('cert.upcoming')}</h3>
          <div className="list">
            {row.upcoming.map((u) => (
              <div key={u.date} className="item" style={{ cursor: 'default' }}>
                <span className="grow">{dayLabel(u.date)} {u.date.slice(0, 4)}</span>
                <b dir="ltr">≈ {fmt(u.amount)} {cur}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="card">
        <h3>{t('cert.payouts')} <span className="muted small">({payouts.length})</span></h3>
        {payouts.length === 0 ? <div className="empty">{t('cert.noPayouts')}</div> : (
          <div className="list">
            {payouts.map((p) => (
              <button key={p.id} className="item" onClick={() => onEditTx(p)}>
                <span className="grow">
                  <div>{dayLabel(p.date)} {p.date.slice(0, 4)}</div>
                  <div className="muted small">{t('cert.paidInto', { name: accName(p.accountId) })}</div>
                </span>
                <span className="amount-in" dir="ltr">+{fmt(p.amount)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

// The unsaved table is kept in this browser (per certificates account) until it is added or cleared.
export function readDraft(key) {
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    return d && Array.isArray(d.rows) && d.rows.length ? d : null;
  } catch {
    return null;
  }
}
function writeDraft(key, value) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable: the table just is not kept */
  }
}

const COLS = ['value', 'rate', 'basis', 'startDate', 'maturityDate', 'every', 'payTo'];
const COL_LABEL = { name: 'cert.nameShort', value: 'cert.value', rate: 'cert.rateShort', basis: 'cert.basisShort', startDate: 'cert.startDate', maturityDate: 'cert.maturityDate', every: 'cert.everyShort', payTo: 'cert.payToShort' };
const blankRow = (patch = {}) => ({ key: newId(), value: '', rate: '', basis: '', startDate: '', maturityDate: '', every: '', payTo: '', ...patch });
const rowBlank = (r) => !r.value && !r.rate;
const needsTerm = (r) => r.basis === 'term' || r.every === 'maturity';
// What is wrong with a filled row, by column (an empty object means it is ready).
const rowProblems = (r) => {
  const p = {};
  if (!(parseNumberText(r.value) > 0)) p.value = true;
  if (!(parseRateText(r.rate) > 0)) p.rate = true;
  if (!r.basis) p.basis = true;
  if (!r.every) p.every = true;
  if (!r.payTo) p.payTo = true;
  // an existing certificate may have no opening date unless its schedule needs one
  if (!r.startDate && (!r.certId || needsTerm(r))) p.startDate = true;
  if (needsTerm(r) && !r.maturityDate) p.maturityDate = true;
  if (r.startDate && r.maturityDate && r.maturityDate <= r.startDate) p.maturityDate = true;
  return p;
};
const rowTerms = (r) => ({ rate: parseRateText(r.rate), rateBasis: r.basis || 'year', every: r.every, startDate: r.startDate, maturityDate: r.maturityDate });

// Add many certificates at once as a table: one row per certificate. Type down a column (Enter goes to the
// next row), paste a whole column or a block from Excel, or type a list for one column in the box above the table.
// The rate basis (per year / for the whole term) and the payout frequency are chosen per row, never assumed.
export function BulkCertSheet({ accId, onClose, mode = 'add', certRows = [] }) {
  const { state, dispatch, t, toast, accName } = useApp();
  const edit = mode === 'edit';
  const today = isoDate();
  const cur = state.settings.currency;
  const others = state.accounts.filter((a) => !a.archived && a.id !== accId && a.type !== 'certificate');
  const defaultPay = others[0]?.id ?? 'self';
  const newRow = (patch = {}) => blankRow({ payTo: defaultPay, ...patch });
  const draftKey = `expense-tracker:cert-draft:${accId}`;
  const draft = useRef(undefined);
  if (draft.current === undefined) draft.current = edit ? null : readDraft(draftKey);
  // Edit mode: one row per active certificate with its current value; `orig` remembers it to show what changed.
  const orig = useRef(undefined);
  if (orig.current === undefined) {
    orig.current = {};
    if (edit) {
      for (const r of certRows) {
        orig.current[r.cert.id] = {
          key: r.cert.id,
          certId: r.cert.id,
          name: r.cert.name,
          value: String(Math.round(r.balance * 100) / 100),
          rate: String(r.cert.rate),
          basis: r.cert.rateBasis || 'year',
          startDate: r.cert.startDate || '',
          maturityDate: r.cert.maturityDate || '',
          every: r.cert.every,
          payTo: r.cert.payoutAccountId || 'self',
        };
      }
    }
  }
  // drafts saved before each row had its own payout account used one account for all rows
  const draftRows = draft.current?.rows?.map((r) => ({ ...r, payTo: r.payTo ?? draft.current.payTo ?? defaultPay }));
  const [rows, setRows] = useState(edit ? certRows.map((r) => ({ ...orig.current[r.cert.id] })) : draftRows ?? [newRow(), newRow(), newRow()]);
  const [includePast, setIncludePast] = useState(draft.current?.includePast ?? false);
  const [restored, setRestored] = useState(!!draft.current);
  const [showErrors, setShowErrors] = useState(false);
  const cols = edit ? ['name', ...COLS] : COLS;
  const isBlank = (r) => !r.certId && rowBlank(r);
  const [fillCol, setFillCol] = useState('value');
  const [fillText, setFillText] = useState('');
  const [fillMsg, setFillMsg] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteMsg, setPasteMsg] = useState('');
  const tableRef = useRef(null);
  const pending = useRef(null);

  useEffect(() => {
    if (!pending.current) return;
    const { r, c } = pending.current;
    pending.current = null;
    tableRef.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`)?.focus();
  }, [rows]);

  // Keep what has been typed, so closing the sheet, Back or a restart does not lose the table.
  useEffect(() => {
    if (!edit) writeDraft(draftKey, rows.some((r) => !rowBlank(r)) ? { rows, includePast } : null);
  }, [rows, includePast, draftKey, edit]);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const last = rows[rows.length - 1];
    setRows([...rows, newRow(last && !isBlank(last) ? { rate: last.rate, basis: last.basis, startDate: last.startDate, every: last.every, maturityDate: last.maturityDate, payTo: last.payTo } : {})]);
  };
  const dupRow = (r) => setRows(rows.flatMap((x) => (x.key === r.key ? [x, { ...r, key: newId() }] : [x])));
  const removeRow = (key) => setRows(rows.length > 1 || edit ? rows.filter((r) => r.key !== key) : [newRow()]);
  const setAll = (col, value) => value && setRows(rows.map((r) => ({ ...r, [col]: value })));

  // Which account a typed or pasted name means ('self' = the certificate itself, '' = empty, null = unknown).
  const parsePayTo = (text) => {
    const w = String(text ?? '').trim().toLowerCase();
    if (!w) return '';
    if (['self', 'same', 'compound', 'reinvest', 'نفس الشهادة', 'الشهادة نفسها', 'تراكم', 'تتراكم'].includes(w)) return 'self';
    const acc = others.find((a) => a.name.toLowerCase() === w || accName(a.id).toLowerCase() === w);
    return acc ? acc.id : null;
  };
  const parseAny = (col, text) => (col === 'payTo' ? parsePayTo(text) : parseCertCell(col, text));

  // Write `lines` (one text per row) into column `col` from row `from`, adding rows when needed.
  const fillColumn = (col, from, lines) => {
    let filled = 0;
    let bad = 0;
    const next = [...rows];
    lines.forEach((line, i) => {
      const parsed = parseAny(col, line);
      if (parsed === null) {
        bad += 1;
        return;
      }
      if (edit && from + i >= next.length) {
        bad += 1; // in edit mode a column only fills the certificates already in the table
        return;
      }
      while (next.length <= from + i) next.push(newRow());
      next[from + i] = { ...next[from + i], [col]: parsed };
      filled += 1;
    });
    setRows(next);
    return { filled, bad };
  };
  const applyFill = () => {
    const lines = fillText.split(/\r?\n/).map((l) => l.trim());
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    const { filled, bad } = fillColumn(fillCol, 0, lines);
    setFillMsg([t('cert.filled', { n: filled }), bad ? t('cert.unreadable', { n: bad }) : ''].filter(Boolean).join(' · '));
    if (filled) setFillText('');
  };
  // Pasting several lines / tab separated cells into a cell fills down (and across) from that cell like a spreadsheet.
  const onCellPaste = (e, r, c) => {
    const text = e.clipboardData.getData('text');
    if (!/[\n\t]/.test(text.trim())) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, '').split('\n').filter((l, i, a) => l.trim() || i < a.length - 1);
    const next = [...rows];
    lines.forEach((line, i) => {
      line.split('\t').forEach((cell, j) => {
        const col = cols[c + j];
        if (!col) return;
        const parsed = parseAny(col, cell);
        if (parsed === null) return;
        if (edit && r + i >= next.length) return;
        while (next.length <= r + i) next.push(newRow());
        next[r + i] = { ...next[r + i], [col]: parsed };
      });
    });
    setRows(next);
  };
  const onCellKey = (e, r, c) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    pending.current = { r: r + 1, c };
    if (r + 1 >= rows.length) addRow();
    else tableRef.current?.querySelector(`[data-r="${r + 1}"][data-c="${c}"]`)?.focus();
  };
  const importLines = () => {
    const { rows: parsed, skipped } = parseCertLines(pasteText, today);
    if (parsed.length) {
      const fresh = parsed.map((p) => newRow({ value: String(p.value), rate: String(p.rate), basis: 'year', startDate: p.startDate, every: p.every, maturityDate: p.maturityDate }));
      setRows([...rows.filter((r) => !isBlank(r)), ...fresh]);
      setPasteText('');
    }
    setPasteMsg([parsed.length ? t('cert.pasted', { n: parsed.length }) : '', skipped ? t('cert.pasteSkipped', { n: skipped }) : ''].filter(Boolean).join(' · '));
  };

  const filled = rows.filter((r) => !isBlank(r));
  const sameNum = (x, y) => Math.abs((parseNumberText(x) || 0) - (parseNumberText(y) || 0)) < 0.005;
  // a cell differs from what the certificate has now (edit mode); new rows are all "changed"
  const cellChanged = (r, col) => {
    const o = orig.current[r.certId];
    if (!edit || !o) return false;
    if (col === 'value') return !sameNum(r.value, o.value);
    if (col === 'rate') return Math.abs((parseRateText(r.rate) || 0) - (parseRateText(o.rate) || 0)) > 0.00001;
    return (r[col] || '') !== (o[col] || '');
  };
  const rowChanged = (r) => !r.certId || cols.some((c) => cellChanged(r, c));
  // the rows that will be saved: everything typed when adding, only changed / new rows when editing
  const target = edit ? filled.filter(rowChanged) : filled;
  const problems = rows.map((r) => (target.includes(r) ? rowProblems(r) : {}));
  const valid = target.length > 0 && problems.every((p) => Object.keys(p).length === 0);
  const total = filled.reduce((a, r) => a + (parseNumberText(r.value) || 0), 0);
  const before = Object.values(orig.current).reduce((a, o) => a + (parseNumberText(o.value) || 0), 0);
  const yearly = filled.reduce((a, r) => a + ((parseNumberText(r.value) || 0) * (rowProblems(r).rate || rowProblems(r).basis ? 0 : annualRate(rowTerms(r)))) / 100, 0);

  const readyRows = target.filter((r) => Object.keys(rowProblems(r)).length === 0);
  const issues = rows.flatMap((r, i) => (target.includes(r) ? [{ n: i + 1, cols: cols.filter((c) => problems[i][c]) }] : [])).filter((x) => x.cols.length);
  const termsOf = (r) => ({ value: parseNumberText(r.value), rate: parseRateText(r.rate), rateBasis: r.basis, every: r.every, startDate: r.startDate, maturityDate: r.maturityDate, payoutAccountId: r.payTo === 'self' ? '' : r.payTo });

  const saveRows = (list) => {
    if (edit) {
      const edits = list.filter((r) => r.certId).map((r) => ({ certId: r.certId, name: r.name, ...termsOf(r) }));
      const creates = list.filter((r) => !r.certId).map((r) => ({ ...termsOf(r), name: (r.name || '').trim() || `${fmt(parseNumberText(r.value))} · ${r.startDate}` }));
      dispatch({ type: 'cert/tableEdit', accountId: accId, edits, creates, includePast });
      toast(t('cert.tableUpdated', { u: edits.length, a: creates.length }));
      onClose();
      return;
    }
    const certs = list.map((r) => {
      const value = parseNumberText(r.value);
      const rate = parseRateText(r.rate);
      return buildCert(
        { name: `${fmt(value)} · ${r.startDate}`, value, rate, rateBasis: r.basis, every: r.every, startDate: r.startDate, maturityDate: r.maturityDate, payoutAccountId: r.payTo === 'self' ? '' : r.payTo },
        today,
        includePast
      );
    });
    dispatch({ type: 'cert/saveMany', accountId: accId, certs });
    // rows that were not added (incomplete ones) stay in the draft for next time
    const rest = filled.filter((r) => !list.includes(r));
    writeDraft(draftKey, rest.length ? { rows: rest, includePast } : null);
    const restTotal = rest.reduce((a, r) => a + (parseNumberText(r.value) || 0), 0);
    toast(rest.length ? t('cert.partialDone', { k: certs.length, m: rest.length, total: fmt(restTotal) + ' ' + cur }) : t('cert.bulkDone', { n: certs.length }));
    onClose();
  };
  // The button always responds: it saves when everything is complete, otherwise it points at what is missing.
  const save = () => {
    if (valid) return saveRows(target);
    setShowErrors(true);
    const first = issues[0];
    if (first) tableRef.current?.querySelector(`[data-r="${first.n - 1}"][data-c="${cols.indexOf(first.cols[0])}"]`)?.focus();
    return undefined;
  };
  const startOver = () => {
    setRows([newRow(), newRow(), newRow()]);
    setRestored(false);
    setShowErrors(false);
  };

  const cell = (r, i, col, c) => {
    const bad = showErrors && problems[i][col];
    const common = { 'data-r': i, 'data-c': c, className: (bad ? 'bad ' : '') + (cellChanged(r, col) ? 'chg' : ''), onKeyDown: (e) => onCellKey(e, i, c), onPaste: (e) => onCellPaste(e, i, c), 'aria-label': `${t(COL_LABEL[col])} ${i + 1}` };
    if (col === 'name') return <input {...common} type="text" value={r.name || ''} placeholder={t('cert.nameOpt')} onChange={(e) => update(r.key, { name: e.target.value })} />;
    if (col === 'value' || col === 'rate') return <input {...common} inputMode="decimal" placeholder="0" value={r[col]} onChange={(e) => update(r.key, { [col]: numericOnly(e.target.value) })} />;
    if (col === 'startDate' || col === 'maturityDate') return <input {...common} type="date" value={r[col]} onChange={(e) => update(r.key, { [col]: e.target.value })} />;
    let options;
    if (col === 'basis') options = RATE_BASES.map((k) => [k, t('cert.basis.' + k)]);
    else if (col === 'payTo') {
      options = [['self', t('cert.reinvest')], ...others.map((a) => [a.id, accName(a.id)])];
      if (r.payTo && !options.some(([k]) => k === r.payTo)) options.push([r.payTo, accName(r.payTo)]); // e.g. an archived account it already pays into
    } else options = EVERY.map((k) => [k, t('cert.' + k)]);
    return (
      <select {...common} value={r[col]} onChange={(e) => update(r.key, { [col]: e.target.value })}>
        <option value="">{t('cert.choose')}</option>
        {options.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    );
  };

  return (
    <Sheet title={t(edit ? 'cert.editTableTitle' : 'cert.bulkTitle')} onClose={onClose}>
      {edit && <div className="muted small">{t('cert.editTableHint')}</div>}
      {!edit && restored && (
        <div className="card notice">
          <div>{t('cert.draftRestored')}</div>
          <button className="btn secondary small" onClick={startOver}>{t('cert.startOver')}</button>
        </div>
      )}
      <div className="muted small">{t('cert.basisHelp')}</div>
      <Field label={t('cert.allPayTo')}>
        <select value="" onChange={(e) => setAll('payTo', e.target.value)}>
          <option value="">—</option>
          <option value="self">{t('cert.reinvest')}</option>
          {others.map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
        </select>
      </Field>
      <Field label={t('cert.allBasis')}>
        <select value="" onChange={(e) => setAll('basis', e.target.value)}>
          <option value="">—</option>
          {RATE_BASES.map((k) => <option key={k} value={k}>{t('cert.basis.' + k)}</option>)}
        </select>
      </Field>
      <Field label={t('cert.allEvery')}>
        <select value="" onChange={(e) => setAll('every', e.target.value)}>
          <option value="">—</option>
          {EVERY.map((k) => <option key={k} value={k}>{t('cert.' + k)}</option>)}
        </select>
      </Field>
      {(!edit || rows.some((r) => !r.certId && !isBlank(r))) && (
        <>
          <Field label={t('cert.includePast')}><input type="checkbox" checked={includePast} onChange={(e) => setIncludePast(e.target.checked)} /></Field>
          <div className="muted small">{t('cert.includePastHint')}</div>
        </>
      )}

      <div className="card">
        <h3>{t('cert.fillColumn')}</h3>
        <div className="muted small">{t('cert.fillHint')}</div>
        <Field label={t('cert.column')}>
          <select value={fillCol} onChange={(e) => setFillCol(e.target.value)}>{cols.map((c) => <option key={c} value={c}>{t(COL_LABEL[c])}</option>)}</select>
        </Field>
        <textarea className="paste" rows={4} dir="ltr" placeholder={fillCol === 'value' ? '100000\n50000\n20000' : fillCol === 'rate' ? '18\n21\n15' : fillCol.endsWith('Date') ? '2026-03-01\n01/05/2026' : ''} value={fillText} onChange={(e) => setFillText(e.target.value)} />
        <button className="btn small secondary" disabled={!fillText.trim()} onClick={applyFill}>{t('cert.fillBtn')}</button>
        {fillMsg && <div className="small muted">{fillMsg}</div>}
      </div>

      <div className="muted small">{t('cert.tableHint')}</div>
      <div className="bulk-table-wrap">
        <table className="bulk-table" ref={tableRef}>
          <thead>
            <tr>
              <th>#</th>
              {cols.map((c) => <th key={c}>{t(COL_LABEL[c])}{c === 'value' ? ` (${cur})` : ''}</th>)}
              <th>{t('cert.colPayout')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const ok = !isBlank(r) && Object.keys(rowProblems(r)).length === 0;
              const payout = ok ? interestFor(rowTerms(r), parseNumberText(r.value), r.every === 'maturity' ? r.maturityDate : today) : null;
              return (
                <tr key={r.key}>
                  <td className="muted">{i + 1}</td>
                  {cols.map((c, ci) => <td key={c}>{cell(r, i, c, ci)}</td>)}
                  <td className="bold" dir="ltr">{payout === null ? '—' : fmt(payout)}</td>
                  <td className="nowrap">
                    {!r.certId && (
                      <>
                        <button className="iconbtn small-icon" aria-label={t('cert.dupRow')} title={t('cert.dupRow')} onClick={() => dupRow(r)}>⧉</button>
                        <button className="iconbtn small-icon" aria-label={t('cert.removeRow')} title={t('cert.removeRow')} onClick={() => removeRow(r.key)}>✕</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className="chip dash" style={{ alignSelf: 'flex-start' }} onClick={addRow}>{t('cert.addRow')}</button>
      <div className="muted small">{t('cert.perPayoutNote')}</div>

      {!edit && <button className="chip dash" style={{ alignSelf: 'flex-start' }} onClick={() => setPasteOpen(!pasteOpen)}>{t('cert.paste')}</button>}
      {!edit && pasteOpen && (
        <div className="card">
          <div className="muted small">{t('cert.pasteHint')}</div>
          <textarea className="paste" rows={4} dir="ltr" placeholder={t('cert.pastePh')} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
          <button className="btn small secondary" disabled={!pasteText.trim()} onClick={importLines}>{t('cert.pasteBtn')}</button>
          {pasteMsg && <div className="small muted">{pasteMsg}</div>}
        </div>
      )}

      {filled.length > 0 && <div className="muted small bold">{edit ? t('cert.changesSummary', { u: target.filter((r) => r.certId).length, a: target.filter((r) => !r.certId).length, total: fmt(total) + ' ' + cur, before: fmt(before) + ' ' + cur, yearly: fmt(yearly) + ' ' + cur }) : t('cert.bulkSummary', { n: filled.length, total: fmt(total) + ' ' + cur, yearly: fmt(yearly) + ' ' + cur })}</div>}
      {target.length > 0 && !valid && readyRows.length > 0 && (
        <div className="small bold">{t('cert.readyOf', { k: readyRows.length, n: target.length, total: fmt(readyRows.reduce((a, r) => a + (parseNumberText(r.value) || 0), 0)) + ' ' + cur })}</div>
      )}
      {target.length > 0 && !valid && (
        <div className="small bad-text" role="alert">
          <div>{t('cert.bulkNeed')}</div>
          {issues.slice(0, 4).map((x) => <div key={x.n} className="bold">{t('cert.rowIssue', { n: x.n, what: x.cols.map((c) => t(COL_LABEL[c])).join('، ') })}</div>)}
          {issues.length > 4 && <div>…</div>}
        </div>
      )}
      {edit && target.length === 0 && <div className="small muted">{t('cert.noChanges')}</div>}
      <button className="btn block" disabled={target.length === 0} onClick={save}>{edit ? t('cert.saveChanges', { n: target.length }) : t('cert.bulkSave', { n: filled.length })}</button>
      {!valid && readyRows.length > 0 && <button className="btn secondary" onClick={() => saveRows(readyRows)}>{t('cert.addReadyOnly', { n: readyRows.length })}</button>}
    </Sheet>
  );
}

// Change the terms of the selected certificates in one go; anything left on "no change" stays as it is.
export function BulkEditSheet({ accId, certIds, onClose, onDone }) {
  const { state, dispatch, t, toast, accName } = useApp();
  const others = state.accounts.filter((a) => !a.archived && a.id !== accId && a.type !== 'certificate');
  const [rate, setRate] = useState('');
  const [every, setEvery] = useState('');
  const [basis, setBasis] = useState('');
  const [payTo, setPayTo] = useState('');
  const [maturity, setMaturity] = useState('');
  const [clearMaturity, setClearMaturity] = useState(false);
  const rateValue = parseAmount(rate);
  const changes = {};
  if (rateValue > 0) changes.rate = rateValue;
  if (every) changes.every = every;
  if (basis) changes.rateBasis = basis;
  if (payTo) changes.payoutAccountId = payTo === 'self' ? '' : payTo;
  if (clearMaturity) changes.maturityDate = '';
  else if (maturity) changes.maturityDate = maturity;
  const any = Object.keys(changes).length > 0;

  const apply = () => {
    const { edited, skipped } = bulkEditCerts(state, accId, certIds, changes, isoDate());
    dispatch({ type: 'cert/bulkEdit', accountId: accId, certIds, changes });
    toast(t('cert.bulkEdited', { n: edited }) + (skipped ? t('cert.bulkSkipped', { n: skipped }) : ''));
    onDone();
  };

  return (
    <Sheet title={t('cert.bulkEditTitle', { n: certIds.length })} onClose={onClose}>
      <div className="muted small">{t('cert.bulkEditHint')}</div>
      <Field label={t('cert.newRate')}><input inputMode="decimal" placeholder={t('cert.keep')} value={rate} onChange={(e) => setRate(numericOnly(e.target.value))} /></Field>
      <Field label={t('cert.basisShort')}>
        <select value={basis} onChange={(e) => setBasis(e.target.value)}>
          <option value="">{t('cert.keep')}</option>
          {RATE_BASES.map((k) => <option key={k} value={k}>{t('cert.basis.' + k)}</option>)}
        </select>
      </Field>
      <Field label={t('cert.every')}>
        <select value={every} onChange={(e) => setEvery(e.target.value)}>
          <option value="">{t('cert.keep')}</option>
          {EVERY.map((k) => <option key={k} value={k}>{t('cert.' + k)}</option>)}
        </select>
      </Field>
      <Field label={t('cert.payTo')}>
        <select value={payTo} onChange={(e) => setPayTo(e.target.value)}>
          <option value="">{t('cert.keep')}</option>
          <option value="self">{t('cert.reinvest')}</option>
          {others.map((a) => <option key={a.id} value={a.id}>{accName(a.id)}</option>)}
        </select>
      </Field>
      <Field label={t('cert.maturityDate')}><input type="date" disabled={clearMaturity} value={maturity} onChange={(e) => setMaturity(e.target.value)} /></Field>
      <Field label={t('cert.clearMaturity')}><input type="checkbox" checked={clearMaturity} onChange={(e) => setClearMaturity(e.target.checked)} /></Field>
      <button className="btn block" disabled={!any} onClick={apply}>{t('cert.applyEdit', { n: certIds.length })}</button>
    </Sheet>
  );
}

// Rows and total of the unsaved certificates table kept for this account (null when there is none).
export function draftInfo(accId) {
  const d = readDraft(`expense-tracker:cert-draft:${accId}`);
  if (!d) return null;
  const rows = d.rows.filter((r) => !rowBlank(r));
  return rows.length ? { n: rows.length, total: rows.reduce((a, r) => a + (parseNumberText(r.value) || 0), 0) } : null;
}
