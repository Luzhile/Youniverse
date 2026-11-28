export type ID = string;
export type Vec3 = [number, number, number];

export interface PlanetAppearance {
  seed: number;
  color: string;
  radius: number;
  particleCount: number;
  density: number; // 0.2 - 2.0: radial concentration (higher = denser core)
  dispersion: number; // 0.0 - 1.0: edge scatter / atmospheric halo
  spin: number; // rad/s
  tilt: number; // radians, axial tilt
  shape: 'sphere' | 'ellipsoid';
  ring: boolean;
  ringTilt: number; // radians
}

export interface Planet {
  id: ID;
  name: string;
  galaxyId: ID | null;
  position: Vec3;
  mass: number;
  captureRadius: number;
  appearance: PlanetAppearance;
  isExample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SatelliteKind = 'normal' | 'periodic' | 'composite';
export type TaskStatus = 'active' | 'in_progress' | 'completed' | 'dormant' | 'deferred';
export type TaskPlacement = 'satellite' | 'comet' | 'blackhole' | 'archive';

export interface Step {
  id: ID;
  title: string;
  order: number;
  status: 'pending' | 'completed' | 'skipped';
}

export interface RepeatRule {
  mode: 'fixed' | 'after_completion';
  interval: number;
  unit: 'day' | 'week' | 'month';
  nextDueAt: string;
  timezone: string;
  paused: boolean;
}

export interface OrbitParams {
  radius: number;
  inclination: number;
  phase: number;
  speed: number;
}

export interface Task {
  id: ID;
  title: string;
  planetId: ID | null;
  kind: SatelliteKind;
  status: TaskStatus;
  placement: TaskPlacement;
  orbit?: OrbitParams;
  cometPosition?: Vec3;
  cometVelocity?: Vec3;
  dueAt?: string;
  note?: string;
  repeat?: RepeatRule;
  steps?: Step[];
  isExample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SuggestionKind = 'cue' | 'new_task' | 'existing_task' | 'link';

export interface Suggestion {
  id: ID;
  kind: SuggestionKind;
  title: string;
  cue: string;
  reason: string;
  sourceTaskIds: ID[];
  targetPlanetId: ID;
  orbit: OrbitParams;
  state: 'potential' | 'condensing' | 'dispersing' | 'accepted' | 'rejected';
  createdAt: string;
}

export type NavPhase =
  | 'idle'
  | 'aligning'
  | 'accelerating'
  | 'cruising'
  | 'braking'
  | 'orbiting'
  | 'landing'
  | 'traversing'
  | 'arrived';

export interface Galaxy {
  id: ID;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskEventType =
  | 'completed'
  | 'reopened'
  | 'skipped'
  | 'paused'
  | 'resumed'
  | 'captured'
  | 'released'
  | 'step_completed'
  | 'step_skipped';

export interface TaskEvent {
  id: ID;
  taskId: ID;
  type: TaskEventType;
  timestamp: string;
  detail?: string;
}

export type EntityRef = { type: 'planet' | 'task'; id: ID };

export interface Wormhole {
  id: ID;
  from: EntityRef;
  to: EntityRef;
  reason?: string;
  source: 'manual' | 'ai';
  createdAt: string;
}

export interface Route {
  id: ID;
  name: string;
  nodes: EntityRef[];
  currentIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttentionRef {
  id: ID;
  taskId: ID;
  order: number;
  addedAt: string;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export interface UniverseBackupPayload {
  app: 'Youniverse';
  schemaVersion: number;
  exportedAt: string;
  galaxies: Galaxy[];
  planets: Planet[];
  tasks: Task[];
  taskEvents: TaskEvent[];
  wormholes?: Wormhole[];
  routes?: Route[];
  attentionRefs?: AttentionRef[];
  settings: {
    aiEnabled: boolean;
    reducedMotion: boolean;
    showLabels: boolean;
    showOrbits: boolean;
    rejectedTitles: string[];
  };
}

export interface Telemetry {
  fps: number;
  particleCount: number;
  navPhase: NavPhase;
  shipSpeed: number;
  cameraDistance: number;
}

export interface SpatialLabelData {
  id: string;
  type: 'planet' | 'satellite' | 'comet' | 'potential' | 'station' | 'blackhole';
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  opacity: number;
  visible: boolean;
  color: string;
  isSelected: boolean;
  isCaptureCandidate?: boolean;
}
