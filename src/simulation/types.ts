export type FloorIndex = 0 | 1 | 2 | 3;

export type AlgorithmId = 'LOOK' | 'SCAN' | 'FCFS' | 'SSTF';

export type ScenarioId = 'MANUAL' | 'MORNING_RUSH' | 'CLASS_BREAK' | 'DISPERSAL' | 'QUIET_HOURS';

export type LiftState =
  | 'IDLE'
  | 'MOVING_UP'
  | 'MOVING_DOWN'
  | 'DOOR_OPENING'
  | 'BOARDING'
  | 'DOOR_CLOSING'
  | 'OVERLOAD'
  | 'EMERGENCY_STOP';

export type Direction = 'UP' | 'DOWN' | 'NONE';

export type LightingMode = 'DAY' | 'GOLDEN' | 'NIGHT';

export type CameraPresetId = 'HERO' | 'CUTAWAY' | 'CABIN' | 'MACHINE' | 'TOP';

export interface FloorMeta {
  index: FloorIndex;
  code: string;
  name: string;
  shortName: string;
  subtitle: string;
  accent: string;
}

export const FLOOR_HEIGHT = 4.2;
export const NUM_FLOORS = 4;
export const MAX_CAPACITY = 8;
export const MAX_WEIGHT_KG = 640;

export const FLOORS: readonly FloorMeta[] = [
  {
    index: 0,
    code: 'G',
    name: 'Ground Lobby',
    shortName: 'Lobby',
    subtitle: 'Reception · Main Entrance · Help Desk',
    accent: '#10b981',
  },
  {
    index: 1,
    code: '1F',
    name: 'First Floor',
    shortName: 'Classrooms',
    subtitle: 'Smart Lecture Hall · Seminar Rooms',
    accent: '#f59e0b',
  },
  {
    index: 2,
    code: '2F',
    name: 'Second Floor',
    shortName: 'AI & CS Lab',
    subtitle: 'Workstations · Server Core · Robotics',
    accent: '#38bdf8',
  },
  {
    index: 3,
    code: '3F',
    name: 'Third Floor',
    shortName: 'Library',
    subtitle: 'Study Lounge · Books · Rooftop Access',
    accent: '#a78bfa',
  },
] as const;

export const ALGORITHM_INFO: Record<
  AlgorithmId,
  { label: string; shortDesc: string; pros: string; cons: string }
> = {
  LOOK: {
    label: 'LOOK',
    shortDesc: 'Sweeps in one direction and reverses at the farthest pending call.',
    pros: 'Minimal wasted travel & starvation-free.',
    cons: 'Slightly complex state tracking.',
  },
  SCAN: {
    label: 'SCAN',
    shortDesc: 'Sweeps all the way to G or 3F before reversing (classic elevator sweep).',
    pros: 'Predictable & fair for all floors.',
    cons: 'May travel empty to terminal floors.',
  },
  FCFS: {
    label: 'FCFS',
    shortDesc: 'Services floor requests strictly in arrival order (FIFO queue).',
    pros: 'Simple & strictly fair by request time.',
    cons: 'Causes inefficient zig-zag thrashing.',
  },
  SSTF: {
    label: 'SSTF',
    shortDesc: 'Always moves to the nearest pending floor call from current position.',
    pros: 'Low immediate seek distance.',
    cons: 'Can starve far floors under heavy load.',
  },
};

export const SCENARIO_INFO: Record<
  ScenarioId,
  { label: string; timeTag: string; description: string }
> = {
  MANUAL: {
    label: 'Manual Control',
    timeTag: 'FREE',
    description: 'Click floor buttons, hall calls, or spawn students manually.',
  },
  MORNING_RUSH: {
    label: 'Morning Rush',
    timeTag: '09:00',
    description: 'Heavy inflow from Ground Lobby to Classrooms, Lab & Library.',
  },
  CLASS_BREAK: {
    label: 'Class Break',
    timeTag: '11:15',
    description: 'Busy bidirectional traffic between every floor of the block.',
  },
  DISPERSAL: {
    label: 'Lunch / Exit',
    timeTag: '13:00',
    description: 'Strong downward outflow from 1F–3F back to Ground Lobby.',
  },
  QUIET_HOURS: {
    label: 'Exam Quiet',
    timeTag: '16:30',
    description: 'Light sporadic trips; lift returns idle to Ground lobby.',
  },
};

export type PassengerPhase = 'WAITING' | 'BOARDING' | 'RIDING' | 'EXITING' | 'DONE';

export interface Passenger {
  id: number;
  originFloor: FloorIndex;
  destFloor: FloorIndex;
  weightKg: number;
  shirtColor: string;
  pantsColor: string;
  backpackColor: string;
  skinTone: string;
  hairColor: string;
  hasBackpack: boolean;
  heightScale: number;
  phase: PassengerPhase;
  slotIndex: number;
  phaseProgress: number; // 0..1 for walking transitions
  spawnTime: number;
  boardTime: number | null;
  exitTime: number | null;
}

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  tone: 'info' | 'up' | 'down' | 'warn' | 'ok' | 'danger';
}

export interface TelemetrySnapshot {
  simTime: number;
  paused: boolean;
  speed: number;
  algorithm: AlgorithmId;
  scenario: ScenarioId;
  liftState: LiftState;
  direction: Direction;
  positionY: number;
  velocity: number;
  currentFloor: FloorIndex;
  nearestFloor: FloorIndex;
  targetFloor: FloorIndex | null;
  doorOpen: number; // 0 closed, 1 open
  doorHold: boolean;
  overloadActive: boolean;
  overloadForced: boolean;
  emergencyStop: boolean;
  carCalls: boolean[]; // [G, 1F, 2F, 3F]
  hallUp: boolean[];
  hallDown: boolean[];
  waitingCounts: number[];
  servedByFloor: number[];
  onboardCount: number;
  totalWeightKg: number;
  totalServed: number;
  totalTrips: number;
  floorsTraveled: number;
  avgWaitSec: number;
  throughputPerMin: number;
  energyKwh: number;
  passengers: Passenger[];
  fcfsQueue: FloorIndex[];
  logs: LogEntry[];
}
