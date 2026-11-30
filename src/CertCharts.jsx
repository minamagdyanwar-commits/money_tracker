import { useApp } from './store.jsx';
import { certTimeline, fmt, fmtCompact, maturityLadder } from './logic.js';
import { certRateLine } from './AccountBits.jsx';

const labelEvery = (ticks, max) => {
  const n = Math.ceil(ticks.length / max) || 1;
  return ticks.map((t, i) => ({ ...t, show: i % n === 0 }));
};

// Each certificate as a bar from its opening date to its maturity date; the dark part has already passed.
export function CertTimeline({ rows, today, onOpen }) {
  const { t, monthShort } = useApp();
  const tl = certTimeline(rows, today);
  const ticks = labelEvery(tl.ticks, 6);
  const tickLabel = (x) => (x.kind === 'year' ? x.date.slice(0, 4) : monthShort(x.date.slice(0, 7)));
  return (
    <div className="tl" dir="ltr">
      <div className="tl-row tl-axis">
        <div className="tl-label" />
        <div className="tl-track">
          {ticks.map((x) => x.show && <span key={x.date} className="tl-tick" style={{ left: x.pct + '%' }}>{tickLabel(x)}</span>)}
          <span className="tl-tick tl-now-label" style={{ left: tl.todayPct + '%' }}>{t('cert.today')}</span>
        </div>
      </div>
      {rows.map((r, i) => {
        const bar = tl.bars[i];
        return (
          <button key={r.cert.id} className="tl-row tl-click" onClick={() => onOpen(r.cert)} aria-label={r.cert.name}>
            <div className="tl-label">
              <span dir="auto" className="tl-name">{r.cert.name}</span>
              <span className="tl-val">{fmt(r.balance)}</span>
            </div>
            <div className="tl-track">
              {tl.ticks.map((x) => <i key={x.date} className="tl-grid" style={{ left: x.pct + '%' }} />)}
              <div className={'tl-bar' + (bar.matured ? ' matured' : '') + (bar.open ? ' open' : '')} style={{ left: bar.left + '%', width: bar.width + '%' }} title={r.cert.maturityDate ? t('cert.maturesOn', { date: r.cert.maturityDate }) : t('cert.noMaturity')}>
                <i style={{ width: bar.elapsed * 100 + '%' }} />
              </div>
              <i className="tl-today" style={{ left: tl.todayPct + '%' }} />
            </div>
          </button>
        );
      })}
      <div className="legend" dir="auto">
        <span><i style={{ background: 'var(--accent)' }} />{t('cert.legendDone')}</span>
        <span><i style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent)' }} />{t('cert.legendLeft')}</span>
        <span><i style={{ background: 'var(--meter-warn)' }} />{t('cert.legendDue')}</span>
      </div>
    </div>
  );
}

// One bar per certificate, as long as its value, with its share of the total.
export function CertValues({ rows, onOpen }) {
  const { t, state } = useApp();
  const cur = state.settings.currency;
  const total = rows.reduce((a, r) => a + r.balance, 0) || 1;
  const max = Math.max(...rows.map((r) => r.balance), 1);
  return (
    <div className="vals">
      {rows.map((r) => (
        <button key={r.cert.id} className="vals-row" onClick={() => onOpen(r.cert)}>
          <div className="row between">
            <span dir="auto" className="bold vals-name">{r.cert.name}</span>
            <span dir="ltr" className="bold">{fmt(r.balance)} {cur}</span>
          </div>
          <div className="meter"><i style={{ width: (r.balance / max) * 100 + '%' }} /></div>
          <div className="row between small muted">
            <span>{certRateLine(t, r.cert)}</span>
            <span>{t('cert.share', { pct: Math.round((r.balance / total) * 100) })}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

// How much money comes back when: bars by month, quarter or year.
export function CertLadder({ rows, today }) {
  const { t, monthShort } = useApp();
  const { unit, buckets } = maturityLadder(rows, today);
  if (!buckets.length) return <div className="empty">{t('cert.noMaturity')}</div>;
  const W = 330;
  const slot = (W - 20) / buckets.length;
  const w = Math.min(34, slot * 0.7);
  const max = Math.max(...buckets.map((b) => b.amount), 1);
  const h = (v) => (v / max) * 100;
  const label = (b) => (unit === 'month' ? `${monthShort(b.key)}${b.key.endsWith('-01') ? ' ' + b.key.slice(2, 4) : ''}` : unit === 'quarter' ? `${b.key.slice(5)} ${b.key.slice(2, 4)}` : b.key);
  const every = Math.ceil(buckets.length / 9);
  return (
    <svg viewBox={`0 0 ${W} 150`} width="100%" role="img" aria-label={t('cert.view.ladder')} style={{ direction: 'ltr' }}>
      {buckets.map((b, i) => {
        const cx = 10 + slot * i + slot / 2;
        return (
          <g key={b.key}>
            <rect x={cx - w / 2} y={120 - h(b.amount)} width={w} height={Math.max(h(b.amount), b.amount ? 2 : 0)} rx="4" style={{ fill: b.due ? 'var(--meter-warn)' : 'var(--accent)' }} />
            {b.amount > 0 && <text x={cx} y={114 - h(b.amount)} fontSize="9" textAnchor="middle" style={{ fill: 'var(--ink)' }}>{fmtCompact(b.amount)}</text>}
            {i % every === 0 && <text x={cx} y="138" fontSize="9.5" textAnchor="middle" style={{ fill: 'var(--muted)' }}>{label(b)}</text>}
          </g>
        );
      })}
      <line x1="8" x2={W - 8} y1="120" y2="120" style={{ stroke: 'var(--line)' }} />
    </svg>
  );
}
