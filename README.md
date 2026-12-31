# ui-for-lift-operations

**ApexLift Smart COP** — a sleek, dark-glass touchscreen UI design for **4-floor college lift operations**, paired with a live-synced 3D campus elevator view.

## Features

- **In-Lift Smart Touchscreen Panel (COP)** replacing traditional physical push buttons:
  - Hero OLED readout (`G`, `1F`, `2F`, `3F`), direction arrow, live velocity, target floor, ETA, and ride state.
  - Real-time **Cabin Load** (`pax` / `kg`) and **Door Aperture** meters with overload warning.
  - Integrated **Live Shaft Track** (car + inverse counterweight) paired directly with wide tappable glass floor cards (`3F Library`, `2F AI & CS Lab`, `1F Classrooms`, `G Lobby`). Tap to select, tap again to cancel.
  - Bottom touch action dock: `Open`, `Close`, `Hold`, `A11y` (accessibility mode), and `Help` (Campus Security Intercom overlay).
- **Campus Room Directory Tab**: searchable room finder that dispatches the lift straight to the matching floor.
- **Lift Status Tab**: cabin temperature, air quality, power draw, regenerative energy mode, cable health, next service, ventilation & lighting toggles, and specifications.
- **Live 3D View Modes**: `3D + Panel`, `Kiosk Only`, and `Cutaway`, with `Day`, `Golden Hour`, and `Campus Night` lighting moods.
- **Keyboard shortcuts**: `G`/`0`, `1`, `2`, `3` to select floors directly.

## Tech Stack

- React 18 + TypeScript + Vite
- Three.js (3D architectural building, panoramic glass lift, cables, counterweight, traction sheave)
- Lucide React icons & Web Audio API arrival chimes

## Getting Started

```bash
npm install
npm run dev
```

To create a production build:

```bash
npm run build
```
