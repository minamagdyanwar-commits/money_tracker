import { useState } from 'react';
import { PALETTE, useApp } from './store.jsx';
import { certTimeline, fmt, fmtCompact, interestSchedule, maturityLadder } from './logic.js';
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
          {r.yearly > 0 && <div className="small bold">{t('cert.monthlyEq', { amt: fmt(r.yearly / 12) + ' ' + cur })}</div>}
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

// Interest you will receive each month: stacked bars coloured by certificate, a list of the months with the
// payouts behind each, totals per certificate and the headline numbers.
export function CertInterest({ rows, today, accId, onOpen }) {
  const { t, state, monthShort, monthLabel, dayLabel, accName } = useApp();
  const cur = state.settings.currency;
  const [months, setMonths] = useState(12);
  const [openKey, setOpenKey] = useState(null);
  const colorOf = new Map(rows.map((r, i) => [r.cert.id, PALETTE[i % PALETTE.length]]));
  const nameOf = new Map(rows.map((r) => [r.cert.id, r.cert.name]));
  const sch = interestSchedule(rows.map((r) => ({ ...r, accId })), today, months);
  const W = 330;
  const slot = (W - 16) / sch.months.length;
  const w = Math.min(26, slot * 0.72);
  const max = Math.max(...sch.months.map((m) => m.total), 1);
  const every = Math.ceil(sch.months.length / 9);
  const label = (m) => `${monthShort(m.key)}${m.key.endsWith('-01') ? ' ' + m.key.slice(2, 4) : ''}`;
  const perCert = [...sch.perCert.entries()].sort((a, b) => b[1] - a[1]);
  const shown = openKey ?? sch.months.find((m) => m.total > 0)?.key ?? null;

  if (sch.total === 0) return <div className="empty">{t('cert.intNone')}</div>;

  return (
    <div className="int">
      <div className="chips" role="group" aria-label={t('cert.int.range')}>
        {[6, 12, 24].map((n) => <button key={n} className={'chip dark' + (months === n ? ' on' : '')} onClick={() => { setMonths(n); setOpenKey(null); }}>{t('cert.int.m' + n)}</button>)}
      </div>
      <div className="stats four">
        <div className="stat"><div>{t('cert.intTotal')}</div><div dir="ltr">{fmt(sch.total)}</div></div>
        <div className="stat"><div>{t('cert.intAvg')}</div><div dir="ltr">{fmt(sch.average)}</div></div>
        <div className="stat"><div>{t('cert.intBest')}</div><div dir="ltr">{sch.best ? fmt(sch.best.total) : '—'}</div>{sch.best && <span className="small muted stat-sub">{monthLabel(sch.best.key)}</span>}</div>
        <div className="stat"><div>{t('cert.intNext')}</div><div dir="ltr">{sch.next ? fmt(sch.next.amount) : '—'}</div>{sch.next && <span className="small muted stat-sub">{dayLabel(sch.next.date)} · {nameOf.get(sch.next.certId)}</span>}</div>
      </div>
      <div className="muted small">{t('cert.intHint')}</div>
      <svg viewBox={`0 0 ${W} 170`} width="100%" role="img" aria-label={t('cert.view.interest')} style={{ direction: 'ltr' }}>
        {sch.months.map((m, i) => {
          const cx = 8 + slot * i + slot / 2;
          let y = 140;
          const sel = m.key === shown;
          return (
            <g key={m.key} onClick={() => setOpenKey(m.key)} style={{ cursor: 'pointer' }}>
              <rect x={cx - slot / 2} y="10" width={slot} height="150" fill="transparent" />
              {sel && <rect x={cx - slot / 2 + 1} y="10" width={slot - 2} height="150" rx="5" style={{ fill: 'var(--accent-soft)' }} />}
              {m.items.map((it, j) => {
                const h = (it.amount / max) * 112;
                y -= h;
                return <rect key={it.certId + it.date + j} x={cx - w / 2} y={y} width={w} height={Math.max(h, 1)} rx="2" style={{ fill: colorOf.get(it.certId) }} />;
              })}
              {m.total > 0 && <text x={cx} y={134 - (m.total / max) * 112} fontSize="8.5" textAnchor="middle" style={{ fill: 'var(--ink)' }}>{fmtCompact(m.total)}</text>}
              {i % every === 0 && <text x={cx} y="158" fontSize="9" textAnchor="middle" style={{ fill: 'var(--muted)' }}>{label(m)}</text>}
            </g>
          );
        })}
        <line x1="6" x2={W - 6} y1="141" y2="141" style={{ stroke: 'var(--line)' }} />
      </svg>

      <div className="list">
        {sch.months.map((m) => (
          <div key={m.key}>
            <button className={'item int-month' + (m.key === shown ? ' open' : '')} onClick={() => setOpenKey(m.key === shown ? '' : m.key)} aria-expanded={m.key === shown} style={{ opacity: m.total ? 1 : 0.5 }}>
              <span className="grow">
                <div className="bold">{monthLabel(m.key)}</div>
                <div className="muted small">{m.items.length ? t('cert.intPayouts', { n: m.items.length }) : '—'}</div>
              </span>
              <b dir="ltr">{m.total ? fmt(m.total) + ' ' + cur : '—'}</b>
            </button>
            {m.key === shown && m.items.length > 0 && (
              <div className="int-detail">
                {m.items.map((it, i) => (
                  <button key={it.certId + it.date + i} className="int-line" onClick={() => onOpen(rows.find((r) => r.cert.id === it.certId).cert)}>
                    <span className="dot" style={{ background: colorOf.get(it.certId), width: 10, height: 10 }} />
                    <span className="grow">
                      <div>{nameOf.get(it.certId)}</div>
                      <div className="muted small">{dayLabel(it.date)} · {it.toId ? t('cert.intTo', { name: accName(it.toId) }) : t('cert.intCompound')}</div>
                    </span>
                    <b dir="ltr">{fmt(it.amount)}</b>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="card inner">
        <h3>{t('cert.intByCert')}</h3>
        {perCert.map(([id, amount]) => (
          <button key={id} className="int-line" onClick={() => onOpen(rows.find((r) => r.cert.id === id).cert)}>
            <span className="dot" style={{ background: colorOf.get(id), width: 10, height: 10 }} />
            <span className="grow">{nameOf.get(id)}</span>
            <b dir="ltr">{fmt(amount)} {cur}</b>
            <span className="muted small" dir="ltr">{Math.round((amount / sch.total) * 100)}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}
