import * as THREE from 'three';

/**
 * Generates crisp procedural PBR-friendly CanvasTextures so every floor,
 * wall, brushed metal frame, whiteboard, LED indicator, and courtyard paving
 * looks rich and architectural without external image fetches.
 */

export function createTerrazzoTexture(base = '#e8edf2', accent1 = '#cbd5e1', accent2 = '#94a3b8'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile grid lines
  ctx.strokeStyle = 'rgba(100,116,139,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Terrazzo mineral flecks
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 1 + rand() * 3.8;
    ctx.fillStyle = rand() > 0.45 ? accent1 : accent2;
    ctx.globalAlpha = 0.25 + rand() * 0.4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodFloorTexture(base = '#9a6b43', stripe = '#825733'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 32;
  for (let row = 0; row < 512 / plankH; row++) {
    const y = row * plankH;
    const shade = (row % 3 === 0 ? 12 : row % 2 === 0 ? -8 : 3);
    ctx.fillStyle = shade > 0 ? `rgba(255,235,205,${shade / 200})` : `rgba(30,15,5,${-shade / 160})`;
    ctx.fillRect(0, y, 512, plankH);

    // Fine wood grain lines
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.28;
    for (let g = 0; g < 4; g++) {
      ctx.beginPath();
      const gy = y + 4 + g * 7;
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (g % 2 ? 2 : -2), 340, gy + (g % 2 ? -2 : 2), 512, gy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Plank seam
    ctx.strokeStyle = 'rgba(40,20,5,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();

    // Staggered vertical joint
    const jx = ((row * 173 + 90) % 440) + 32;
    ctx.beginPath();
    ctx.moveTo(jx, y);
    ctx.lineTo(jx, y + plankH);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLabTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#3b4b61' : '#334155';
      ctx.fillRect(c * 64 + 1, r * 64 + 1, 62, 62);
    }
  }
  ctx.strokeStyle = 'rgba(56,189,248,0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4d9df';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 109;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 2 + rand() * 8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(71,85,105,0.08)';
    ctx.fillRect(x, y, s, s);
  }
  ctx.strokeStyle = 'rgba(71,85,105,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 508, 252);
  ctx.strokeRect(2, 258, 508, 252);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlazaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const tint = (r * 7 + c * 13) % 5;
      const fills = ['#c7d2de', '#cfd8e3', '#becad8', '#d5dde7', '#c4cfd9'];
      ctx.fillStyle = fills[tint];
      ctx.fillRect(c * 64 + 2, r * 64 + 2, 60, 60);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrushedMetalTexture(base = '#94a3b8'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const a = (Math.sin(y * 1.9) * 0.5 + 0.5) * 0.08;
    ctx.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(15,23,42,${a})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorSignTexture(code: string, title: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 512, 140);

  // Left accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, 140);

  // Outer crisp border
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 136);

  // Floor code
  ctx.fillStyle = accent;
  ctx.font = 'bold 68px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 34, 72);

  // Divider line
  ctx.fillStyle = 'rgba(148,163,184,0.3)';
  ctx.fillRect(156, 28, 2, 84);

  // Floor title
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillText(title.toUpperCase(), 178, 56);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 20px "Inter", "Segoe UI", sans-serif';
  ctx.fillText('APEXLIFT CAMPUS BLOCK', 178, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWelcomeBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#0c1a30');
  grad.addColorStop(1, '#102d4c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 24px "Space Grotesk", sans-serif';
  ctx.fillText('WELCOME TO', 34, 58);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px "Space Grotesk", sans-serif';
  ctx.fillText('ENGINEERING BLOCK', 34, 108);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText('G: Lobby   1F: Classrooms', 34, 166);
  ctx.fillText('2F: AI Lab 3F: Library', 34, 202);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWhiteboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px "Space Grotesk", sans-serif';
  ctx.fillText('ELEVATOR SCHEDULING', 28, 44);

  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 18px "JetBrains Mono", monospace';
  ctx.fillText('LOOK  : min seek + no empty edge', 28, 92);
  ctx.fillStyle = '#d97706';
  ctx.fillText('SCAN  : sweep G <-> 3F full pass', 28, 128);
  ctx.fillStyle = '#7c3aed';
  ctx.fillText('FCFS  : strict FIFO arrival queue', 28, 164);
  ctx.fillStyle = '#059669';
  ctx.fillText('SSTF  : nearest pending floor', 28, 200);

  // Simple diagram arrow on right
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(455, 210);
  ctx.lineTo(455, 65);
  ctx.lineTo(440, 82);
  ctx.moveTo(455, 65);
  ctx.lineTo(470, 82);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DynamicLedDisplay {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor(width = 256, height = 112) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.update('G', 'NONE', 'IDLE');
  }

  public update(floorCode: string, dir: 'UP' | 'DOWN' | 'NONE', state: string): void {
    const key = `${floorCode}|${dir}|${state}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const { ctx, canvas } = this;
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle LED border
    let accent = '#38bdf8';
    if (state === 'EMERGENCY_STOP' || state === 'OVERLOAD') accent = '#f43f5e';
    else if (dir === 'DOWN') accent = '#f59e0b';
    else if (state === 'IDLE') accent = '#10b981';

    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // Arrow indicator
    ctx.fillStyle = accent;
    ctx.font = 'bold 54px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const arrow =
      state === 'EMERGENCY_STOP'
        ? '!'
        : state === 'OVERLOAD'
          ? '!'
          : dir === 'UP'
            ? '▲'
            : dir === 'DOWN'
              ? '▼'
              : '●';
    ctx.fillText(arrow, 24, canvas.height / 2 + 2);

    // Floor code
    ctx.textAlign = 'right';
    ctx.font = 'bold 68px "JetBrains Mono", monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(floorCode, canvas.width - 24, canvas.height / 2 + 3);

    this.texture.needsUpdate = true;
  }
}

export function createBuildingFacadeBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 1024, 160);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 146, 1024, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 64px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX ENGINEERING TOWER', 512, 66);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText('SMART 4-FLOOR VERTICAL TRANSPORT CORE', 512, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
