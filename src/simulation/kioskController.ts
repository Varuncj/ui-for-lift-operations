import {
  FLOOR_HEIGHT,
  FLOORS,
  FloorIndex,
  MAX_CAPACITY,
  MAX_WEIGHT_KG,
  NUM_FLOORS,
} from './types';
import { elevatorAudio } from './audio';

export type KioskTab = 'PANEL' | 'DIRECTORY' | 'STATUS';
export type ViewMode = 'SPLIT_3D' | 'KIOSK_ONLY' | 'WIDE_3D';
export type LiftRidePhase =
  | 'READY'
  | 'MOVING_UP'
  | 'MOVING_DOWN'
  | 'DOOR_OPENING'
  | 'BOARDING'
  | 'DOOR_CLOSING'
  | 'EMERGENCY'
  | 'OVERLOAD';

export interface DirectoryItem {
  id: string;
  room: string;
  title: string;
  category: 'Lab' | 'Lecture' | 'Admin' | 'Study' | 'Amenity';
  floor: FloorIndex;
}

export const CAMPUS_DIRECTORY: readonly DirectoryItem[] = [
  { id: 'g-ent', room: 'G-01', title: 'Main Entrance & Security', category: 'Admin', floor: 0 },
  { id: 'g-rec', room: 'G-02', title: 'Student Reception & Help Desk', category: 'Admin', floor: 0 },
  { id: 'g-caf', room: 'G-04', title: 'Campus Coffee Kiosk & Lounge', category: 'Amenity', floor: 0 },
  { id: 'g-aud', room: 'G-10', title: 'Mini Auditorium Access', category: 'Lecture', floor: 0 },
  { id: '1-lh1', room: '101', title: 'Smart Lecture Hall A', category: 'Lecture', floor: 1 },
  { id: '1-lh2', room: '102', title: 'Smart Lecture Hall B', category: 'Lecture', floor: 1 },
  { id: '1-sem', room: '105', title: 'Department Seminar Room', category: 'Lecture', floor: 1 },
  { id: '1-fac', room: '108', title: 'Faculty Consultation Cabin', category: 'Admin', floor: 1 },
  { id: '2-ai', room: '201', title: 'AI & Machine Learning Lab', category: 'Lab', floor: 2 },
  { id: '2-cs', room: '203', title: 'Cloud & Systems Lab', category: 'Lab', floor: 2 },
  { id: '2-rob', room: '205', title: 'Robotics & IoT Workbench', category: 'Lab', floor: 2 },
  { id: '2-srv', room: '206', title: 'Campus Server & Data Core', category: 'Lab', floor: 2 },
  { id: '3-lib', room: '301', title: 'Central Reading Hall', category: 'Study', floor: 3 },
  { id: '3-dig', room: '302', title: 'Digital Archive & E-Library', category: 'Study', floor: 3 },
  { id: '3-pod', room: '304', title: 'Quiet Study Pods', category: 'Study', floor: 3 },
  { id: '3-ter', room: '308', title: 'Rooftop Terrace Access', category: 'Amenity', floor: 3 },
] as const;

export interface KioskSnapshot {
  phase: LiftRidePhase;
  direction: 'UP' | 'DOWN' | 'NONE';
  positionY: number;
  velocity: number;
  currentFloor: FloorIndex;
  nearestFloor: FloorIndex;
  nextStop: FloorIndex | null;
  selectedFloors: boolean[];
  doorOpen: number;
  doorHold: boolean;
  etaSeconds: number | null;
  occupancyPax: number;
  weightKg: number;
  overloadWarning: boolean;
  emergencyActive: boolean;
  intercomActive: boolean;
  intercomSeconds: number;
  fanOn: boolean;
  lightWarm: boolean;
  accessibleMode: boolean;
  muted: boolean;
  cabinTempC: number;
  powerKw: number;
  lastAnnouncement: string;
}

const MAX_SPEED = 2.9;
const ACCEL = 2.4;
const DOOR_SPEED = 0.92;
const DWELL_SEC = 3.2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class LiftKioskController {
  private phase: LiftRidePhase = 'READY';
  private direction: 'UP' | 'DOWN' | 'NONE' = 'NONE';
  private positionY = 0; // Ground floor ready
  private velocity = 0;
  private currentFloor: FloorIndex = 0;
  private nextStop: FloorIndex | null = null;
  private selectedFloors: boolean[] = [false, false, false, false];
  private sweepDir: 'UP' | 'DOWN' = 'UP';

  private doorOpen = 1; // Starts gracefully open at Ground Lobby ready for boarding
  private doorHold = false;
  private dwellTimer = 0;

  private occupancyPax = 2; // Realistic default riders inside cabin
  private weightKg = 138;
  private overloadWarning = false;
  private emergencyActive = false;
  private intercomActive = false;
  private intercomSeconds = 0;

  private fanOn = true;
  private lightWarm = false;
  private accessibleMode = false;
  private muted = false;
  private lastAnnouncement = 'Ground Lobby — Doors open. Tap a floor to travel.';
  private powerKw = 0.3;
  private cabinTempC = 22.4;

  public getSnapshot(): KioskSnapshot {
    const nearestFloor = clamp(Math.round(this.positionY / FLOOR_HEIGHT), 0, 3) as FloorIndex;
    let etaSeconds: number | null = null;
    if (this.nextStop !== null) {
      const dist = Math.abs(this.nextStop * FLOOR_HEIGHT - this.positionY);
      etaSeconds = Math.max(1, Math.ceil(dist / 2.2 + 0.6));
    }

    return {
      phase: this.phase,
      direction: this.direction,
      positionY: this.positionY,
      velocity: this.velocity,
      currentFloor: this.currentFloor,
      nearestFloor,
      nextStop: this.nextStop,
      selectedFloors: [...this.selectedFloors],
      doorOpen: this.doorOpen,
      doorHold: this.doorHold,
      etaSeconds,
      occupancyPax: this.occupancyPax,
      weightKg: this.weightKg,
      overloadWarning: this.overloadWarning,
      emergencyActive: this.emergencyActive,
      intercomActive: this.intercomActive,
      intercomSeconds: this.intercomSeconds,
      fanOn: this.fanOn,
      lightWarm: this.lightWarm,
      accessibleMode: this.accessibleMode,
      muted: this.muted,
      cabinTempC: this.cabinTempC,
      powerKw: this.powerKw,
      lastAnnouncement: this.lastAnnouncement,
    };
  }

  /**
   * Smart Touchscreen Tap:
   * - Tap an unselected floor -> selects it and dispatches lift.
   * - Tap a selected floor (not current target if already braking) -> cancels it!
   * - Tap current floor while closed/closing -> reopens doors cleanly.
   */
  public toggleFloor(floor: FloorIndex): void {
    if (this.emergencyActive) {
      this.lastAnnouncement = 'Emergency stop active. Release emergency call to resume.';
      return;
    }

    elevatorAudio.playButtonClick();
    const atThisFloor = Math.abs(this.positionY - floor * FLOOR_HEIGHT) < 0.08;

    if (atThisFloor && (this.phase === 'READY' || this.phase === 'DOOR_CLOSING' || this.phase === 'BOARDING')) {
      this.doorHold = false;
      this.phase = 'DOOR_OPENING';
      this.dwellTimer = DWELL_SEC;
      this.lastAnnouncement = `${FLOORS[floor].name} — Doors reopening.`;
      return;
    }

    // Cancel if already selected (smart touchscreen UX!)
    if (this.selectedFloors[floor]) {
      this.selectedFloors[floor] = false;
      this.lastAnnouncement = `${FLOORS[floor].code} (${FLOORS[floor].shortName}) selection cancelled.`;
      if (this.nextStop === floor) {
        this.nextStop = null;
        this.pickNextStop();
      }
      return;
    }

    this.selectedFloors[floor] = true;
    this.lastAnnouncement = `${FLOORS[floor].code} · ${FLOORS[floor].shortName} selected.`;

    if (this.phase === 'READY') {
      this.dwellTimer = 0.65;
      this.phase = 'DOOR_CLOSING';
    } else if (this.phase === 'BOARDING') {
      this.dwellTimer = Math.min(this.dwellTimer, 1.4);
    } else if (this.phase === 'MOVING_UP' || this.phase === 'MOVING_DOWN') {
      this.pickNextStop();
    }
  }

  /** Select a specific destination from the Campus Directory (never cancels accidentally). */
  public selectFloorFromDirectory(floor: FloorIndex, roomLabel: string): void {
    if (this.emergencyActive) return;
    elevatorAudio.playButtonClick();
    const atThisFloor = Math.abs(this.positionY - floor * FLOOR_HEIGHT) < 0.08;
    if (atThisFloor) {
      this.phase = 'DOOR_OPENING';
      this.dwellTimer = DWELL_SEC;
      this.lastAnnouncement = `Already at ${FLOORS[floor].code} for ${roomLabel}.`;
      return;
    }
    this.selectedFloors[floor] = true;
    this.lastAnnouncement = `Destination set: ${FLOORS[floor].code} (${roomLabel}).`;
    if (this.phase === 'READY') {
      this.phase = 'DOOR_CLOSING';
    } else if (this.phase === 'BOARDING') {
      this.dwellTimer = Math.min(this.dwellTimer, 1.2);
    }
  }

  public openDoors(): void {
    if (this.emergencyActive) return;
    elevatorAudio.playButtonClick();
    if (this.phase === 'MOVING_UP' || this.phase === 'MOVING_DOWN') {
      this.lastAnnouncement = 'Doors interlock engaged while lift is in motion.';
      return;
    }
    this.phase = 'DOOR_OPENING';
    this.dwellTimer = DWELL_SEC;
    this.lastAnnouncement = 'Doors opening.';
  }

  public closeDoors(): void {
    if (this.emergencyActive) return;
    elevatorAudio.playButtonClick();
    if (this.overloadWarning) {
      elevatorAudio.playOverloadBeep();
      this.lastAnnouncement = 'Overload warning — reduce weight to close doors.';
      return;
    }
    this.doorHold = false;
    if (this.phase === 'DOOR_OPENING' || this.phase === 'BOARDING' || this.phase === 'READY') {
      if (this.doorOpen > 0.02) {
        this.phase = 'DOOR_CLOSING';
        this.lastAnnouncement = 'Doors closing.';
      }
    }
  }

  public toggleDoorHold(): void {
    elevatorAudio.playButtonClick();
    this.doorHold = !this.doorHold;
    if (this.doorHold) {
      if (this.phase === 'DOOR_CLOSING' || this.phase === 'READY') {
        this.phase = 'DOOR_OPENING';
      }
      this.lastAnnouncement = 'Door hold enabled — doors will remain open.';
    } else {
      this.dwellTimer = 1.6;
      this.lastAnnouncement = 'Door hold released.';
    }
  }

  public toggleFan(): void {
    elevatorAudio.playButtonClick();
    this.fanOn = !this.fanOn;
    this.lastAnnouncement = this.fanOn ? 'Cabin ventilation turned ON.' : 'Cabin ventilation set to ECO.';
  }

  public toggleWarmLight(): void {
    elevatorAudio.playButtonClick();
    this.lightWarm = !this.lightWarm;
    this.lastAnnouncement = this.lightWarm ? 'Cabin lighting: Warm Comfort.' : 'Cabin lighting: Crisp Daylight.';
  }

  public toggleAccessibleMode(): void {
    elevatorAudio.playButtonClick();
    this.accessibleMode = !this.accessibleMode;
    this.lastAnnouncement = this.accessibleMode
      ? 'Accessibility mode ON — enlarged touch targets & extended door dwell.'
      : 'Standard display mode restored.';
  }

  public toggleMute(): void {
    this.muted = !this.muted;
    elevatorAudio.setMuted(this.muted);
    if (!this.muted) elevatorAudio.playButtonClick();
  }

  public adjustSampleLoad(deltaPax: number): void {
    elevatorAudio.playButtonClick();
    const next = clamp(this.occupancyPax + deltaPax, 0, MAX_CAPACITY + 1);
    this.occupancyPax = next;
    this.weightKg = next === 0 ? 0 : next * 69;
    this.overloadWarning = this.occupancyPax > MAX_CAPACITY || this.weightKg > MAX_WEIGHT_KG;
    if (this.overloadWarning) {
      elevatorAudio.playOverloadBeep();
      this.lastAnnouncement = 'Weight limit exceeded (640 kg max). Doors held open.';
      if (this.phase !== 'MOVING_UP' && this.phase !== 'MOVING_DOWN') {
        this.phase = 'OVERLOAD';
        this.doorOpen = 1;
      }
    } else if (this.phase === 'OVERLOAD') {
      this.phase = 'BOARDING';
      this.dwellTimer = 1.5;
      this.lastAnnouncement = 'Load normal — ready to depart.';
    }
  }

  public triggerIntercom(): void {
    elevatorAudio.playEmergencyAlarm();
    this.intercomActive = true;
    this.intercomSeconds = 0;
    this.emergencyActive = true;
    this.velocity = 0;
    this.phase = 'EMERGENCY';
    this.lastAnnouncement = 'Connecting to Campus Security Intercom… Lift safely held.';
  }

  public endIntercom(): void {
    elevatorAudio.playButtonClick();
    this.intercomActive = false;
    this.emergencyActive = false;
    this.intercomSeconds = 0;
    this.phase = this.doorOpen > 0.8 ? 'READY' : 'DOOR_OPENING';
    this.lastAnnouncement = 'Security call ended. Normal lift operation resumed.';
  }

  private getPending(): FloorIndex[] {
    const out: FloorIndex[] = [];
    for (let f = 0; f < NUM_FLOORS; f++) {
      if (this.selectedFloors[f]) out.push(f as FloorIndex);
    }
    return out;
  }

  private pickNextStop(): void {
    const pending = this.getPending();
    if (pending.length === 0) {
      this.nextStop = null;
      this.direction = 'NONE';
      this.velocity = 0;
      this.phase = 'READY';
      return;
    }

    const cur = this.positionY / FLOOR_HEIGHT;
    const above = pending.filter((f) => f > cur + 0.06).sort((a, b) => a - b);
    const below = pending.filter((f) => f < cur - 0.06).sort((a, b) => b - a);
    let chosen: FloorIndex | null = null;

    if (this.sweepDir === 'UP') {
      if (above.length > 0) chosen = above[0];
      else if (below.length > 0) {
        this.sweepDir = 'DOWN';
        chosen = below[0];
      }
    } else {
      if (below.length > 0) chosen = below[0];
      else if (above.length > 0) {
        this.sweepDir = 'UP';
        chosen = above[0];
      }
    }

    if (chosen === null) {
      const atHere = pending.find((f) => Math.abs(f - cur) <= 0.06);
      if (atHere !== undefined) {
        this.arriveAt(atHere);
      } else {
        this.phase = 'READY';
      }
      return;
    }

    this.nextStop = chosen;
    this.direction = chosen * FLOOR_HEIGHT > this.positionY ? 'UP' : 'DOWN';
    this.sweepDir = this.direction;
    this.phase = this.direction === 'UP' ? 'MOVING_UP' : 'MOVING_DOWN';
    this.lastAnnouncement = `Moving ${this.direction === 'UP' ? 'up' : 'down'} to ${FLOORS[chosen].code} · ${FLOORS[chosen].shortName}.`;
  }

  private arriveAt(floor: FloorIndex): void {
    this.currentFloor = floor;
    this.positionY = floor * FLOOR_HEIGHT;
    this.velocity = 0;
    this.selectedFloors[floor] = false;
    this.nextStop = null;
    this.phase = 'DOOR_OPENING';
    this.dwellTimer = this.accessibleMode ? 5.2 : DWELL_SEC;
    elevatorAudio.playArrivalChime(this.direction === 'DOWN');
    this.lastAnnouncement = `Arrived at ${FLOORS[floor].code} — ${FLOORS[floor].name}. Doors opening.`;
  }

  public step(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);

    if (this.intercomActive) {
      this.intercomSeconds += dt;
    }

    // Gentle cabin climate readout
    const targetTemp = this.fanOn ? 22.1 : 23.4;
    this.cabinTempC += (targetTemp - this.cabinTempC) * dt * 0.25;

    if (this.emergencyActive) {
      this.velocity = 0;
      this.powerKw = 0.2;
      return;
    }

    switch (this.phase) {
      case 'READY': {
        this.velocity = 0;
        this.powerKw = 0.35;
        if (this.getPending().length > 0) {
          this.phase = this.doorOpen > 0.04 ? 'DOOR_CLOSING' : 'MOVING_UP';
          if (this.phase === 'MOVING_UP') this.pickNextStop();
        }
        break;
      }

      case 'DOOR_OPENING': {
        this.powerKw = 0.65;
        this.doorOpen = clamp(this.doorOpen + DOOR_SPEED * dt, 0, 1);
        if (this.doorOpen >= 1) {
          this.doorOpen = 1;
          this.phase = this.overloadWarning ? 'OVERLOAD' : 'BOARDING';
        }
        break;
      }

      case 'BOARDING': {
        this.powerKw = 0.35;
        const pending = this.getPending();
        if (!this.doorHold && !this.overloadWarning) {
          if (pending.length > 0) {
            this.dwellTimer -= dt;
            if (this.dwellTimer <= 0) {
              this.phase = 'DOOR_CLOSING';
            }
          } else {
            // Gently return to READY (doors stay gracefully open while parked)
            this.direction = 'NONE';
            this.phase = 'READY';
          }
        }
        break;
      }

      case 'DOOR_CLOSING': {
        if (this.doorHold || this.overloadWarning) {
          this.phase = 'DOOR_OPENING';
          break;
        }
        this.powerKw = 0.7;
        this.doorOpen = clamp(this.doorOpen - DOOR_SPEED * dt, 0, 1);
        if (this.doorOpen <= 0) {
          this.doorOpen = 0;
          this.pickNextStop();
        }
        break;
      }

      case 'MOVING_UP':
      case 'MOVING_DOWN': {
        if (this.nextStop === null) {
          this.pickNextStop();
          break;
        }
        const targetY = this.nextStop * FLOOR_HEIGHT;
        const dist = targetY - this.positionY;
        const absDist = Math.abs(dist);
        const dirSign = Math.sign(dist) || 1;
        const brakingDist = (this.velocity * this.velocity) / (2 * ACCEL) + 0.06;

        if (absDist <= brakingDist) {
          const brakeSpeed = Math.max(0.28, Math.sqrt(Math.max(0, 2 * ACCEL * absDist)));
          this.velocity = Math.min(Math.abs(this.velocity), brakeSpeed) * dirSign;
        } else {
          this.velocity = clamp(this.velocity + ACCEL * dt * dirSign, -MAX_SPEED, MAX_SPEED);
        }

        this.positionY += this.velocity * dt;
        this.currentFloor = clamp(Math.round(this.positionY / FLOOR_HEIGHT), 0, 3) as FloorIndex;
        // Realistic traction power draw (regenerative braking lowers draw descending!)
        this.powerKw = dirSign > 0 ? 1.4 + Math.abs(this.velocity) * 0.9 : 0.65 + Math.abs(this.velocity) * 0.25;

        if (
          (dirSign > 0 && this.positionY >= targetY) ||
          (dirSign < 0 && this.positionY <= targetY) ||
          absDist < 0.025
        ) {
          this.arriveAt(this.nextStop);
        }
        break;
      }

      case 'OVERLOAD': {
        this.powerKw = 0.4;
        if (!this.overloadWarning) {
          this.phase = 'BOARDING';
          this.dwellTimer = 1.4;
        }
        break;
      }

      default:
        break;
    }
  }

  /** Helper so the existing 3D scene glides cleanly in sync with the kiosk touchscreen. */
  public toSceneSnapshot(): import('./types').TelemetrySnapshot {
    const waitingCounts = [0, 0, 0, 0];
    const liftState =
      this.phase === 'EMERGENCY'
        ? 'EMERGENCY_STOP'
        : this.phase === 'READY'
          ? 'IDLE'
          : this.phase;
    return {
      simTime: 0,
      paused: false,
      speed: 1,
      algorithm: 'LOOK',
      scenario: 'MANUAL',
      liftState,
      direction: this.direction,
      positionY: this.positionY,
      velocity: this.velocity,
      currentFloor: this.currentFloor,
      nearestFloor: clamp(Math.round(this.positionY / FLOOR_HEIGHT), 0, 3) as FloorIndex,
      targetFloor: this.nextStop,
      doorOpen: this.doorOpen,
      doorHold: this.doorHold,
      overloadActive: this.overloadWarning,
      overloadForced: false,
      emergencyStop: this.emergencyActive,
      carCalls: [...this.selectedFloors],
      hallUp: [false, false, false, false],
      hallDown: [false, false, false, false],
      waitingCounts,
      servedByFloor: [0, 0, 0, 0],
      onboardCount: this.occupancyPax,
      totalWeightKg: this.weightKg,
      totalServed: 0,
      totalTrips: 0,
      floorsTraveled: 0,
      avgWaitSec: 0,
      throughputPerMin: 0,
      energyKwh: 0,
      passengers: [],
      fcfsQueue: [],
      logs: [],
    };
  }
}
