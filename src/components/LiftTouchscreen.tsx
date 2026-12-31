import { useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  Check,
  DoorClosed,
  DoorOpen,
  Fan,
  Lock,
  Minus,
  PhoneCall,
  PhoneOff,
  Plus,
  Search,
  Sparkles,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  FLOOR_HEIGHT,
  FLOORS,
  FloorIndex,
  MAX_CAPACITY,
  MAX_WEIGHT_KG,
} from '../simulation/types';
import {
  CAMPUS_DIRECTORY,
  KioskSnapshot,
  KioskTab,
} from '../simulation/kioskController';

interface LiftTouchscreenProps {
  snapshot: KioskSnapshot;
  onToggleFloor: (floor: FloorIndex) => void;
  onSelectFromDirectory: (floor: FloorIndex, roomLabel: string) => void;
  onOpenDoors: () => void;
  onCloseDoors: () => void;
  onToggleHold: () => void;
  onToggleFan: () => void;
  onToggleWarmLight: () => void;
  onToggleAccessible: () => void;
  onToggleMute: () => void;
  onAdjustLoad: (delta: number) => void;
  onTriggerIntercom: () => void;
  onEndIntercom: () => void;
}

const CATEGORIES = ['All', 'Lab', 'Lecture', 'Study', 'Admin', 'Amenity'] as const;
const FLOORS_TOP_DOWN = [...FLOORS].reverse();

function formatClock(): { time: string; date: string } {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const date = now.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return { time: `${hh}:${mm}`, date };
}

export function LiftTouchscreen({
  snapshot,
  onToggleFloor,
  onSelectFromDirectory,
  onOpenDoors,
  onCloseDoors,
  onToggleHold,
  onToggleFan,
  onToggleWarmLight,
  onToggleAccessible,
  onToggleMute,
  onAdjustLoad,
  onTriggerIntercom,
  onEndIntercom,
}: LiftTouchscreenProps) {
  const [tab, setTab] = useState<KioskTab>('PANEL');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [clock, setClock] = useState(() => formatClock());

  useEffect(() => {
    const id = setInterval(() => setClock(formatClock()), 15_000);
    return () => clearInterval(id);
  }, []);

  const filteredDirectory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CAMPUS_DIRECTORY.filter((item) => {
      const catOk = category === 'All' || item.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.room.toLowerCase().includes(q) ||
        FLOORS[item.floor].shortName.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const currentMeta = FLOORS[snapshot.nearestFloor];
  const loadPct = Math.min(100, Math.round((snapshot.weightKg / MAX_WEIGHT_KG) * 100));
  const doorPct = Math.round(snapshot.doorOpen * 100);

  const maxY = 3 * FLOOR_HEIGHT;
  // Exact top-down pixel percentage inside the unified shaft track (0% = 3F top, 100% = G bottom)
  const carTopPct = Math.max(0, Math.min(76, ((maxY - snapshot.positionY) / maxY) * 76));
  const cwTopPct = Math.max(0, Math.min(82, (snapshot.positionY / maxY) * 82));

  const isDanger = snapshot.phase === 'EMERGENCY' || snapshot.phase === 'OVERLOAD';
  const arrowGlyph = isDanger
    ? '!'
    : snapshot.direction === 'UP'
      ? '▲'
      : snapshot.direction === 'DOWN'
        ? '▼'
        : '●';
  const accentColor = isDanger
    ? '#f43f5e'
    : snapshot.direction === 'UP'
      ? '#38bdf8'
      : snapshot.direction === 'DOWN'
        ? '#f59e0b'
        : '#38bdf8';

  const statusText = snapshot.phase.replace('_', ' ');

  const callMm = String(Math.floor(snapshot.intercomSeconds / 60)).padStart(2, '0');
  const callSs = String(Math.floor(snapshot.intercomSeconds % 60)).padStart(2, '0');

  return (
    <div
      className={`kiosk-bezel ${snapshot.accessibleMode ? 'a11y' : ''} ${
        isDanger ? 'danger-rim' : ''
      }`}
      role="region"
      aria-label="In-Lift Smart Touchscreen Operating Panel"
    >
      {/* Organic snow drift resting on the top edge of the floating window */}
      <svg
        className="bezel-snowcap"
        viewBox="0 0 360 22"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="snowCapGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f8fcff" />
            <stop offset="55%" stopColor="#d8e9fc" />
            <stop offset="100%" stopColor="#b7d4f2" />
          </linearGradient>
        </defs>
        <path
          d="M 2 21 C 10 11, 24 9, 44 10 C 66 11, 82 7, 108 8 C 134 9, 152 6, 178 7 C 204 8, 224 10, 248 8 C 272 6, 294 9, 316 9 C 336 9, 349 12, 358 21 L 358 22 L 2 22 Z"
          fill="url(#snowCapGrad)"
        />
        <path
          d="M 10 16 C 34 11, 78 10, 128 11 C 176 9, 232 12, 286 10 C 318 10, 340 13, 352 18"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>

      {/* Subtle hardware camera pinhole & speaker slot */}
      <div className="bezel-hardware">
        <span className="bezel-slot" />
        <span className="bezel-cam" />
      </div>

      <div className="kiosk-screen">
        {/* Top OS Status Bar */}
        <div className="kiosk-status-bar">
          <div className="kiosk-id">
            <span className="kiosk-dot" />
            <span>LIFT 01 · BLOCK A</span>
          </div>
          <div className="kiosk-clock-group">
            <span>{clock.date}</span>
            <strong>{clock.time}</strong>
            <Wifi size={12} className="kiosk-icon-muted" />
            <button
              type="button"
              className="kiosk-mini-mute"
              onClick={onToggleMute}
              title={snapshot.muted ? 'Unmute chimes' : 'Mute chimes'}
            >
              {snapshot.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </div>
        </div>

        {/* Segmented Pill Tabs — directly styled after reference */}
        <div className="kiosk-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'PANEL'}
            className={`kiosk-tab ${tab === 'PANEL' ? 'active' : ''}`}
            onClick={() => setTab('PANEL')}
          >
            Floor Panel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'DIRECTORY'}
            className={`kiosk-tab ${tab === 'DIRECTORY' ? 'active' : ''}`}
            onClick={() => setTab('DIRECTORY')}
          >
            Directory
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'STATUS'}
            className={`kiosk-tab ${tab === 'STATUS' ? 'active' : ''}`}
            onClick={() => setTab('STATUS')}
          >
            Lift Status
          </button>
        </div>

        {/* Hero Obsidian Floor Readout Card (Matches ▲ 3F reference) */}
        <section className={`hero-oled ${isDanger ? 'danger' : ''}`}>
          <div className="hero-oled-left">
            <span className="hero-arrow" style={{ color: accentColor }}>
              {arrowGlyph}
            </span>
            <div>
              <div className="hero-floor-code">{currentMeta.code}</div>
              <div className="hero-floor-sub">{currentMeta.shortName}</div>
            </div>
          </div>
          <div className="hero-oled-right">
            <div className="hero-speed">{Math.abs(snapshot.velocity).toFixed(2)} m/s</div>
            <div className="hero-target">
              Target:{' '}
              <span>
                {snapshot.nextStop !== null ? FLOORS[snapshot.nextStop].code : '—'}
              </span>
              {snapshot.etaSeconds !== null && (
                <em className="hero-eta"> · {snapshot.etaSeconds}s</em>
              )}
            </div>
            <div className="hero-state" style={{ color: accentColor }}>
              {statusText}
            </div>
          </div>
        </section>

        {/* Live Scrollable Tab Content */}
        <div className="kiosk-body">
          {tab === 'PANEL' && (
            <>
              {/* Cabin Load & Door Aperture Card — exact reference bars */}
              <section className="kiosk-card">
                <div className="kiosk-meter-head">
                  <span>
                    CABIN LOAD ({snapshot.occupancyPax}/{MAX_CAPACITY} pax)
                  </span>
                  <div className="load-adjust">
                    <span className={snapshot.overloadWarning ? 'txt-danger' : ''}>
                      {snapshot.weightKg}/{MAX_WEIGHT_KG} kg
                    </span>
                    <button
                      type="button"
                      className="tiny-step"
                      onClick={() => onAdjustLoad(-1)}
                      title="Remove sample rider weight"
                    >
                      <Minus size={10} />
                    </button>
                    <button
                      type="button"
                      className="tiny-step"
                      onClick={() => onAdjustLoad(1)}
                      title="Add sample rider weight"
                    >
                      <Plus size={10} />
                    </button>
                  </div>
                </div>
                <div className="kiosk-bar-track">
                  <div
                    className={`kiosk-bar-fill ${
                      snapshot.overloadWarning ? 'overload' : loadPct > 75 ? 'warn' : 'load'
                    }`}
                    style={{ width: `${loadPct}%` }}
                  />
                </div>

                <div className="kiosk-meter-head" style={{ marginTop: 11 }}>
                  <span>DOOR APERTURE</span>
                  <span>{doorPct}%</span>
                </div>
                <div className="kiosk-bar-track">
                  <div className="kiosk-bar-fill door" style={{ width: `${doorPct}%` }} />
                </div>
              </section>

              {/* Integrated Touch Floor Selector + Live Shaft Track (Replaces Buttons!) */}
              <section className="kiosk-card shaft-touch-card">
                <div className="kiosk-card-header">
                  <span className="kiosk-card-title">SELECT FLOOR · LIVE SHAFT</span>
                  <span className="kiosk-card-badge">CW + CAR</span>
                </div>

                <div className="shaft-touch-shell">
                  {/* Left: Live gliding elevator car + counterweight rail */}
                  <div className="live-rail-col" aria-hidden="true">
                    <div className="live-car-rail">
                      <div
                        className={`live-car-pill ${isDanger ? 'danger' : ''}`}
                        style={{ top: `${carTopPct}%` }}
                      >
                        {snapshot.occupancyPax}
                      </div>
                    </div>
                    <div className="live-cw-rail">
                      <div className="live-cw-pill" style={{ top: `${cwTopPct}%` }} />
                    </div>
                  </div>

                  {/* Right: Wide tactile glass floor cards instead of old mechanical buttons */}
                  <div className="floor-cards-col">
                    {FLOORS_TOP_DOWN.map((meta) => {
                      const f = meta.index;
                      const isHere = snapshot.nearestFloor === f && Math.abs(snapshot.velocity) < 0.08;
                      const isSelected = snapshot.selectedFloors[f];
                      const isNext = snapshot.nextStop === f;

                      const badgeText = isNext
                        ? 'NEXT'
                        : isSelected
                          ? 'QUEUED'
                          : isHere
                            ? 'HERE'
                            : 'GO';

                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => onToggleFloor(f)}
                          className={`touch-floor-card ${isSelected ? 'selected' : ''} ${
                            isHere ? 'here' : ''
                          } ${isNext ? 'next' : ''}`}
                          style={{ ['--fl-accent' as string]: meta.accent }}
                        >
                          <span className="tfc-code" style={{ color: meta.accent }}>
                            {meta.code}
                          </span>
                          <div className="tfc-text">
                            <div className="tfc-name">{meta.shortName}</div>
                            <div className="tfc-sub">{meta.subtitle}</div>
                          </div>
                          <span className="tfc-chip">
                            {isSelected && <Check size={10} />}
                            {badgeText}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Soft live voice announcement banner */}
              <div className="voice-strip">
                <span className="voice-pulse" />
                <span className="voice-text">{snapshot.lastAnnouncement}</span>
              </div>
            </>
          )}

          {tab === 'DIRECTORY' && (
            <section className="kiosk-card dir-card">
              <div className="kiosk-card-header">
                <span className="kiosk-card-title">CAMPUS ROOM FINDER</span>
                <span className="kiosk-card-badge">TAP TO GO</span>
              </div>

              <div className="dir-search">
                <Search size={14} className="dir-search-icon" />
                <input
                  type="text"
                  placeholder="Search lab, hall, room..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="dir-cats">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`dir-cat ${category === c ? 'active' : ''}`}
                    onClick={() => setCategory(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="dir-list">
                {filteredDirectory.length === 0 ? (
                  <div className="dir-empty">No matching room found.</div>
                ) : (
                  filteredDirectory.map((item) => {
                    const meta = FLOORS[item.floor];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="dir-row"
                        onClick={() => {
                          onSelectFromDirectory(item.floor, `${item.room} ${item.title}`);
                          setTab('PANEL');
                        }}
                      >
                        <span
                          className="dir-floor-tag"
                          style={{
                            color: meta.accent,
                            borderColor: `${meta.accent}66`,
                            background: `${meta.accent}18`,
                          }}
                        >
                          {meta.code}
                        </span>
                        <div className="dir-info">
                          <div className="dir-title">{item.title}</div>
                          <div className="dir-sub">
                            Room {item.room} · {item.category}
                          </div>
                        </div>
                        <span className="dir-go">GO</span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {tab === 'STATUS' && (
            <>
              {/* Exact 2x3 KPI tile grid from user's reference screenshot */}
              <div className="kiosk-kpi-grid">
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">CABIN TEMP</div>
                  <div className="kiosk-kpi-val">{snapshot.cabinTempC.toFixed(1)}°C</div>
                </div>
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">AIR QUALITY</div>
                  <div className="kiosk-kpi-val txt-ok">Good</div>
                </div>
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">POWER DRAW</div>
                  <div className="kiosk-kpi-val">{snapshot.powerKw.toFixed(2)} kW</div>
                </div>
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">ENERGY MODE</div>
                  <div className="kiosk-kpi-val txt-sky">Regen</div>
                </div>
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">CABLE HEALTH</div>
                  <div className="kiosk-kpi-val">100%</div>
                </div>
                <div className="kiosk-kpi-tile">
                  <div className="kiosk-kpi-label">NEXT SERVICE</div>
                  <div className="kiosk-kpi-val">14 Days</div>
                </div>
              </div>

              {/* Cabin Comfort Controls */}
              <section className="kiosk-card">
                <div className="kiosk-card-header">
                  <span className="kiosk-card-title">CABIN ENVIRONMENT</span>
                  <span className="kiosk-card-badge">SMART COP</span>
                </div>
                <div className="comfort-grid">
                  <button
                    type="button"
                    className={`comfort-btn ${snapshot.fanOn ? 'active' : ''}`}
                    onClick={onToggleFan}
                  >
                    <Fan size={15} className={snapshot.fanOn ? 'spin-slow' : ''} />
                    <div>
                      <strong>Ventilation</strong>
                      <span>{snapshot.fanOn ? 'Active' : 'Eco Mode'}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`comfort-btn ${snapshot.lightWarm ? 'warm' : 'active'}`}
                    onClick={onToggleWarmLight}
                  >
                    <Sparkles size={15} />
                    <div>
                      <strong>Cabin Light</strong>
                      <span>{snapshot.lightWarm ? 'Warm 3000K' : 'Crisp 5500K'}</span>
                    </div>
                  </button>
                </div>
              </section>

              <section className="kiosk-card status-spec">
                <div className="kiosk-card-header">
                  <span className="kiosk-card-title">LIFT SPECIFICATIONS</span>
                  <span className="kiosk-card-badge">NOMINAL</span>
                </div>
                <div className="spec-row">
                  <span>Drive Type</span>
                  <strong>Gearless Traction VFD</strong>
                </div>
                <div className="spec-row">
                  <span>Rated Capacity</span>
                  <strong>8 Persons · 640 kg</strong>
                </div>
                <div className="spec-row">
                  <span>Travel Stops</span>
                  <strong>G / 1F / 2F / 3F (12.6m)</strong>
                </div>
                <div className="spec-row">
                  <span>Safety Brakes</span>
                  <strong className="txt-ok">Interlocked &amp; OK</strong>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Bottom Smart Touch Action Bar (Replaces Metal <>, ><, Bell, Stop) */}
        <div className="kiosk-action-dock">
          <button type="button" className="k-act-btn" onClick={onOpenDoors} title="Open Doors">
            <DoorOpen size={17} />
            <span>Open</span>
          </button>
          <button type="button" className="k-act-btn" onClick={onCloseDoors} title="Close Doors">
            <DoorClosed size={17} />
            <span>Close</span>
          </button>
          <button
            type="button"
            className={`k-act-btn ${snapshot.doorHold ? 'active-sky' : ''}`}
            onClick={onToggleHold}
            title="Hold Doors Open"
          >
            <Lock size={16} />
            <span>Hold</span>
          </button>
          <button
            type="button"
            className={`k-act-btn ${snapshot.accessibleMode ? 'active-sky' : ''}`}
            onClick={onToggleAccessible}
            title="Accessibility Mode"
          >
            <Accessibility size={17} />
            <span>A11y</span>
          </button>
          <button
            type="button"
            className="k-act-btn sos"
            onClick={onTriggerIntercom}
            title="Emergency Security Intercom"
          >
            <PhoneCall size={16} />
            <span>Help</span>
          </button>
        </div>

        {/* Emergency Intercom Overlay */}
        {snapshot.intercomActive && (
          <div className="intercom-overlay">
            <div className="intercom-pulse-ring">
              <PhoneCall size={30} color="#fff" />
            </div>
            <h3>Campus Security Intercom</h3>
            <p>Lift safely held at {currentMeta.code}. Audio link active.</p>
            <div className="intercom-timer">
              {callMm}:{callSs}
            </div>
            <div className="wave-bars" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <button type="button" className="intercom-end-btn" onClick={onEndIntercom}>
              <PhoneOff size={16} /> End Call &amp; Resume Lift
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
