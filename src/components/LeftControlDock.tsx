import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  DoorClosed,
  DoorOpen,
  Lock,
  OctagonX,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import {
  ALGORITHM_INFO,
  AlgorithmId,
  FLOORS,
  FloorIndex,
  SCENARIO_INFO,
  ScenarioId,
  TelemetrySnapshot,
} from '../simulation/types';

interface LeftControlDockProps {
  snapshot: TelemetrySnapshot;
  hidden: boolean;
  onCarCall: (floor: FloorIndex) => void;
  onHallCall: (floor: FloorIndex, dir: 'UP' | 'DOWN') => void;
  onDoorOpen: () => void;
  onDoorClose: () => void;
  onDoorHold: () => void;
  onToggleOverload: () => void;
  onToggleEmergency: () => void;
  onAlgorithmChange: (algo: AlgorithmId) => void;
  onScenarioChange: (scenario: ScenarioId) => void;
  onSpeedChange: (speed: number) => void;
  onSpawnStudent: () => void;
  onReset: () => void;
}

const ALGOS: AlgorithmId[] = ['LOOK', 'SCAN', 'FCFS', 'SSTF'];
const FLOORS_TOP_DOWN = [...FLOORS].reverse();

export function LeftControlDock({
  snapshot,
  hidden,
  onCarCall,
  onHallCall,
  onDoorOpen,
  onDoorClose,
  onDoorHold,
  onToggleOverload,
  onToggleEmergency,
  onAlgorithmChange,
  onScenarioChange,
  onSpeedChange,
  onSpawnStudent,
  onReset,
}: LeftControlDockProps) {
  return (
    <aside className={`dock dock-left glass ${hidden ? 'hidden-left' : ''}`}>
      <div className="dock-scroll">
        {/* Car Operating Panel & Hall Calls */}
        <section className="section-card">
          <div className="section-header">
            <span className="section-title">Floor Panel &amp; Hall Calls</span>
            <span className="section-badge">4 FLOORS</span>
          </div>
          <div className="cop-grid">
            {FLOORS_TOP_DOWN.map((meta) => {
              const f = meta.index;
              const isCurrent = snapshot.nearestFloor === f;
              const carLit = snapshot.carCalls[f];
              const upLit = snapshot.hallUp[f];
              const downLit = snapshot.hallDown[f];
              const waitCount = snapshot.waitingCounts[f];

              return (
                <div key={f} className={`cop-row ${isCurrent ? 'current' : ''}`}>
                  <button
                    type="button"
                    className={`cop-btn ${carLit ? 'lit' : ''}`}
                    onClick={() => onCarCall(f)}
                    title={`Press cabin button for ${meta.name}`}
                  >
                    {meta.code}
                  </button>
                  <div className="cop-info">
                    <div className="cop-name">
                      <span className="cop-name-text">{meta.shortName}</span>
                      {waitCount > 0 && (
                        <span className="wait-pill" title={`${waitCount} waiting`}>
                          {waitCount}w
                        </span>
                      )}
                    </div>
                    <div className="cop-sub">{meta.subtitle}</div>
                  </div>
                  <div className="hall-btns">
                    <button
                      type="button"
                      className={`hall-btn up ${upLit ? 'lit' : ''}`}
                      disabled={f === 3}
                      onClick={() => onHallCall(f, 'UP')}
                      title={`Call UP at ${meta.code}`}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className={`hall-btn down ${downLit ? 'lit' : ''}`}
                      disabled={f === 0}
                      onClick={() => onHallCall(f, 'DOWN')}
                      title={`Call DOWN at ${meta.code}`}
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Doors & Safety Controls */}
        <section className="section-card">
          <div className="section-header">
            <span className="section-title">Doors &amp; Safety</span>
            <span className="section-badge">
              {snapshot.doorHold
                ? 'HELD'
                : snapshot.liftState === 'DOOR_OPENING'
                  ? 'OPENING'
                  : snapshot.liftState === 'DOOR_CLOSING'
                    ? 'CLOSING'
                    : snapshot.doorOpen > 0.85
                      ? 'OPEN'
                      : 'CLOSED'}
            </span>
          </div>
          <div className="door-grid">
            <button type="button" className="ctrl-btn" onClick={onDoorOpen} title="Open doors">
              <DoorOpen size={13} /> Open
            </button>
            <button type="button" className="ctrl-btn" onClick={onDoorClose} title="Close doors">
              <DoorClosed size={13} /> Close
            </button>
            <button
              type="button"
              className={`ctrl-btn ${snapshot.doorHold ? 'active-sky' : ''}`}
              onClick={onDoorHold}
              title="Hold doors open"
            >
              <Lock size={12} /> Hold
            </button>
          </div>
          <div className="safety-grid">
            <button
              type="button"
              className={`ctrl-btn ${snapshot.overloadForced ? 'active-amber' : ''}`}
              onClick={onToggleOverload}
              title="Simulate >640 kg overload alarm"
            >
              <AlertTriangle size={13} /> Overload
            </button>
            <button
              type="button"
              className={`ctrl-btn danger ${snapshot.emergencyStop ? 'active' : ''}`}
              onClick={onToggleEmergency}
              title="Engage or release emergency brake"
            >
              <OctagonX size={13} /> {snapshot.emergencyStop ? 'Reset Stop' : 'E-Stop'}
            </button>
          </div>
        </section>

        {/* Scheduling Algorithm Selector */}
        <section className="section-card">
          <div className="section-header">
            <span className="section-title">Dispatch Algorithm</span>
            <span className="section-badge">{snapshot.algorithm}</span>
          </div>
          <div className="seg-grid">
            {ALGOS.map((algo) => (
              <button
                key={algo}
                type="button"
                className={`seg-btn ${snapshot.algorithm === algo ? 'active' : ''}`}
                onClick={() => onAlgorithmChange(algo)}
              >
                {algo}
              </button>
            ))}
          </div>
          <p className="helper-note">{ALGORITHM_INFO[snapshot.algorithm].shortDesc}</p>
        </section>

        {/* Traffic Scenario & Speed */}
        <section className="section-card">
          <div className="section-header">
            <span className="section-title">College Traffic Mode</span>
            <span className="section-badge">{SCENARIO_INFO[snapshot.scenario].timeTag}</span>
          </div>
          <select
            className="scenario-select"
            value={snapshot.scenario}
            onChange={(e) => onScenarioChange(e.target.value as ScenarioId)}
            aria-label="Traffic Scenario"
          >
            {(Object.keys(SCENARIO_INFO) as ScenarioId[]).map((id) => (
              <option key={id} value={id}>
                {SCENARIO_INFO[id].label} ({SCENARIO_INFO[id].timeTag})
              </option>
            ))}
          </select>
          <p className="helper-note">{SCENARIO_INFO[snapshot.scenario].description}</p>

          <div className="speed-row">
            <span className="section-title" style={{ margin: 0 }}>
              Speed
            </span>
            <input
              type="range"
              min={0.5}
              max={3}
              step={0.25}
              value={snapshot.speed}
              onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            />
            <span className="section-badge" style={{ width: 32, textAlign: 'right' }}>
              {snapshot.speed.toFixed(1)}×
            </span>
          </div>
        </section>

        {/* Quick Actions */}
        <div className="safety-grid">
          <button type="button" className="ctrl-btn active-sky" onClick={onSpawnStudent}>
            <UserPlus size={13} /> Add Student
          </button>
          <button type="button" className="ctrl-btn" onClick={onReset}>
            <RotateCcw size={13} /> Reset Sim
          </button>
        </div>
      </div>
    </aside>
  );
}
