import { useState } from 'react';
import {
  ALGORITHM_INFO,
  FLOOR_HEIGHT,
  FLOORS,
  MAX_CAPACITY,
  MAX_WEIGHT_KG,
  TelemetrySnapshot,
} from '../simulation/types';

interface RightTelemetryDockProps {
  snapshot: TelemetrySnapshot;
  hidden: boolean;
}

const LOG_COLORS: Record<string, string> = {
  info: '#94a3b8',
  up: '#38bdf8',
  down: '#f59e0b',
  warn: '#eab308',
  ok: '#10b981',
  danger: '#f43f5e',
};

export function RightTelemetryDock({ snapshot, hidden }: RightTelemetryDockProps) {
  const [tab, setTab] = useState<'TELEMETRY' | 'GUIDE'>('TELEMETRY');

  const floorMeta = FLOORS[snapshot.nearestFloor];
  const loadPct = Math.min(100, Math.round((snapshot.totalWeightKg / MAX_WEIGHT_KG) * 100));
  const loadClass = snapshot.overloadActive ? 'danger' : loadPct > 75 ? 'warn' : '';

  const maxY = 3 * FLOOR_HEIGHT;
  const cabinBottomPct = Math.max(0, Math.min(82, (snapshot.positionY / maxY) * 82));
  const cwBottomPct = Math.max(0, Math.min(86, ((maxY - snapshot.positionY) / maxY) * 86));

  const maxServed = Math.max(4, ...snapshot.servedByFloor);
  const arrowGlyph =
    snapshot.liftState === 'EMERGENCY_STOP' || snapshot.liftState === 'OVERLOAD'
      ? '!'
      : snapshot.direction === 'UP'
        ? '▲'
        : snapshot.direction === 'DOWN'
          ? '▼'
          : '●';
  const arrowColor =
    snapshot.liftState === 'EMERGENCY_STOP' || snapshot.liftState === 'OVERLOAD'
      ? '#f43f5e'
      : snapshot.direction === 'UP'
        ? '#38bdf8'
        : snapshot.direction === 'DOWN'
          ? '#f59e0b'
          : '#10b981';

  return (
    <aside className={`dock dock-right glass ${hidden ? 'hidden-right' : ''}`}>
      <div className="dock-tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'TELEMETRY' ? 'active' : ''}`}
          onClick={() => setTab('TELEMETRY')}
        >
          Live Telemetry
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'GUIDE' ? 'active' : ''}`}
          onClick={() => setTab('GUIDE')}
        >
          Ops Guide
        </button>
      </div>

      <div className="dock-scroll">
        {tab === 'TELEMETRY' ? (
          <>
            {/* LED Status Matrix */}
            <section className="led-card">
              <div className="led-main">
                <span className="led-arrow" style={{ color: arrowColor }}>
                  {arrowGlyph}
                </span>
                <span className="led-floor">{floorMeta.code}</span>
              </div>
              <div className="led-stats">
                <div>{Math.abs(snapshot.velocity).toFixed(2)} m/s</div>
                <div style={{ color: '#94a3b8' }}>
                  Target: {snapshot.targetFloor !== null ? FLOORS[snapshot.targetFloor].code : '—'}
                </div>
                <div style={{ color: arrowColor, fontSize: 10 }}>
                  {snapshot.liftState.replace('_', ' ')}
                </div>
              </div>
            </section>

            {/* Capacity & Load Meter */}
            <section className="section-card">
              <div className="meter-label">
                <span>
                  CABIN LOAD ({snapshot.onboardCount}/{MAX_CAPACITY} pax)
                </span>
                <span>
                  {snapshot.totalWeightKg}/{MAX_WEIGHT_KG} kg
                </span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${loadClass}`}
                  style={{ width: `${snapshot.overloadForced ? 100 : loadPct}%` }}
                />
              </div>
              <div className="meter-wrap">
                <div className="meter-label">
                  <span>DOOR APERTURE</span>
                  <span>{Math.round(snapshot.doorOpen * 100)}%</span>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{
                      width: `${Math.round(snapshot.doorOpen * 100)}%`,
                      background: 'linear-gradient(90deg, #6366f1, #a78bfa)',
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Live Shaft & Counterweight Schematic */}
            <section className="section-card">
              <div className="section-header">
                <span className="section-title">Live Shaft Schematic</span>
                <span className="section-badge">CW + CAR</span>
              </div>
              <div className="shaft-mini">
                {[...FLOORS].reverse().map((m) => (
                  <div key={m.index} className="shaft-floor-line">
                    <span style={{ width: 22, color: m.accent, fontWeight: 700 }}>{m.code}</span>
                    <div className="shaft-line-rule" />
                  </div>
                ))}

                <div className="shaft-track">
                  <div
                    className="shaft-cabin-pip"
                    style={{ bottom: `${cabinBottomPct}%` }}
                    title={`Lift Car at ${snapshot.positionY.toFixed(1)}m`}
                  >
                    {snapshot.onboardCount}
                  </div>
                </div>

                <div className="shaft-cw-pip" title="Counterweight (moves inversely)">
                  <div className="shaft-cw-block" style={{ bottom: `${cwBottomPct}%` }} />
                </div>

                <div className="shaft-meta-col">
                  {[...FLOORS].reverse().map((m) => (
                    <div
                      key={m.index}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{m.shortName}</span>
                      <span
                        style={{
                          color: snapshot.waitingCounts[m.index] > 0 ? '#fcd34d' : '#64748b',
                          fontWeight: 700,
                        }}
                      >
                        {snapshot.waitingCounts[m.index]}q
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* KPI Metrics */}
            <section className="kpi-grid">
              <div className="kpi-tile">
                <div className="kpi-label">Avg Wait</div>
                <div className="kpi-val">{snapshot.avgWaitSec.toFixed(1)}s</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Served</div>
                <div className="kpi-val">{snapshot.totalServed}</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Floors Run</div>
                <div className="kpi-val">{snapshot.floorsTraveled}</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Throughput</div>
                <div className="kpi-val">{snapshot.throughputPerMin.toFixed(1)}/m</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Trips</div>
                <div className="kpi-val">{snapshot.totalTrips}</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Energy Est.</div>
                <div className="kpi-val">{snapshot.energyKwh.toFixed(3)} kWh</div>
              </div>
            </section>

            {/* Floor Served Bar Chart */}
            <section className="section-card">
              <div className="section-header">
                <span className="section-title">Served by Floor</span>
                <span className="section-badge">TOTAL</span>
              </div>
              <div className="demand-bars">
                {[...FLOORS].reverse().map((m) => {
                  const cnt = snapshot.servedByFloor[m.index];
                  const pct = Math.min(100, Math.round((cnt / maxServed) * 100));
                  return (
                    <div key={m.index} className="demand-row">
                      <span style={{ width: 22, color: m.accent, fontWeight: 700 }}>{m.code}</span>
                      <div className="demand-bar-bg">
                        <div
                          className="demand-bar-fill"
                          style={{ width: `${pct}%`, background: m.accent }}
                        />
                      </div>
                      <span style={{ width: 22, textAlign: 'right' }}>{cnt}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Live Dispatch Log */}
            <section className="section-card">
              <div className="section-header">
                <span className="section-title">Dispatch Log</span>
                <span className="section-badge">{snapshot.logs.length} EVENTS</span>
              </div>
              <div className="log-list">
                {snapshot.logs.map((entry) => (
                  <div key={entry.id} className="log-item">
                    <span
                      className="log-dot"
                      style={{ background: LOG_COLORS[entry.tone] ?? '#94a3b8' }}
                    />
                    <span className="log-time">{entry.time}</span>
                    <span>{entry.text}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            <section className="section-card guide-block">
              <div className="section-header">
                <span className="section-title">College Block Layout</span>
              </div>
              <div className="guide-list">
                {FLOORS.map((m) => (
                  <div
                    key={m.index}
                    className="guide-item"
                    style={{ borderLeftColor: m.accent }}
                  >
                    <strong>
                      {m.code} — {m.name}
                    </strong>
                    <br />
                    <span style={{ color: '#94a3b8' }}>{m.subtitle}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="section-card guide-block">
              <div className="section-header">
                <span className="section-title">Mechanical Anatomy</span>
              </div>
              <div className="guide-list">
                <div className="guide-item">
                  <strong>Traction Sheave &amp; Motor</strong> (Roof): Spins proportionally to car speed to haul 4 tensioned steel cables.
                </div>
                <div className="guide-item" style={{ borderLeftColor: '#eab308' }}>
                  <strong>Counterweight</strong> (Rear Shaft): Travels inversely to balance cabin mass and save regenerative energy.
                </div>
                <div className="guide-item" style={{ borderLeftColor: '#10b981' }}>
                  <strong>Guide Rails &amp; Pit Buffers</strong>: Keep the panoramic car aligned vertically with yellow safety springs at the bottom.
                </div>
                <div className="guide-item" style={{ borderLeftColor: '#a78bfa' }}>
                  <strong>Interlocked Landing Doors</strong>: Open exclusively when the car levels within tolerance at that floor.
                </div>
              </div>
            </section>

            <section className="section-card guide-block">
              <div className="section-header">
                <span className="section-title">Algorithm Comparison</span>
              </div>
              <div className="guide-list">
                {(Object.keys(ALGORITHM_INFO) as (keyof typeof ALGORITHM_INFO)[]).map((id) => (
                  <div key={id} className="guide-item">
                    <strong>{ALGORITHM_INFO[id].label}</strong>: {ALGORITHM_INFO[id].shortDesc}
                    <br />
                    <span style={{ color: '#6ee7b7' }}>+ {ALGORITHM_INFO[id].pros}</span>
                    <br />
                    <span style={{ color: '#fca5a5' }}>− {ALGORITHM_INFO[id].cons}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
