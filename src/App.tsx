import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Eye,
  MonitorSmartphone,
  Moon,
  PanelsTopLeft,
  Sun,
  Sunset,
} from 'lucide-react';
import { LiftKioskController, KioskSnapshot, ViewMode } from './simulation/kioskController';
import { FloorIndex, LightingMode } from './simulation/types';
import { CollegeLiftScene } from './three/CollegeLiftScene';
import { LiftTouchscreen } from './components/LiftTouchscreen';
import { SnowEffect } from './components/SnowEffect';

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<LiftKioskController | null>(null);
  const sceneRef = useRef<CollegeLiftScene | null>(null);

  if (!controllerRef.current) {
    controllerRef.current = new LiftKioskController();
  }

  const [snapshot, setSnapshot] = useState<KioskSnapshot>(() =>
    controllerRef.current!.getSnapshot()
  );
  const [viewMode, setViewMode] = useState<ViewMode>('SPLIT_3D');
  const [lightingMode, setLightingMode] = useState<LightingMode>('NIGHT');

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new CollegeLiftScene(container, {
      onFloorClick: (floor) => {
        controllerRef.current?.toggleFloor(floor);
        setSnapshot(controllerRef.current!.getSnapshot());
      },
      onCabinClick: () => {
        setViewMode('WIDE_3D');
        sceneRef.current?.setCameraPreset('CABIN');
      },
    });
    scene.setLightingMode('NIGHT');
    scene.setCameraPreset('HERO');
    sceneRef.current = scene;

    let rafId = 0;
    let lastTime = performance.now();
    let uiTimer = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const ctrl = controllerRef.current!;
      ctrl.step(dt);
      scene.update(ctrl.toSceneSnapshot(), dt);

      uiTimer += dt;
      if (uiTimer >= 0.05) {
        uiTimer = 0;
        setSnapshot(ctrl.getSnapshot());
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Keyboard shortcuts for direct floor tapping: G/0, 1, 2, 3
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();
      if (key === '0' || key === 'g') controllerRef.current?.toggleFloor(0);
      else if (key === '1') controllerRef.current?.toggleFloor(1);
      else if (key === '2') controllerRef.current?.toggleFloor(2);
      else if (key === '3') controllerRef.current?.toggleFloor(3);
      else return;
      setSnapshot(controllerRef.current!.getSnapshot());
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sync = () => {
    if (controllerRef.current) setSnapshot(controllerRef.current.getSnapshot());
  };

  const handleViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    if (mode === 'SPLIT_3D') {
      sceneRef.current?.setCameraPreset('HERO');
    } else if (mode === 'WIDE_3D') {
      sceneRef.current?.setCameraPreset('CUTAWAY');
    }
  };

  const handleMood = (mode: LightingMode) => {
    setLightingMode(mode);
    sceneRef.current?.setLightingMode(mode);
  };

  return (
    <div className={`stage-root ${viewMode === 'KIOSK_ONLY' ? 'kiosk-dark' : ''}`}>
      {/* Live 3D Architectural Backdrop (strictly driven by touchscreen!) */}
      <div
        ref={hostRef}
        className={`stage-3d ${viewMode === 'KIOSK_ONLY' ? 'dimmed' : ''}`}
      />

      {/* Ambient Falling Snow Background Layer */}
      <SnowEffect
        intensity={lightingMode === 'NIGHT' || viewMode === 'KIOSK_ONLY' ? 0.95 : 0.6}
        zIndex={12}
      />

      {/* Minimal Top Bar */}
      <header className="stage-topbar">
        <div className="stage-brand">
          <div className="brand-icon">
            <Building2 size={16} color="#fff" />
          </div>
          <div>
            <div className="brand-name">ApexLift Smart COP</div>
            <div className="brand-tag">In-Lift Touchscreen UI · 4 Floors</div>
          </div>
        </div>

        <div className="stage-controls">
          <div className="mode-pill-group">
            <button
              type="button"
              className={`mode-pill ${viewMode === 'SPLIT_3D' ? 'active' : ''}`}
              onClick={() => handleViewMode('SPLIT_3D')}
              title="3D Building + Touchscreen Panel"
            >
              <PanelsTopLeft size={13} /> 3D + Panel
            </button>
            <button
              type="button"
              className={`mode-pill ${viewMode === 'KIOSK_ONLY' ? 'active' : ''}`}
              onClick={() => handleViewMode('KIOSK_ONLY')}
              title="Full Touchscreen Focus Mode"
            >
              <MonitorSmartphone size={13} /> Kiosk Only
            </button>
            <button
              type="button"
              className={`mode-pill ${viewMode === 'WIDE_3D' ? 'active' : ''}`}
              onClick={() => handleViewMode('WIDE_3D')}
              title="Cutaway 3D View"
            >
              <Eye size={13} /> Cutaway
            </button>
          </div>

          <button
            type="button"
            className={`mood-icon-btn ${lightingMode === 'DAY' ? 'active' : ''}`}
            onClick={() => handleMood('DAY')}
            title="Daylight"
          >
            <Sun size={14} />
          </button>
          <button
            type="button"
            className={`mood-icon-btn ${lightingMode === 'GOLDEN' ? 'active' : ''}`}
            onClick={() => handleMood('GOLDEN')}
            title="Golden Hour"
          >
            <Sunset size={14} />
          </button>
          <button
            type="button"
            className={`mood-icon-btn ${lightingMode === 'NIGHT' ? 'active' : ''}`}
            onClick={() => handleMood('NIGHT')}
            title="Campus Night"
          >
            <Moon size={14} />
          </button>
        </div>
      </header>

      {/* Subtle 3D Hint */}
      {viewMode !== 'KIOSK_ONLY' && (
        <div className="scene-caption">
          <strong>Live 3D Sync</strong>
          <span>Tap a floor on the touchscreen (or click any floor in 3D) to operate the lift.</span>
        </div>
      )}

      {/* Hero Hardware-Framed In-Lift Smart Touchscreen */}
      <main className={`kiosk-stage-wrap ${viewMode}`}>
        <LiftTouchscreen
          snapshot={snapshot}
          onToggleFloor={(f: FloorIndex) => {
            controllerRef.current?.toggleFloor(f);
            sync();
          }}
          onSelectFromDirectory={(f: FloorIndex, roomLabel: string) => {
            controllerRef.current?.selectFloorFromDirectory(f, roomLabel);
            sync();
          }}
          onOpenDoors={() => {
            controllerRef.current?.openDoors();
            sync();
          }}
          onCloseDoors={() => {
            controllerRef.current?.closeDoors();
            sync();
          }}
          onToggleHold={() => {
            controllerRef.current?.toggleDoorHold();
            sync();
          }}
          onToggleFan={() => {
            controllerRef.current?.toggleFan();
            sync();
          }}
          onToggleWarmLight={() => {
            controllerRef.current?.toggleWarmLight();
            sync();
          }}
          onToggleAccessible={() => {
            controllerRef.current?.toggleAccessibleMode();
            sync();
          }}
          onToggleMute={() => {
            controllerRef.current?.toggleMute();
            sync();
          }}
          onAdjustLoad={(delta: number) => {
            controllerRef.current?.adjustSampleLoad(delta);
            sync();
          }}
          onTriggerIntercom={() => {
            controllerRef.current?.triggerIntercom();
            sync();
          }}
          onEndIntercom={() => {
            controllerRef.current?.endIntercom();
            sync();
          }}
        />
      </main>
    </div>
  );
}
