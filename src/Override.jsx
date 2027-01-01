import { useState } from 'react';
import { useApp } from './store.jsx';
import { accountBalance, balanceFromInput, creditStatus, fmt, isoDate } from './logic.js';
import { Field, Sheet, parseAmount } from './ui.jsx';

// Set the balance to a figure you know is right. The difference is logged on the account as a "value override"
// (dated, with the balance before and after), so the account is rectified and the history still explains it.
export default function OverrideSheet({ acc, onClose }) {
  const { state, dispatch, t, toast } = useApp();
  const cur = state.settings.currency;
  const credit = acc.type === 'credit';
  const hasLimit = credit && acc.creditLimit > 0;
  const modes = ['balance', ...(credit ? ['owed'] : []), ...(hasLimit ? ['available'] : [])];
  const [mode, setMode] = useState(credit ? 'owed' : 'balance');
  const [date, setDate] = useState(isoDate());
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const signed = (v) => v.replace(/[^0-9.,-]/g, '');
  const num = parseAmount(value);
  const valid = !isNaN(num) && !!date;
  const before = accountBalance(acc, state.transactions, state.transfers, date);
  const target = valid ? balanceFromInput(acc, mode, num) : before;
  const delta = Math.round((target - before) * 100) / 100;
  const after = creditStatus(acc, target);

  const save = () => {
    dispatch({ type: 'acc/override', id: acc.id, date, target, note: note.trim() });
    toast(t('ov.done'));
    onClose();
  };
  return (
    <Sheet title={t('ov.title')} onClose={onClose}>
      <div className="muted small">{t('ov.hint')}</div>
      <div className="chips">
        {modes.map((k) => <button key={k} className={'chip' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{t('ov.mode.' + k)}</button>)}
      </div>
      <Field label={t('ov.date')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label={t('ov.mode.' + mode) + ' (' + cur + ')'}>
        <input inputMode="decimal" placeholder="0" value={value} autoFocus onChange={(e) => setValue(signed(e.target.value))} />
      </Field>
      <Field label={t('add.note')}><input type="text" placeholder={t('ov.notePh')} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {valid && value !== '' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="small" dir="ltr">{t('ov.before')}: {fmt(before)} {cur}</div>
          <div className="small bold" dir="ltr">{t('ov.after')}: {fmt(target)} {cur}</div>
          {after && <div className="small muted">{t('ov.cardAfter', { owed: fmt(after.owed), avail: fmt(after.available), cur })}</div>}
          <div className={'bold ' + (delta === 0 ? 'muted' : delta > 0 ? 'amount-in' : 'amount-out')} dir="ltr">{t('ov.correction')}: {delta > 0 ? '+' : delta < 0 ? '−' : ''}{fmt(Math.abs(delta))} {cur}</div>
        </div>
      )}
      <button className="btn block" disabled={!valid || value === '' || delta === 0} onClick={save}>{t('ov.save')}</button>
    </Sheet>
  );
}
