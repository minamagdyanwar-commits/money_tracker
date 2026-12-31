import { useApp } from './store.jsx';
import { fmt, fmtCompact } from './logic.js';
import { Donut } from './ui.jsx';

// Planned and paid per month of the year; the focused month is highlighted and a tap focuses another.
export function MonthsChart({ months, focus, onFocus }) {
  const { t, monthShort } = useApp();
  const W = 330;
  const slot = (W - 12) / months.length;
  const w = Math.min(11, slot * 0.38);
  const max = Math.max(...months.map((m) => Math.max(m.planned, m.paid)), 1);
  const h = (v) => (v / max) * 104;
  return (
    <svg viewBox={`0 0 ${W} 156`} width="100%" role="img" aria-label={t('pay.ch.monthly')} style={{ direction: 'ltr' }}>
      {months.map((m, i) => {
        const cx = 6 + slot * i + slot / 2;
        const on = m.month === focus;
        return (
          <g key={m.month} onClick={() => onFocus(m.month)} style={{ cursor: 'pointer' }}>
            <rect x={cx - slot / 2} y="6" width={slot} height="144" fill="transparent" />
            {on && <rect x={cx - slot / 2 + 1} y="6" width={slot - 2} height="144" rx="5" style={{ fill: 'var(--accent-soft)' }} />}
            <rect x={cx - w - 0.5} y={128 - h(m.planned)} width={w} height={Math.max(h(m.planned), m.planned ? 1.5 : 0)} rx="2" style={{ fill: 'var(--seg)', stroke: 'var(--faint)' }} strokeWidth="0.8" />
            <rect x={cx + 0.5} y={128 - h(m.paid)} width={w} height={Math.max(h(m.paid), m.paid ? 1.5 : 0)} rx="2" style={{ fill: 'var(--accent)' }} />
            {m.planned > 0 && <text x={cx} y={122 - h(Math.max(m.planned, m.paid))} fontSize="8" textAnchor="middle" style={{ fill: 'var(--ink)' }}>{fmtCompact(m.planned)}</text>}
            <text x={cx} y="144" fontSize="8.5" textAnchor="middle" fontWeight={on ? 700 : 400} style={{ fill: on ? 'var(--ink)' : 'var(--muted)' }}>{monthShort(m.month).slice(0, 3)}</text>
          </g>
        );
      })}
      <line x1="4" x2={W - 4} y1="129" y2="129" style={{ stroke: 'var(--line)' }} />
    </svg>
  );
}

// Groups (accounts, categories, ...) as bars with amount, share and number of payments.
export function ShareBars({ groups, labelOf, colorOf }) {
  const { t, state } = useApp();
  const cur = state.settings.currency;
  const max = Math.max(...groups.map((g) => g.total), 1);
  return (
    <div className="vals">
      {groups.map((g) => (
        <div key={g.key} className="vals-row" style={{ cursor: 'default' }}>
          <div className="row between">
            <span className="row" style={{ gap: 8, minWidth: 0 }}>
              <span className="dot" style={{ background: colorOf(g.key), width: 12, height: 12 }} />
              <span dir="auto" className="bold vals-name">{labelOf(g.key)}</span>
            </span>
            <span className="bold" dir="ltr">{fmt(g.total)} {cur}</span>
          </div>
          <div className="meter"><i style={{ width: (g.total / max) * 100 + '%', background: colorOf(g.key) }} /></div>
          <div className="row between small muted"><span>{t('pay.items', { n: g.count })}</span><span>{t('pay.share', { pct: Math.round(g.share * 100) })}</span></div>
        </div>
      ))}
    </div>
  );
}

export function ShareDonut({ groups, colorOf, label }) {
  return <Donut slices={groups.map((g) => ({ color: colorOf(g.key), share: g.share }))} label={label} />;
}
