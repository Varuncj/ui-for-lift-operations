import {
  AlgorithmId,
  Direction,
  FLOOR_HEIGHT,
  FLOORS,
  FloorIndex,
  LiftState,
  LogEntry,
  MAX_CAPACITY,
  MAX_WEIGHT_KG,
  NUM_FLOORS,
  Passenger,
  ScenarioId,
  TelemetrySnapshot,
} from './types';
import { elevatorAudio } from './audio';

const SHIRT_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#e2e8f0',
  '#1e293b',
  '#14b8a6',
  '#6366f1',
];
const PANTS_COLORS = ['#1e293b', '#334155', '#3f3f46', '#1e3a5f', '#57534e', '#475569'];
const BACKPACK_COLORS = ['#0f172a', '#b91c1c', '#0369a1', '#15803d', '#a16207', '#6d28d9', '#374151'];
const SKIN_TONES = ['#f5d0b5', '#e0b08a', '#c68b59', '#9c6644', '#6f4229', '#f2c6a0'];
const HAIR_COLORS = ['#18181b', '#3b2416', '#5c3c24', '#09090b', '#78350f', '#27272a'];

const MAX_SPEED = 3.1; // m/s
const ACCEL = 2.6; // m/s^2
const DOOR_SPEED = 0.95; // full open in ~1.05s
const BOARD_DWELL_MIN = 0.9; // min open dwell
const IDLE_RETURN_DELAY = 9.0; // seconds before returning to ground in quiet hours

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatSimClock(simTime: number): string {
  const totalSec = Math.floor(simTime);
  const mm = Math.floor(totalSec / 60) % 60;
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export class ElevatorEngine {
  private simTime = 0;
  private paused = false;
  private speed = 1;
  private algorithm: AlgorithmId = 'LOOK';
  private scenario: ScenarioId = 'CLASS_BREAK';

  private liftState: LiftState = 'IDLE';
  private direction: Direction = 'NONE';
  private positionY = 0;
  private velocity = 0;
  private currentFloor: FloorIndex = 0;
  private targetFloor: FloorIndex | null = null;
  private doorOpen = 0;
  private doorHold = false;
  private dwellTimer = 0;
  private idleTimer = 0;

  private overloadForced = false;
  private overloadActive = false;
  private overloadBeepTimer = 0;
  private emergencyStop = false;
  private prevStateBeforeStop: LiftState = 'IDLE';

  private carCalls: boolean[] = [false, false, false, false];
  private hallUp: boolean[] = [false, false, false, false];
  private hallDown: boolean[] = [false, false, false, false];
  private fcfsQueue: FloorIndex[] = [];

  private passengers: Passenger[] = [];
  private nextPassengerId = 1;
  private nextLogId = 1;
  private logs: LogEntry[] = [];

  private servedByFloor: number[] = [0, 0, 0, 0];
  private totalServed = 0;
  private totalTrips = 0;
  private floorsTraveled = 0;
  private lastTravelFloorY = 0;
  private waitSamples: number[] = [];
  private energyKwh = 0;

  private spawnTimer = 1.4;
  private scanSweepDir: 'UP' | 'DOWN' = 'UP';
  private skipFloorUntilMove: FloorIndex | null = null;

  constructor() {
    this.addLog('System online · 4-floor traction lift ready (LOOK).', 'ok');
    // Seed initial lively campus activity right away
    this.spawnPassenger(0, 2);
    this.spawnPassenger(0, 3);
    this.spawnPassenger(2, 0);
    this.spawnPassenger(1, 3);
  }

  public addLog(text: string, tone: LogEntry['tone'] = 'info'): void {
    this.logs.unshift({
      id: this.nextLogId++,
      time: formatSimClock(this.simTime),
      text,
      tone,
    });
    if (this.logs.length > 26) {
      this.logs.length = 26;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public togglePause(): void {
    this.paused = !this.paused;
    this.addLog(this.paused ? 'Simulation paused.' : 'Simulation resumed.', 'info');
  }

  public setSpeed(speed: number): void {
    this.speed = clamp(speed, 0.25, 3);
  }

  public setAlgorithm(algo: AlgorithmId): void {
    if (this.algorithm === algo) return;
    this.algorithm = algo;
    elevatorAudio.playButtonClick();
    // Rebuild FCFS queue if switching to FCFS so active calls are never dropped
    if (algo === 'FCFS') {
      this.fcfsQueue = [];
      for (let f = 0; f < NUM_FLOORS; f++) {
        if (this.hasAnyCallAt(f as FloorIndex)) {
          this.fcfsQueue.push(f as FloorIndex);
        }
      }
    }
    this.addLog(`Scheduler switched to ${algo}.`, 'info');
    if (this.liftState === 'IDLE' || this.liftState === 'MOVING_UP' || this.liftState === 'MOVING_DOWN') {
      this.pickNextTarget(true);
    }
  }

  public setScenario(scenario: ScenarioId): void {
    this.scenario = scenario;
    this.spawnTimer = 1.1;
    elevatorAudio.playButtonClick();
    this.addLog(`Scenario set to ${scenario.replace('_', ' ')}.`, 'info');
  }

  public pressCarCall(floor: FloorIndex): void {
    if (this.emergencyStop) {
      this.addLog('Cannot dispatch: Emergency Stop active.', 'danger');
      return;
    }
    elevatorAudio.playButtonClick();
    this.carCalls[floor] = true;
    this.enqueueFcfs(floor);
    this.addLog(`Cabin call pressed for ${FLOORS[floor].code} (${FLOORS[floor].shortName}).`, 'info');

    if (
      Math.abs(this.positionY - floor * FLOOR_HEIGHT) < 0.05 &&
      (this.liftState === 'IDLE' || this.liftState === 'DOOR_CLOSING')
    ) {
      this.openDoorsAt(floor);
      return;
    }
    if (this.liftState === 'IDLE') {
      this.pickNextTarget();
    }
  }

  public pressHallCall(floor: FloorIndex, dir: 'UP' | 'DOWN', spawnStudent = true): void {
    if (this.emergencyStop) {
      this.addLog('Hall call ignored: Emergency Stop active.', 'danger');
      return;
    }
    elevatorAudio.playButtonClick();

    // Prevent impossible direction requests at terminals
    const effectiveDir: 'UP' | 'DOWN' =
      floor === 0 ? 'UP' : floor === 3 ? 'DOWN' : dir;

    if (effectiveDir === 'UP') this.hallUp[floor] = true;
    else this.hallDown[floor] = true;

    this.enqueueFcfs(floor);

    if (spawnStudent) {
      const destChoices: FloorIndex[] = [];
      for (let f = 0; f < NUM_FLOORS; f++) {
        if (effectiveDir === 'UP' && f > floor) destChoices.push(f as FloorIndex);
        if (effectiveDir === 'DOWN' && f < floor) destChoices.push(f as FloorIndex);
      }
      if (destChoices.length > 0) {
        this.spawnPassenger(floor, pick(destChoices), false);
      }
    }

    this.addLog(
      `Hall call ${effectiveDir === 'UP' ? '▲' : '▼'} at ${FLOORS[floor].code}.`,
      effectiveDir === 'UP' ? 'up' : 'down'
    );

    if (
      Math.abs(this.positionY - floor * FLOOR_HEIGHT) < 0.05 &&
      (this.liftState === 'IDLE' || this.liftState === 'DOOR_CLOSING')
    ) {
      this.openDoorsAt(floor);
      return;
    }
    if (this.liftState === 'IDLE') {
      this.pickNextTarget();
    }
  }

  public requestOpenDoor(): void {
    elevatorAudio.playButtonClick();
    if (this.emergencyStop) return;
    if (this.liftState === 'IDLE' || this.liftState === 'DOOR_CLOSING') {
      this.liftState = 'DOOR_OPENING';
      this.addLog('Doors reopening.', 'info');
    } else if (this.liftState === 'BOARDING') {
      this.dwellTimer = Math.max(this.dwellTimer, 1.8);
    }
  }

  public requestCloseDoor(): void {
    elevatorAudio.playButtonClick();
    if (this.emergencyStop || this.overloadActive) {
      if (this.overloadActive) {
        this.addLog('Doors cannot close while overloaded!', 'danger');
        elevatorAudio.playOverloadBeep();
      }
      return;
    }
    this.doorHold = false;
    if (this.liftState === 'BOARDING') {
      this.liftState = 'DOOR_CLOSING';
    }
  }

  public toggleDoorHold(): void {
    elevatorAudio.playButtonClick();
    this.doorHold = !this.doorHold;
    this.addLog(this.doorHold ? 'Door hold engaged.' : 'Door hold released.', this.doorHold ? 'warn' : 'info');
    if (this.doorHold && this.liftState === 'DOOR_CLOSING') {
      this.liftState = 'DOOR_OPENING';
    }
  }

  public toggleOverloadTest(): void {
    this.overloadForced = !this.overloadForced;
    // Note: intentionally allow fresh passengers waiting at this floor to keep hall call lit
    // only after we depart (handled by skipFloorUntilMove guard on DOOR_CLOSING)
    this.updateOverloadState();
    if (this.overloadForced) {
      elevatorAudio.playOverloadBeep();
      this.addLog('OVERLOAD test activated (> 640 kg limit).', 'danger');
      if (this.liftState === 'DOOR_CLOSING' || this.liftState === 'IDLE') {
        this.liftState = 'DOOR_OPENING';
      }
    } else {
      this.addLog('Overload test cleared.', 'ok');
      if (this.liftState === 'OVERLOAD') {
        this.liftState = 'BOARDING';
        this.dwellTimer = 0.6;
      }
    }
  }

  public toggleEmergencyStop(): void {
    this.emergencyStop = !this.emergencyStop;
    if (this.emergencyStop) {
      this.prevStateBeforeStop = this.liftState;
      this.liftState = 'EMERGENCY_STOP';
      this.velocity = 0;
      elevatorAudio.playEmergencyAlarm();
      this.addLog('EMERGENCY STOP engaged! Traction brake locked.', 'danger');
    } else {
      this.addLog('Emergency Stop released. Resuming operation.', 'ok');
      this.liftState =
        this.prevStateBeforeStop === 'MOVING_UP' || this.prevStateBeforeStop === 'MOVING_DOWN'
          ? 'IDLE'
          : this.prevStateBeforeStop;
      if (this.liftState === 'IDLE') {
        this.pickNextTarget();
      }
    }
  }

  public resetSimulation(): void {
    this.simTime = 0;
    this.liftState = 'IDLE';
    this.direction = 'NONE';
    this.positionY = 0;
    this.velocity = 0;
    this.currentFloor = 0;
    this.targetFloor = null;
    this.doorOpen = 0;
    this.doorHold = false;
    this.overloadForced = false;
    this.overloadActive = false;
    this.emergencyStop = false;
    this.carCalls = [false, false, false, false];
    this.hallUp = [false, false, false, false];
    this.hallDown = [false, false, false, false];
    this.fcfsQueue = [];
    this.passengers = [];
    this.servedByFloor = [0, 0, 0, 0];
    this.totalServed = 0;
    this.totalTrips = 0;
    this.floorsTraveled = 0;
    this.lastTravelFloorY = 0;
    this.waitSamples = [];
    this.energyKwh = 0;
    this.spawnTimer = 1.4;
    this.scanSweepDir = 'UP';
    this.skipFloorUntilMove = null;
    this.logs = [];
    this.addLog('Simulation reset to Ground Lobby.', 'ok');
    elevatorAudio.playButtonClick();
  }

  public spawnRandomStudent(): void {
    const origins: FloorIndex[] = [0, 1, 2, 3];
    const origin = pick(origins);
    const destChoices = origins.filter((f) => f !== origin);
    const dest = pick(destChoices);
    this.spawnPassenger(origin, dest, true);
  }

  public spawnPassenger(origin: FloorIndex, dest: FloorIndex, logIt = true): void {
    if (origin === dest) return;
    // Keep waiting queue per floor visually clean (max 6 visible waiting)
    const waitingAtOrigin = this.passengers.filter(
      (p) => p.originFloor === origin && p.phase === 'WAITING'
    );
    if (waitingAtOrigin.length >= 6) return;

    const usedSlots = new Set(waitingAtOrigin.map((p) => p.slotIndex));
    let slot = 0;
    while (usedSlots.has(slot) && slot < 6) slot++;

    const passenger: Passenger = {
      id: this.nextPassengerId++,
      originFloor: origin,
      destFloor: dest,
      weightKg: 58 + Math.floor(Math.random() * 24),
      shirtColor: pick(SHIRT_COLORS),
      pantsColor: pick(PANTS_COLORS),
      backpackColor: pick(BACKPACK_COLORS),
      skinTone: pick(SKIN_TONES),
      hairColor: pick(HAIR_COLORS),
      hasBackpack: Math.random() > 0.18,
      heightScale: 0.92 + Math.random() * 0.16,
      phase: 'WAITING',
      slotIndex: slot,
      phaseProgress: 0,
      spawnTime: this.simTime,
      boardTime: null,
      exitTime: null,
    };
    this.passengers.push(passenger);

    if (dest > origin) {
      this.hallUp[origin] = true;
    } else {
      this.hallDown[origin] = true;
    }
    this.enqueueFcfs(origin);

    if (logIt) {
      this.addLog(
        `Student queued at ${FLOORS[origin].code} → ${FLOORS[dest].code}.`,
        dest > origin ? 'up' : 'down'
      );
    }

    if (
      this.liftState === 'IDLE' &&
      !this.emergencyStop &&
      Math.abs(this.positionY - origin * FLOOR_HEIGHT) < 0.05
    ) {
      this.openDoorsAt(origin);
    }
  }

  private enqueueFcfs(floor: FloorIndex): void {
    if (!this.fcfsQueue.includes(floor)) {
      this.fcfsQueue.push(floor);
    }
  }

  private hasAnyCallAt(floor: FloorIndex): boolean {
    return this.carCalls[floor] || this.hallUp[floor] || this.hallDown[floor];
  }

  private getPendingFloors(): FloorIndex[] {
    const res: FloorIndex[] = [];
    for (let f = 0; f < NUM_FLOORS; f++) {
      if (this.hasAnyCallAt(f as FloorIndex)) res.push(f as FloorIndex);
    }
    return res;
  }

  private getOnboardPassengers(): Passenger[] {
    return this.passengers.filter((p) => p.phase === 'RIDING' || p.phase === 'BOARDING');
  }

  private getOnboardWeight(): number {
    return this.getOnboardPassengers().reduce((acc, p) => acc + p.weightKg, 0);
  }

  private updateOverloadState(): void {
    const onboard = this.getOnboardPassengers().length;
    const weight = this.getOnboardWeight();
    this.overloadActive = this.overloadForced || onboard > MAX_CAPACITY || weight > MAX_WEIGHT_KG;
  }

  private clearFloorCalls(floor: FloorIndex, arrivalDir: Direction): void {
    this.carCalls[floor] = false;
    // Clear hall call in service direction (or both if terminal / reversing / no opposite calls)
    const hasAbove = this.hasCallsAbove(floor);
    const hasBelow = this.hasCallsBelow(floor);
    if (arrivalDir === 'UP') {
      this.hallUp[floor] = false;
      if (!hasAbove) this.hallDown[floor] = false;
    } else if (arrivalDir === 'DOWN') {
      this.hallDown[floor] = false;
      if (!hasBelow) this.hallUp[floor] = false;
    } else {
      this.hallUp[floor] = false;
      this.hallDown[floor] = false;
    }
    this.fcfsQueue = this.fcfsQueue.filter((f) => f !== floor);
  }

  private hasCallsAbove(floor: FloorIndex): boolean {
    for (let f = floor + 1; f < NUM_FLOORS; f++) {
      if (this.hasAnyCallAt(f as FloorIndex)) return true;
    }
    return false;
  }

  private hasCallsBelow(floor: FloorIndex): boolean {
    for (let f = floor - 1; f >= 0; f--) {
      if (this.hasAnyCallAt(f as FloorIndex)) return true;
    }
    return false;
  }

  private pickNextTarget(reselect = false): void {
    const curFloorFloat = this.positionY / FLOOR_HEIGHT;
    const isFull = this.getOnboardPassengers().length >= MAX_CAPACITY;

    // Exclude the floor we just departed from (or left behind waiting students on)
    let pending = this.getPendingFloors().filter((f) => {
      if (this.skipFloorUntilMove !== null && f === this.skipFloorUntilMove) return false;
      if (reselect && Math.abs(f - curFloorFloat) <= 0.1) return false;
      if (isFull && !this.carCalls[f] && Math.abs(f - curFloorFloat) <= 0.1) return false;
      return true;
    });

    // Safety net: if car is full (or has riders) and pending got emptied, head to riders' destinations
    if (pending.length === 0) {
      const onboardDests = new Set<FloorIndex>();
      for (const p of this.passengers) {
        if ((p.phase === 'RIDING' || p.phase === 'BOARDING') && Math.abs(p.destFloor - curFloorFloat) > 0.1) {
          onboardDests.add(p.destFloor);
        }
      }
      if (onboardDests.size > 0) {
        pending = Array.from(onboardDests);
      }
    }

    // If only skipped floor remains and car is NOT full and nobody else needs dropping off, allow servicing it
    if (pending.length === 0 && !isFull && this.skipFloorUntilMove !== null) {
      this.skipFloorUntilMove = null;
      pending = this.getPendingFloors();
    }

    // If literally only currentFloor remains (e.g. a student spawned while doors just closed and car has room)
    if (pending.length === 0 && reselect && !isFull) {
      const hereOnly = this.getPendingFloors().filter((f) => Math.abs(f - curFloorFloat) <= 0.1);
      if (hereOnly.length > 0) {
        this.openDoorsAt(hereOnly[0]);
        return;
      }
    }

    if (pending.length === 0) {
      if (!reselect) {
        this.targetFloor = null;
        this.direction = 'NONE';
        this.liftState = 'IDLE';
      }
      return;
    }

    const nearest = Math.round(curFloorFloat) as FloorIndex;
    let chosen: FloorIndex | null = null;

    if (this.algorithm === 'FCFS') {
      this.fcfsQueue = this.fcfsQueue.filter((f) => pending.includes(f));
      chosen = this.fcfsQueue.length > 0 ? this.fcfsQueue[0] : pending[0];
    } else if (this.algorithm === 'SSTF') {
      let bestDist = Infinity;
      for (const f of pending) {
        const d = Math.abs(f - curFloorFloat);
        // Break equal-distance ties in the current sweep direction to avoid always snapping to Ground
        const tieBonus =
          (this.scanSweepDir === 'UP' && f > curFloorFloat) ||
          (this.scanSweepDir === 'DOWN' && f < curFloorFloat)
            ? -0.01
            : 0;
        if (d + tieBonus < bestDist) {
          bestDist = d + tieBonus;
          chosen = f;
        }
      }
    } else if (this.algorithm === 'LOOK') {
      const above = pending.filter((f) => f > curFloorFloat + 0.05).sort((a, b) => a - b);
      const below = pending.filter((f) => f < curFloorFloat - 0.05).sort((a, b) => b - a);
      const here = pending.filter((f) => Math.abs(f - curFloorFloat) <= 0.05);

      if (here.length > 0 && !reselect) {
        this.openDoorsAt(here[0]);
        return;
      }

      if (this.scanSweepDir === 'UP') {
        if (above.length > 0) chosen = above[0];
        else if (below.length > 0) {
          this.scanSweepDir = 'DOWN';
          chosen = below[0];
        }
      } else {
        if (below.length > 0) chosen = below[0];
        else if (above.length > 0) {
          this.scanSweepDir = 'UP';
          chosen = above[0];
        }
      }
    } else {
      // SCAN: sweeps toward terminal (3F or G) before reversing
      const above = pending.filter((f) => f > curFloorFloat + 0.05).sort((a, b) => a - b);
      const below = pending.filter((f) => f < curFloorFloat - 0.05).sort((a, b) => b - a);
      const here = pending.filter((f) => Math.abs(f - curFloorFloat) <= 0.05);

      if (here.length > 0 && !reselect) {
        this.openDoorsAt(here[0]);
        return;
      }

      if (this.scanSweepDir === 'UP') {
        if (above.length > 0) {
          chosen = above[0];
        } else if (nearest < 3 && pending.length > 0) {
          // Classic SCAN completes sweep to top terminal floor
          chosen = 3;
        } else if (below.length > 0) {
          this.scanSweepDir = 'DOWN';
          chosen = below[0];
        }
      } else {
        if (below.length > 0) {
          chosen = below[0];
        } else if (nearest > 0 && pending.length > 0) {
          // Classic SCAN completes sweep to bottom terminal floor
          chosen = 0;
        } else if (above.length > 0) {
          this.scanSweepDir = 'UP';
          chosen = above[0];
        }
      }
    }

    if (chosen === null) {
      this.targetFloor = null;
      this.direction = 'NONE';
      this.liftState = 'IDLE';
      return;
    }

    if (Math.abs(chosen * FLOOR_HEIGHT - this.positionY) < 0.05) {
      this.openDoorsAt(chosen);
      return;
    }

    const prevTarget = this.targetFloor;
    this.targetFloor = chosen;
    this.direction = chosen * FLOOR_HEIGHT > this.positionY ? 'UP' : 'DOWN';
    this.scanSweepDir = this.direction;
    this.liftState = this.direction === 'UP' ? 'MOVING_UP' : 'MOVING_DOWN';
    this.idleTimer = 0;

    // Once departing to a different floor, clear skip guard if moving away
    if (prevTarget !== chosen) {
      this.totalTrips++;
      this.addLog(
        `${this.algorithm} → ${FLOORS[chosen].code} (${this.direction === 'UP' ? '▲' : '▼'})`,
        this.direction === 'UP' ? 'up' : 'down'
      );
    }
  }

  private openDoorsAt(floor: FloorIndex): void {
    this.currentFloor = floor;
    this.skipFloorUntilMove = null;
    this.positionY = floor * FLOOR_HEIGHT;
    this.velocity = 0;
    this.targetFloor = null;
    this.liftState = 'DOOR_OPENING';
    this.dwellTimer = BOARD_DWELL_MIN;
    this.idleTimer = 0;

    const goingDown = this.direction === 'DOWN';
    elevatorAudio.playArrivalChime(goingDown);

    this.clearFloorCalls(floor, this.direction);
    this.addLog(`Arrived at ${FLOORS[floor].code} · Doors opening.`, 'ok');
  }

  private beginPassengerExchange(floor: FloorIndex): void {
    // 1. Exiting passengers leave cabin
    const exiting = this.passengers.filter(
      (p) => p.phase === 'RIDING' && p.destFloor === floor
    );
    exiting.forEach((p, idx) => {
      p.phase = 'EXITING';
      p.phaseProgress = 0;
      p.exitTime = this.simTime;
      p.slotIndex = idx;
      this.totalServed++;
      this.servedByFloor[floor]++;
    });

    // 2. Waiting passengers board cabin up to capacity
    const ridingCount = this.passengers.filter(
      (p) => p.phase === 'RIDING' || p.phase === 'BOARDING'
    ).length;
    const freeSeats = Math.max(0, MAX_CAPACITY - ridingCount);

    // Determine boarding direction preference if in LOOK/SCAN
    const waitingHere = this.passengers
      .filter((p) => p.phase === 'WAITING' && p.originFloor === floor)
      .sort((a, b) => a.spawnTime - b.spawnTime);

    let boarded = 0;
    const occupiedCabinSlots = new Set(
      this.passengers
        .filter((p) => p.phase === 'RIDING' || p.phase === 'BOARDING')
        .map((p) => p.slotIndex)
    );

    let leftBehind = false;
    for (const p of waitingHere) {
      if (boarded >= freeSeats) {
        // Re-press hall call so lift returns AFTER departing to drop off onboard passengers
        if (p.destFloor > floor) this.hallUp[floor] = true;
        else this.hallDown[floor] = true;
        this.enqueueFcfs(floor);
        leftBehind = true;
        continue;
      }

      let slot = 0;
      while (occupiedCabinSlots.has(slot) && slot < MAX_CAPACITY) slot++;
      occupiedCabinSlots.add(slot);

      p.phase = 'BOARDING';
      p.phaseProgress = 0;
      p.slotIndex = slot;
      p.boardTime = this.simTime;
      this.waitSamples.push(this.simTime - p.spawnTime);
      if (this.waitSamples.length > 60) this.waitSamples.shift();

      this.carCalls[p.destFloor] = true;
      this.enqueueFcfs(p.destFloor);
      boarded++;
    }

    // Re-compact remaining waiting slots cleanly
    const stillWaiting = this.passengers.filter(
      (p) => p.phase === 'WAITING' && p.originFloor === floor
    );
    stillWaiting.forEach((p, idx) => {
      p.slotIndex = idx;
    });

    // Prevent immediate reopen loop when students couldn't fit due to capacity
    if (leftBehind) {
      this.skipFloorUntilMove = floor;
    }

    if (exiting.length > 0 || boarded > 0) {
      this.dwellTimer = Math.max(this.dwellTimer, 1.35 + (exiting.length + boarded) * 0.14);
      this.addLog(
        `${FLOORS[floor].code}: ${exiting.length} exited, ${boarded} boarded${leftBehind ? ' (car full)' : ''}.`,
        'info'
      );
    }

    // Note: intentionally allow fresh passengers waiting at this floor to keep hall call lit
    // only after we depart (handled by skipFloorUntilMove guard on DOOR_CLOSING)
    this.updateOverloadState();
  }

  private updateScenarioSpawner(dt: number): void {
    if (this.scenario === 'MANUAL') return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const r = Math.random();
    if (this.scenario === 'MORNING_RUSH') {
      this.spawnTimer = 1.9 + Math.random() * 2.1;
      const origin: FloorIndex = r < 0.72 ? 0 : (pick([1, 2, 3]) as FloorIndex);
      const dest: FloorIndex =
        origin === 0
          ? (pick([1, 1, 2, 2, 2, 3]) as FloorIndex)
          : (pick(([0, 1, 2, 3] as FloorIndex[]).filter((f) => f !== origin)) as FloorIndex);
      this.spawnPassenger(origin, dest, false);
    } else if (this.scenario === 'CLASS_BREAK') {
      this.spawnTimer = 2.4 + Math.random() * 2.6;
      const origin = pick([0, 1, 2, 3] as FloorIndex[]);
      const dest = pick(([0, 1, 2, 3] as FloorIndex[]).filter((f) => f !== origin));
      this.spawnPassenger(origin, dest, false);
    } else if (this.scenario === 'DISPERSAL') {
      this.spawnTimer = 2.0 + Math.random() * 2.2;
      const origin: FloorIndex = r < 0.75 ? (pick([1, 2, 3]) as FloorIndex) : 0;
      const dest: FloorIndex =
        origin > 0
          ? r < 0.85
            ? 0
            : (pick(([0, 1, 2, 3] as FloorIndex[]).filter((f) => f !== origin)) as FloorIndex)
          : (pick([1, 2, 3]) as FloorIndex);
      this.spawnPassenger(origin, dest, false);
    } else {
      // QUIET_HOURS
      this.spawnTimer = 6.5 + Math.random() * 5.0;
      const origin = pick([0, 1, 2, 3] as FloorIndex[]);
      const dest = pick(([0, 1, 2, 3] as FloorIndex[]).filter((f) => f !== origin));
      this.spawnPassenger(origin, dest, false);
    }
  }

  private updatePassengers(dt: number): void {
    for (const p of this.passengers) {
      if (p.phase === 'BOARDING') {
        p.phaseProgress += dt * 1.15;
        if (p.phaseProgress >= 1) {
          p.phaseProgress = 1;
          p.phase = 'RIDING';
        }
      } else if (p.phase === 'EXITING') {
        p.phaseProgress += dt * 0.72;
        if (p.phaseProgress >= 1) {
          p.phaseProgress = 1;
          p.phase = 'DONE';
        }
      }
    }
    this.passengers = this.passengers.filter((p) => p.phase !== 'DONE');
  }

  public step(rawDt: number): void {
    if (this.paused) return;
    const dt = Math.min(rawDt, 0.05) * this.speed;
    this.simTime += dt;

    this.updateScenarioSpawner(dt);
    this.updatePassengers(dt);
    // Note: intentionally allow fresh passengers waiting at this floor to keep hall call lit
    // only after we depart (handled by skipFloorUntilMove guard on DOOR_CLOSING)
    this.updateOverloadState();

    if (this.emergencyStop) {
      this.velocity = 0;
      return;
    }

        const floorsPassed = Math.floor(Math.abs(this.positionY - this.lastTravelFloorY) / FLOOR_HEIGHT);
        if (floorsPassed >= 1) {
          this.floorsTraveled += floorsPassed;
          this.lastTravelFloorY +=
            Math.sign(this.positionY - this.lastTravelFloorY) * floorsPassed * FLOOR_HEIGHT;
        }
        // Clear skipFloorUntilMove once lift has genuinely moved away from that floor
        if (
          this.skipFloorUntilMove !== null &&
          Math.abs(this.positionY - this.skipFloorUntilMove * FLOOR_HEIGHT) > 1.2
        ) {
          this.skipFloorUntilMove = null;
        }

    switch (this.liftState) {
      case 'IDLE': {
        this.velocity = 0;
        const pending = this.getPendingFloors();
        if (pending.length > 0) {
          // Only reopen on current floor if we didn't just leave it behind while full
          if (
            this.hasAnyCallAt(this.currentFloor) &&
            this.skipFloorUntilMove !== this.currentFloor &&
            (this.carCalls[this.currentFloor] || this.getOnboardPassengers().length < MAX_CAPACITY)
          ) {
            this.openDoorsAt(this.currentFloor);
          } else {
            this.pickNextTarget();
          }
        } else {
          this.idleTimer += dt;
          if (this.idleTimer >= IDLE_RETURN_DELAY && this.currentFloor !== 0) {
            this.idleTimer = 0;
            this.carCalls[0] = true;
            this.enqueueFcfs(0);
            this.addLog('Energy-save return to Ground Lobby.', 'info');
            this.pickNextTarget();
          }
        }
        break;
      }

      case 'MOVING_UP':
      case 'MOVING_DOWN': {
        if (this.targetFloor === null) {
          this.pickNextTarget();
          break;
        }
        const targetY = this.targetFloor * FLOOR_HEIGHT;
        const dist = targetY - this.positionY;
        const absDist = Math.abs(dist);
        const dirSign = Math.sign(dist) || 1;

        // Calculate safe braking distance v^2 / (2a)
        const brakingDist = (this.velocity * this.velocity) / (2 * ACCEL) + 0.08;
        if (absDist <= brakingDist) {
          // Decelerate smoothly into floor level
          const targetSpeed = Math.max(0.32, Math.sqrt(Math.max(0, 2 * ACCEL * absDist)));
          this.velocity = Math.min(Math.abs(this.velocity), targetSpeed) * dirSign;
        } else {
          this.velocity = clamp(this.velocity + ACCEL * dt * dirSign, -MAX_SPEED, MAX_SPEED);
        }

        const prevY = this.positionY;
        this.positionY += this.velocity * dt;

        // Energy estimation (with counterweight balance credit!)
        const loadFactor = 0.35 + (this.getOnboardWeight() / MAX_WEIGHT_KG) * 0.65;
        const regenFactor = dirSign < 0 ? 0.45 : 1.0;
        this.energyKwh += Math.abs(this.positionY - prevY) * 0.0028 * loadFactor * regenFactor;

        this.currentFloor = clamp(Math.round(this.positionY / FLOOR_HEIGHT), 0, 3) as FloorIndex;

        // Check mid-flight opportunistic LOOK/SCAN pick-up if crossing a floor
        if (this.algorithm === 'LOOK' || this.algorithm === 'SCAN') {
          const isFullNow = this.getOnboardPassengers().length >= MAX_CAPACITY;
          for (let f = 0; f < NUM_FLOORS; f++) {
            if (f === this.targetFloor || f === this.skipFloorUntilMove) continue;
            const fy = f * FLOOR_HEIGHT;
            const crossed =
              (prevY < fy && this.positionY >= fy) || (prevY > fy && this.positionY <= fy);
            if (crossed) {
              const wantCar = this.carCalls[f];
              const wantHall = !isFullNow && (dirSign > 0 ? this.hallUp[f] : this.hallDown[f]);
              if (wantCar || wantHall) {
                this.targetFloor = f as FloorIndex;
                this.openDoorsAt(f as FloorIndex);
                return;
              }
            }
          }
        }

        // Arrived at target floor
        if ((dirSign > 0 && this.positionY >= targetY) || (dirSign < 0 && this.positionY <= targetY) || absDist < 0.025) {
          this.openDoorsAt(this.targetFloor);
        }
        break;
      }

      case 'DOOR_OPENING': {
        this.doorOpen = clamp(this.doorOpen + DOOR_SPEED * dt, 0, 1);
        if (this.doorOpen >= 1) {
          this.doorOpen = 1;
          this.liftState = 'BOARDING';
          this.beginPassengerExchange(this.currentFloor);
        }
        break;
      }

      case 'BOARDING': {
        if (this.overloadActive) {
          this.liftState = 'OVERLOAD';
          this.overloadBeepTimer = 0.2;
          break;
        }
        const activeWalkers = this.passengers.some(
          (p) => p.phase === 'BOARDING' || (p.phase === 'EXITING' && p.phaseProgress < 0.55)
        );
        if (!activeWalkers && !this.doorHold) {
          this.dwellTimer -= dt;
          if (this.dwellTimer <= 0) {
            this.liftState = 'DOOR_CLOSING';
          }
        }
        break;
      }

      case 'OVERLOAD': {
        this.overloadBeepTimer -= dt;
        if (this.overloadBeepTimer <= 0) {
          elevatorAudio.playOverloadBeep();
          this.overloadBeepTimer = 1.6;
        }
        if (!this.overloadActive) {
          this.liftState = 'BOARDING';
          this.dwellTimer = 0.5;
        }
        break;
      }

      case 'DOOR_CLOSING': {
        if (this.overloadActive || this.doorHold) {
          this.liftState = 'DOOR_OPENING';
          break;
        }
        this.doorOpen = clamp(this.doorOpen - DOOR_SPEED * dt, 0, 1);
        if (this.doorOpen <= 0) {
          this.doorOpen = 0;
          // Prefer departing to another pending floor rather than reopening the doors we just closed!
          this.skipFloorUntilMove = this.currentFloor;
          this.pickNextTarget(true);
        }
        break;
      }

      default:
        break;
    }
  }

  public getSnapshot(): TelemetrySnapshot {
    const waitingCounts = [0, 0, 0, 0];
    for (const p of this.passengers) {
      if (p.phase === 'WAITING') waitingCounts[p.originFloor]++;
    }

    const avgWaitSec =
      this.waitSamples.length > 0
        ? this.waitSamples.reduce((a, b) => a + b, 0) / this.waitSamples.length
        : 0;

    const throughputPerMin =
      this.simTime > 5 ? (this.totalServed / this.simTime) * 60 : 0;

    const nearestFloor = clamp(Math.round(this.positionY / FLOOR_HEIGHT), 0, 3) as FloorIndex;

    return {
      simTime: this.simTime,
      paused: this.paused,
      speed: this.speed,
      algorithm: this.algorithm,
      scenario: this.scenario,
      liftState: this.liftState,
      direction: this.direction,
      positionY: this.positionY,
      velocity: this.velocity,
      currentFloor: this.currentFloor,
      nearestFloor,
      targetFloor: this.targetFloor,
      doorOpen: this.doorOpen,
      doorHold: this.doorHold,
      overloadActive: this.overloadActive,
      overloadForced: this.overloadForced,
      emergencyStop: this.emergencyStop,
      carCalls: [...this.carCalls],
      hallUp: [...this.hallUp],
      hallDown: [...this.hallDown],
      waitingCounts,
      servedByFloor: [...this.servedByFloor],
      onboardCount: this.getOnboardPassengers().length,
      totalWeightKg: this.getOnboardWeight(),
      totalServed: this.totalServed,
      totalTrips: this.totalTrips,
      floorsTraveled: this.floorsTraveled,
      avgWaitSec,
      throughputPerMin,
      energyKwh: this.energyKwh,
      passengers: this.passengers.map((p) => ({ ...p })),
      fcfsQueue: [...this.fcfsQueue],
      logs: this.logs,
    };
  }
}
