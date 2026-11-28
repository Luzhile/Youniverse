import { create } from 'zustand';
import { fuiAudio } from '../core/audio/fuiAudio';
import { HeuristicAIProvider } from '../ai/heuristicProvider';
import { AIProvider, AIProviderConfig, validateAndSanitizeSuggestions } from '../ai/provider';
import { findFreePlanetPosition } from '../core/physics/LayoutConstraint';
import { applyUniverseBackup } from '../data/backup';
import { bootstrapUniverse, PersistResult, universeRepo } from '../data/repository';
import {
  AttentionRef,
  EntityRef,
  Galaxy,
  ID,
  Planet,
  PlanetAppearance,
  RepeatRule,
  Route,
  SatelliteKind,
  SpatialLabelData,
  Suggestion,
  Task,
  TaskEvent,
  TaskEventType,
  Telemetry,
  UniverseBackupPayload,
  Vec3,
  Wormhole,
} from '../data/types';
import { computeNextOccurrence, evaluatePeriodicActivations } from '../features/periodicRules';

export type SelectionRef =
  | { type: 'planet'; id: ID }
  | { type: 'satellite'; id: ID }
  | { type: 'comet'; id: ID }
  | { type: 'potential'; id: ID }
  | { type: 'station'; id: ID }
  | { type: 'blackhole'; id: ID }
  | null;

export type P1Tab = 'station' | 'blackhole' | 'route';

export type ActiveSurface =
  | 'none'
  | 'context_index'
  | 'task_editor'
  | 'atelier'
  | 'routes'
  | 'observatory'
  | 'blackhole'
  | 'compass'
  | 'search'
  | 'backup'
  | 'ai_settings';

export type PlanetDeleteMode = 'transfer' | 'release' | 'delete';

interface UndoRecord {
  label: string;
  restore: () => void;
}

interface UniverseState {
  hydrated: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;

  galaxies: Galaxy[];
  planets: Planet[];
  tasks: Task[];
  taskEvents: TaskEvent[];
  wormholes: Wormhole[];
  routes: Route[];
  attentionRefs: AttentionRef[];
  suggestions: Suggestion[];
  selection: SelectionRef;

  p1DrawerOpen: boolean;
  p1Tab: P1Tab;

  // UI 2.0 Mutually-Exclusive Scene Surface State Machine (Scene-based UI)
  activeSurface: ActiveSurface;
  editingTaskId: ID | null;
  atelierPlanetId: ID | null;
  activeRouteId: ID | null;
  scanEchoIds: ID[];
  blackHolePulseNonce: number;
  openSurface: (
    surface: ActiveSurface,
    opts?: { taskId?: ID; planetId?: ID; p1Tab?: P1Tab }
  ) => void;
  closeSurface: () => void;
  triggerScanEcho: (ids: ID[]) => void;
  startRoute: (routeId: ID) => void;
  advanceRoute: () => void;
  skipRouteNode: () => void;
  stopRoute: () => void;
  startAttentionRoute: () => void;
  reorderAttentionRef: (refId: ID, dir: 'up' | 'down') => void;

  // Layout edit mode & galaxy filter (PRD §5)
  editLayoutMode: boolean;
  activeGalaxyFilter: ID | 'all' | 'standalone';

  // AI settings & runtime state (PRD §7)
  aiEnabled: boolean;
  aiLoading: boolean;
  aiError: string | null;
  aiConfig: AIProviderConfig;
  rejectedTitles: string[];

  // UI & Prototype controls
  reducedMotion: boolean;
  showLabels: boolean;
  showOrbits: boolean;
  showDevTelemetry: boolean;
  inspectorOpen: boolean;
  searchOpen: boolean;
  backupOpen: boolean;
  telemetry: Telemetry;
  spatialLabels: SpatialLabelData[];
  lastUndo: UndoRecord | null;
  undoStack: UndoRecord[];
  toastMessage: string | null;
  searchHighlightIds: string[];
  observationMomentDismissed: boolean;
  setSearchHighlightIds: (ids: string[]) => void;
  dismissObservationMoment: () => void;

  navRequest: { target: SelectionRef; instant: boolean; nonce: number } | null;

  // Bootstrap & Persistence
  hydrateFromDB: () => Promise<void>;
  restoreFromBackup: (payload: UniverseBackupPayload) => Promise<void>;
  clearAllUniverse: () => Promise<void>;

  // Navigation & Selection
  selectEntity: (ref: SelectionRef, navigate?: boolean) => void;
  requestNavigate: (ref: SelectionRef, instant?: boolean) => void;
  setEditLayoutMode: (v: boolean) => void;
  setActiveGalaxyFilter: (f: ID | 'all' | 'standalone') => void;

  // Galaxy CRUD
  createGalaxy: (name: string) => void;
  deleteGalaxy: (galaxyId: ID) => void;

  // Planet CRUD & Layout
  updatePlanetAppearance: (planetId: ID, patch: Partial<PlanetAppearance>) => void;
  renamePlanet: (planetId: ID, name: string) => void;
  assignPlanetGalaxy: (planetId: ID, galaxyId: ID | null) => void;
  movePlanetPosition: (planetId: ID, position: Vec3, persist?: boolean) => void;
  createPlanet: (name: string, galaxyId?: ID | null, appearancePatch?: Partial<PlanetAppearance> | string) => Planet;
  deletePlanet: (planetId: ID, mode: PlanetDeleteMode, transferPlanetId?: ID) => void;

  // Comets & Satellites (PRD §6 & §8)
  launchComet: (title: string) => Task;
  captureCometToPlanet: (taskId: ID, planetId: ID) => void;
  releaseSatelliteToComet: (taskId: ID) => void;
  addSatelliteTask: (planetId: ID, title: string, kind: SatelliteKind) => void;
  updateTaskMeta: (taskId: ID, patch: { title?: string; note?: string; dueAt?: string }) => void;
  deleteTask: (taskId: ID) => void;
  convertSatelliteKind: (taskId: ID, nextKind: SatelliteKind) => void;
  toggleTaskComplete: (taskId: ID) => void;

  // Periodic Satellite Rules (PRD §6.2 & A05)
  skipPeriodicOnce: (taskId: ID) => void;
  togglePeriodicPause: (taskId: ID) => void;
  updateRepeatRule: (taskId: ID, patch: Partial<RepeatRule>) => void;
  checkPeriodicActivations: (simulatedDate?: Date) => number;

  // Composite Satellite Steps (PRD §6.3 & A06)
  cycleCompositeStep: (taskId: ID, stepId: ID, action: 'complete' | 'skip' | 'reset') => void;
  addCompositeStep: (taskId: ID, title: string) => void;
  moveCompositeStep: (taskId: ID, stepId: ID, direction: 'up' | 'down') => void;
  removeCompositeStep: (taskId: ID, stepId: ID) => void;

  // AI actions
  setAiEnabled: (enabled: boolean) => void;
  updateAiConfig: (patch: Partial<AIProviderConfig>) => void;
  triggerAiAssociation: (planetId: ID, focusTaskId?: ID) => Promise<void>;
  acceptSuggestion: (suggestionId: ID, editedTitle?: string) => void;
  finalizeCondensedSuggestion: (suggestionId: ID) => void;
  rejectSuggestion: (suggestionId: ID) => void;
  removeSuggestion: (suggestionId: ID) => void;
  clearRejectedMemory: () => void;

  // P1: Space Station Attention Set, Black Hole, Routes (PRD §9 & §10, A11 & A12)
  setP1DrawerOpen: (open: boolean, tab?: P1Tab) => void;
  deferTaskToBlackHole: (taskId: ID) => void;
  restoreTaskFromBlackHole: (taskId: ID, targetPlanetId?: ID | null) => void;
  addAttentionRef: (taskId: ID) => void;
  removeAttentionRef: (refId: ID) => void;
  clearAttentionRefs: () => void;
  createRoute: (name: string, nodes: EntityRef[]) => void;
  deleteRoute: (id: ID) => void;
  setRouteIndex: (routeId: ID, index: number) => void;
  reorderRouteNode: (routeId: ID, index: number, dir: 'up' | 'down') => void;

  // Misc UI actions
  setReducedMotion: (v: boolean) => void;
  setShowLabels: (v: boolean) => void;
  setShowOrbits: (v: boolean) => void;
  setShowDevTelemetry: (v: boolean) => void;
  setInspectorOpen: (v: boolean) => void;
  setSearchOpen: (v: boolean) => void;
  setBackupOpen: (v: boolean) => void;
  setTelemetry: (t: Telemetry) => void;
  setSpatialLabels: (labels: SpatialLabelData[]) => void;
  undoLast: () => void;
  showToast: (msg: string) => void;
}

const aiProvider: AIProvider = new HeuristicAIProvider();
let activeAiAbort: AbortController | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let appearancePersistTimer: ReturnType<typeof setTimeout> | null = null;
const passiveAiTriggeredPlanets = new Set<string>();

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeEvent(taskId: ID, type: TaskEventType, detail?: string): TaskEvent {
  return {
    id: uid('evt'),
    taskId,
    type,
    timestamp: new Date().toISOString(),
    detail,
  };
}

const PALETTE = ['#B8D8C3', '#9BB9EB', '#C8B0E5', '#DEC49C'];

export const useUniverseStore = create<UniverseState>((set, get) => {
  const trackPersist = async (promise: Promise<PersistResult>) => {
    set({ saveStatus: 'saving', saveError: null });
    const res = await promise;
    if (res.ok) {
      set({ saveStatus: 'saved', saveError: null });
    } else {
      set({ saveStatus: 'error', saveError: res.error });
      get().showToast(`本地保存失败：${res.error}`);
    }
  };

  return {
    hydrated: false,
    saveStatus: 'idle',
    saveError: null,

    galaxies: [],
    planets: [],
    tasks: [],
    taskEvents: [],
    wormholes: [],
    routes: [],
    attentionRefs: [],
    suggestions: [],
    selection: null,

    p1DrawerOpen: false,
    p1Tab: 'station',
    activeSurface: 'none',
    editingTaskId: null,
    atelierPlanetId: null,
    activeRouteId: null,
    scanEchoIds: [],
    blackHolePulseNonce: 0,

    openSurface: (surface, opts) =>
      set((s) => ({
        activeSurface: surface,
        editingTaskId: surface === 'task_editor' ? (opts?.taskId ?? s.editingTaskId) : null,
        atelierPlanetId: surface === 'atelier' ? (opts?.planetId ?? s.atelierPlanetId) : null,
        p1Tab: opts?.p1Tab ?? s.p1Tab,
        p1DrawerOpen: surface === 'observatory',
        searchOpen: surface === 'search',
        backupOpen: surface === 'backup',
        inspectorOpen: false,
      })),

    closeSurface: () =>
      set({
        activeSurface: 'none',
        editingTaskId: null,
        atelierPlanetId: null,
        p1DrawerOpen: false,
        searchOpen: false,
        backupOpen: false,
        inspectorOpen: false,
      }),

    triggerScanEcho: (ids) => {
      set({ scanEchoIds: ids });
      setTimeout(() => {
        set((s) => (s.scanEchoIds === ids ? { scanEchoIds: [] } : s));
      }, 3600);
    },

    startRoute: (routeId) => {
      const route = get().routes.find((r) => r.id === routeId);
      if (!route || route.nodes.length === 0) return;
      const idx = Math.min(route.currentIndex, route.nodes.length - 1);
      const node = route.nodes[idx];
      set({ activeRouteId: routeId, activeSurface: 'none', p1DrawerOpen: false });
      get().selectEntity({ type: node.type === 'planet' ? 'planet' : 'satellite', id: node.id }, true);
      get().showToast(`已启动巡航航线「${route.name}」（可随时跳过或中断）`);
    },

    advanceRoute: () => {
      const { activeRouteId, routes } = get();
      if (!activeRouteId) return;
      const route = routes.find((r) => r.id === activeRouteId);
      if (!route) {
        set({ activeRouteId: null });
        return;
      }
      const nextIdx = route.currentIndex + 1;
      if (nextIdx >= route.nodes.length) {
        set({ activeRouteId: null });
        get().showToast(`巡航航线「${route.name}」已抵达终点`);
        return;
      }
      get().setRouteIndex(route.id, nextIdx);
    },

    skipRouteNode: () => {
      get().advanceRoute();
    },

    stopRoute: () => {
      set({ activeRouteId: null });
      get().showToast('已结束当前巡航');
    },

    startAttentionRoute: () => {
      const refs = get().attentionRefs;
      if (refs.length === 0) return;
      const nodes: EntityRef[] = refs.map((r) => ({ type: 'task', id: r.taskId }));
      const existing = get().routes.find((r) => r.id === 'route-observatory-focus');
      const now = new Date().toISOString();
      const route: Route = {
        id: 'route-observatory-focus',
        name: '观测馆关注巡航',
        nodes,
        currentIndex: 0,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      set((s) => ({
        routes: existing
          ? s.routes.map((r) => (r.id === route.id ? route : r))
          : [...s.routes, route],
      }));
      void trackPersist(universeRepo.saveRoute(route));
      get().startRoute(route.id);
    },

    reorderAttentionRef: (refId, dir) => {
      const list = [...get().attentionRefs];
      const idx = list.findIndex((r) => r.id === refId);
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swap < 0 || swap >= list.length) return;
      [list[idx], list[swap]] = [list[swap], list[idx]];
      const normalized = list.map((r, i) => ({ ...r, order: i }));
      set({ attentionRefs: normalized });
      normalized.forEach((r) => void trackPersist(universeRepo.saveAttentionRef(r)));
    },

    editLayoutMode: false,
    activeGalaxyFilter: 'all',

    aiEnabled: true,
    aiLoading: false,
    aiError: null,
    aiConfig: {
      mode: 'heuristic',
      endpointUrl: '',
      modelName: 'local-heuristic-v1',
      apiKey: '',
    },
    rejectedTitles: [],

    reducedMotion: false,
    showLabels: true,
    showOrbits: false,
    showDevTelemetry: false,
    inspectorOpen: false,
    searchOpen: false,
    backupOpen: false,
    telemetry: {
      fps: 60,
      particleCount: 0,
      navPhase: 'idle',
      shipSpeed: 0,
      cameraDistance: 58,
    },
    spatialLabels: [],
    lastUndo: null,
    undoStack: [],
    toastMessage: null,
    searchHighlightIds: [],
    observationMomentDismissed: false,
    setSearchHighlightIds: (ids) => set({ searchHighlightIds: ids }),
    dismissObservationMoment: () => set({ observationMomentDismissed: true }),
    navRequest: null,

    hydrateFromDB: async () => {
      try {
        const data = await bootstrapUniverse();
        // Run periodic activation check on startup (A05)
        const { updatedTasks, reactivatedIds } = evaluatePeriodicActivations(data.tasks, new Date());
        if (reactivatedIds.length > 0) {
          await universeRepo.saveTasksBulk(updatedTasks.filter((t) => reactivatedIds.includes(t.id)));
        }

        // On startup, always land peacefully on a host planet (Observation Moment), never auto-pop a satellite modal
        let initialPlanetId: ID | null = null;
        if (data.settings.lastSelection?.type === 'planet' && data.planets.some((p) => p.id === data.settings.lastSelection?.id)) {
          initialPlanetId = data.settings.lastSelection.id;
        } else if (data.settings.lastSelection?.type === 'satellite') {
          const sat = updatedTasks.find((t) => t.id === data.settings.lastSelection?.id);
          if (sat?.planetId && data.planets.some((p) => p.id === sat.planetId)) {
            initialPlanetId = sat.planetId;
          }
        }
        const validSelection =
          initialPlanetId
            ? { type: 'planet' as const, id: initialPlanetId }
            : data.planets[0]
              ? { type: 'planet' as const, id: data.planets[0].id }
              : null;

        set({
          hydrated: true,
          saveStatus: 'saved',
          galaxies: data.galaxies,
          planets: data.planets,
          tasks: updatedTasks,
          taskEvents: data.taskEvents,
          wormholes: data.wormholes,
          routes: data.routes,
          attentionRefs: data.attentionRefs,
          aiEnabled: data.settings.aiEnabled,
          reducedMotion: data.settings.reducedMotion,
          showLabels: data.settings.showLabels,
          showOrbits: data.settings.showOrbits,
          rejectedTitles: data.settings.rejectedTitles,
          selection: validSelection,
          // Start immediately in intimate close-orbit around the initial planet (never a distant overview)
          navRequest: validSelection
            ? { target: validSelection, instant: true, nonce: Date.now() }
            : null,
        });

        if (reactivatedIds.length > 0) {
          get().showToast(`${reactivatedIds.length} 颗周期卫星已到达新周期并重新激活`);
        }

        // Auto-launch route cruise if handed off from Space Station / Route Atelier
        try {
          const pendingRouteId = sessionStorage.getItem('youniverse_autostart_route');
          if (pendingRouteId) {
            sessionStorage.removeItem('youniverse_autostart_route');
            if (data.routes.some((r) => r.id === pendingRouteId)) {
              get().startRoute(pendingRouteId);
            }
          }
        } catch {
          // ignore storage errors
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '数据库初始化失败';
        set({ hydrated: true, saveStatus: 'error', saveError: msg });
        get().showToast(`本地数据库加载失败：${msg}`);
      }
    },

    restoreFromBackup: async (payload) => {
      await applyUniverseBackup(payload);
      await get().hydrateFromDB();
      set({ suggestions: [], lastUndo: null });
      get().showToast(`已导入备份（${payload.planets.length} 行星 · ${payload.tasks.length} 任务）`);
    },

    clearAllUniverse: async () => {
      await trackPersist(universeRepo.clearAllUniverse());
      set({
        galaxies: [],
        planets: [],
        tasks: [],
        taskEvents: [],
        wormholes: [],
        routes: [],
        attentionRefs: [],
        suggestions: [],
        selection: null,
        rejectedTitles: [],
        lastUndo: null,
      });
      get().showToast('已清空全部宇宙（刷新不会重建示例）');
    },

    selectEntity: (ref, navigate = true) => {
      set((s) => {
        const isStation = ref?.type === 'station';
        const isBlackhole = ref?.type === 'blackhole';
        const nextSurface: ActiveSurface = isStation
          ? 'observatory'
          : isBlackhole
            ? 'blackhole'
            : 'none';
        // Clicking the Space Station opens the Observatory directly with an entry transition (no ship voyage!)
        const shouldNavigate = navigate && ref && !isStation;
        return {
          selection: isStation ? s.selection : ref,
          navRequest: shouldNavigate ? { target: ref, instant: s.reducedMotion, nonce: Date.now() } : s.navRequest,
          activeSurface: nextSurface,
          p1DrawerOpen: nextSurface === 'observatory',
          p1Tab: isStation ? 'station' : isBlackhole ? 'blackhole' : s.p1Tab,
          searchOpen: false,
          backupOpen: false,
          inspectorOpen: false,
        };
      });
      if (ref && ref.type !== 'potential' && ref.type !== 'station' && ref.type !== 'blackhole') {
        void universeRepo.saveSetting('lastSelection', ref);
      }
    },

    requestNavigate: (ref, instant = false) => {
      set({ navRequest: { target: ref, instant, nonce: Date.now() } });
    },

    setEditLayoutMode: (v) => {
      set({ editLayoutMode: v });
      get().showToast(v ? '已进入布局编辑模式：可拖动行星重新定位' : '已退出布局编辑模式：拖动旋转相机');
    },

    setActiveGalaxyFilter: (f) => set({ activeGalaxyFilter: f }),

    createGalaxy: (name) => {
      const clean = name.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const g: Galaxy = { id: uid('galaxy'), name: clean, createdAt: now, updatedAt: now };
      set((s) => ({ galaxies: [...s.galaxies, g] }));
      void trackPersist(universeRepo.saveGalaxy(g));
      get().showToast(`已创建星系「${g.name}」`);
    },

    deleteGalaxy: (galaxyId) => {
      const galaxy = get().galaxies.find((g) => g.id === galaxyId);
      if (!galaxy) return;
      const now = new Date().toISOString();
      const affected: Planet[] = [];
      set((s) => ({
        galaxies: s.galaxies.filter((g) => g.id !== galaxyId),
        planets: s.planets.map((p) => {
          if (p.galaxyId === galaxyId) {
            const updated = { ...p, galaxyId: null, updatedAt: now };
            affected.push(updated);
            return updated;
          }
          return p;
        }),
        activeGalaxyFilter: s.activeGalaxyFilter === galaxyId ? 'all' : s.activeGalaxyFilter,
      }));
      void trackPersist(universeRepo.deleteGalaxy(galaxyId, affected));
      get().showToast(`已解散星系「${galaxy.name}」，行星保留为独立状态`);
    },

    updatePlanetAppearance: (planetId, patch) => {
      let updatedPlanet: Planet | null = null;
      set((state) => ({
        planets: state.planets.map((p) => {
          if (p.id !== planetId) return p;
          updatedPlanet = {
            ...p,
            appearance: { ...p.appearance, ...patch },
            captureRadius: patch.radius ? Math.max(9, patch.radius * 2.75) : p.captureRadius,
            updatedAt: new Date().toISOString(),
          };
          return updatedPlanet;
        }),
      }));

      // Debounce slider writes so we never hammer IndexedDB per animation frame (PRD §16)
      if (appearancePersistTimer) clearTimeout(appearancePersistTimer);
      appearancePersistTimer = setTimeout(() => {
        const latest = get().planets.find((p) => p.id === planetId);
        if (latest) void trackPersist(universeRepo.savePlanet(latest));
      }, 280);
    },

    renamePlanet: (planetId, name) => {
      const clean = name.trim();
      if (!clean) return;
      let updated: Planet | null = null;
      set((s) => ({
        planets: s.planets.map((p) => {
          if (p.id !== planetId) return p;
          updated = { ...p, name: clean, updatedAt: new Date().toISOString() };
          return updated;
        }),
      }));
      if (updated) void trackPersist(universeRepo.savePlanet(updated));
    },

    assignPlanetGalaxy: (planetId, galaxyId) => {
      let updated: Planet | null = null;
      set((s) => ({
        planets: s.planets.map((p) => {
          if (p.id !== planetId) return p;
          updated = { ...p, galaxyId, updatedAt: new Date().toISOString() };
          return updated;
        }),
      }));
      if (updated) void trackPersist(universeRepo.savePlanet(updated));
    },

    movePlanetPosition: (planetId, position, persist = false) => {
      let updated: Planet | null = null;
      set((s) => ({
        planets: s.planets.map((p) => {
          if (p.id !== planetId) return p;
          updated = { ...p, position, updatedAt: new Date().toISOString() };
          return updated;
        }),
      }));
      if (persist && updated) {
        void trackPersist(universeRepo.savePlanet(updated));
      }
    },

    createPlanet: (name, galaxyId = null, appearancePatch) => {
      const state = get();
      const patchObj: Partial<PlanetAppearance> =
        typeof appearancePatch === 'string' ? { color: appearancePatch } : (appearancePatch ?? {});
      const radius = patchObj.radius ?? 12.6;
      const position = findFreePlanetPosition(radius, state.planets);
      const now = new Date().toISOString();
      const newPlanet: Planet = {
        id: uid('planet'),
        name: name.trim() || '新情境',
        galaxyId,
        position,
        mass: Math.round(radius * 9.2),
        captureRadius: Math.round(radius * 2.6 + 4),
        appearance: {
          seed: patchObj.seed ?? Math.floor(Math.random() * 900000) + 100000,
          color: patchObj.color || PALETTE[state.planets.length % PALETTE.length],
          radius,
          particleCount: patchObj.particleCount ?? 4800,
          density: patchObj.density ?? 1.2,
          dispersion: patchObj.dispersion ?? 0.24,
          spin: patchObj.spin ?? 0.12,
          tilt: patchObj.tilt ?? 0.2,
          shape: patchObj.shape ?? 'sphere',
          ring: patchObj.ring ?? Math.random() > 0.45,
          ringTilt: patchObj.ringTilt ?? 0.3,
        },
        createdAt: now,
        updatedAt: now,
      };

      set((s) => ({
        planets: [...s.planets, newPlanet],
        selection: { type: 'planet', id: newPlanet.id },
        navRequest: { target: { type: 'planet', id: newPlanet.id }, instant: s.reducedMotion, nonce: Date.now() },
      }));
      void trackPersist(universeRepo.savePlanet(newPlanet));
      get().showToast(`已凝聚新行星「${newPlanet.name}」（不影响既有布局）`);
      return newPlanet;
    },

    deletePlanet: (planetId, mode, transferPlanetId) => {
      const state = get();
      const planet = state.planets.find((p) => p.id === planetId);
      if (!planet) return;

      const now = new Date().toISOString();
      const updatedTasks: Task[] = [];
      const deletedTaskIds: ID[] = [];
      const nextTasks: Task[] = [];

      for (const t of state.tasks) {
        if (t.planetId !== planetId) {
          nextTasks.push(t);
          continue;
        }
        if (mode === 'delete') {
          deletedTaskIds.push(t.id);
        } else if (mode === 'transfer' && transferPlanetId && transferPlanetId !== planetId) {
          const moved: Task = { ...t, planetId: transferPlanetId, updatedAt: now };
          updatedTasks.push(moved);
          nextTasks.push(moved);
        } else {
          // release to comet
          const released: Task = {
            ...t,
            planetId: null,
            placement: 'comet',
            cometPosition: [planet.position[0] + 4, planet.position[1] + 6, planet.position[2] + 4],
            cometVelocity: [1.1, 0.2, -0.7],
            updatedAt: now,
          };
          updatedTasks.push(released);
          nextTasks.push(released);
        }
      }

      const remainingPlanets = state.planets.filter((p) => p.id !== planetId);
      set({
        planets: remainingPlanets,
        tasks: nextTasks,
        suggestions: state.suggestions.filter((s) => s.targetPlanetId !== planetId),
        selection: remainingPlanets[0] ? { type: 'planet', id: remainingPlanets[0].id } : null,
      });

      void trackPersist(universeRepo.deletePlanetWithTasks(planetId, updatedTasks, deletedTaskIds));
      get().showToast(`已删除行星「${planet.name}」`);
    },

    launchComet: (title) => {
      const clean = title.trim();
      const angle = Math.random() * Math.PI * 2;
      const now = new Date().toISOString();
      const newTask: Task = {
        id: uid('comet'),
        title: clean || '未命名念头',
        planetId: null,
        kind: 'normal',
        status: 'active',
        placement: 'comet',
        cometPosition: [Math.cos(angle) * 10, 10 + (Math.random() - 0.5) * 6, Math.sin(angle) * 10 + 6],
        cometVelocity: [(Math.random() - 0.5) * 2.2, -0.3, (Math.random() - 0.5) * 2.2],
        createdAt: now,
        updatedAt: now,
      };

      set((s) => ({
        tasks: [...s.tasks, newTask],
        selection: { type: 'comet', id: newTask.id },
      }));
      void trackPersist(universeRepo.saveTask(newTask));
      fuiAudio.playCometLaunch();
      get().showToast(`彗星「${newTask.title}」已保存并发射`);
      return newTask;
    },

    captureCometToPlanet: (taskId, planetId) => {
      const prevTasks = get().tasks;
      const targetTask = prevTasks.find((t) => t.id === taskId);
      const planet = get().planets.find((p) => p.id === planetId);
      if (!targetTask || !planet) return;

      const existingOnPlanet = prevTasks.filter((t) => t.planetId === planetId && t.placement === 'satellite').length;
      const orbitRadius = planet.appearance.radius * 1.4 + existingOnPlanet * 3.1;

      const updated: Task = {
        ...targetTask,
        planetId,
        placement: 'satellite',
        orbit: {
          radius: orbitRadius,
          inclination: (Math.random() - 0.5) * 0.55,
          phase: Math.random() * Math.PI * 2,
          speed: 0.11 / Math.sqrt(Math.max(1, orbitRadius / 20)),
        },
        updatedAt: new Date().toISOString(),
      };
      const evt = makeEvent(taskId, 'captured', `入轨「${planet.name}」`);

      const undoRec: UndoRecord = {
        label: `撤销捕获「${targetTask.title}」`,
        restore: () => {
          set({ tasks: prevTasks });
          void trackPersist(universeRepo.saveTask(targetTask));
        },
      };
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvents: [...s.taskEvents, evt],
        selection: { type: 'satellite', id: taskId },
        lastUndo: undoRec,
        undoStack: [undoRec, ...s.undoStack].slice(0, 10),
      }));
      void trackPersist(universeRepo.saveTask(updated, evt));
      fuiAudio.playCondense();
      get().showToast(`「${targetTask.title}」已入轨「${planet.name}」`);

      // Passive AI recall once per planet per session after comet capture
      if (get().aiEnabled && !passiveAiTriggeredPlanets.has(planetId)) {
        passiveAiTriggeredPlanets.add(planetId);
        void get().triggerAiAssociation(planetId, taskId);
      }
    },

    releaseSatelliteToComet: (taskId) => {
      const prevTasks = get().tasks;
      const task = prevTasks.find((t) => t.id === taskId);
      if (!task) return;
      const planet = get().planets.find((p) => p.id === task.planetId);
      const basePos: Vec3 = planet
        ? [planet.position[0] + 6, planet.position[1] + 7, planet.position[2] + 6]
        : [0, 10, 10];

      const updated: Task = {
        ...task,
        planetId: null,
        placement: 'comet',
        cometPosition: basePos,
        cometVelocity: [1.2, 0.3, -0.8],
        updatedAt: new Date().toISOString(),
      };
      const evt = makeEvent(taskId, 'released', '解除行星归属');

      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvents: [...s.taskEvents, evt],
        selection: { type: 'comet', id: taskId },
        lastUndo: {
          label: `撤销解除归属「${task.title}」`,
          restore: () => {
            set({ tasks: prevTasks });
            void trackPersist(universeRepo.saveTask(task));
          },
        },
      }));
      void trackPersist(universeRepo.saveTask(updated, evt));
      get().showToast('已解除归属，转化为游离彗星');
    },

    addSatelliteTask: (planetId, title, kind) => {
      const planet = get().planets.find((p) => p.id === planetId);
      if (!planet || !title.trim()) return;
      const count = get().tasks.filter((t) => t.planetId === planetId && t.placement === 'satellite').length;
      const r = planet.appearance.radius * 1.4 + count * 3.1;
      const now = new Date().toISOString();

      const task: Task = {
        id: uid('task'),
        title: title.trim(),
        planetId,
        kind,
        status: 'active',
        placement: 'satellite',
        orbit: {
          radius: r,
          inclination: (Math.random() - 0.5) * 0.55,
          phase: Math.random() * Math.PI * 2,
          speed: 0.11 / Math.sqrt(Math.max(1, r / 20)),
        },
        repeat:
          kind === 'periodic'
            ? {
                mode: 'after_completion',
                interval: 3,
                unit: 'day',
                nextDueAt: now,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
                paused: false,
              }
            : undefined,
        steps:
          kind === 'composite'
            ? [
                { id: uid('step'), title: '第一步：准备与启动', order: 0, status: 'pending' },
                { id: uid('step'), title: '第二步：核心执行', order: 1, status: 'pending' },
                { id: uid('step'), title: '第三步：收尾确认', order: 2, status: 'pending' },
              ]
            : undefined,
        createdAt: now,
        updatedAt: now,
      };

      set((s) => ({
        tasks: [...s.tasks, task],
        selection: { type: 'satellite', id: task.id },
      }));
      void trackPersist(universeRepo.saveTask(task));
      fuiAudio.playCondense();
      get().showToast(`已创建${kind === 'periodic' ? '周期' : kind === 'composite' ? '复合' : '普通'}卫星`);
    },

    updateTaskMeta: (taskId, patch) => {
      let updated: Task | null = null;
      set((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== taskId) return t;
          updated = {
            ...t,
            title: patch.title !== undefined ? patch.title.trim() || t.title : t.title,
            note: patch.note !== undefined ? patch.note : t.note,
            dueAt: patch.dueAt !== undefined ? patch.dueAt || undefined : t.dueAt,
            updatedAt: new Date().toISOString(),
          };
          return updated;
        }),
      }));
      if (updated) void trackPersist(universeRepo.saveTask(updated));
    },

    deleteTask: (taskId) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task) return;
      set((s) => ({
        tasks: s.tasks.filter((t) => t.id !== taskId),
        selection: s.selection?.id === taskId ? (task.planetId ? { type: 'planet', id: task.planetId } : null) : s.selection,
      }));
      void trackPersist(universeRepo.deleteTask(taskId));
      get().showToast(`已删除「${task.title}」`);
    },

    convertSatelliteKind: (taskId, nextKind) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task || task.kind === nextKind) return;
      const now = new Date().toISOString();
      const updated: Task = {
        ...task,
        kind: nextKind,
        status: task.status === 'dormant' && nextKind !== 'periodic' ? 'active' : task.status,
        repeat:
          nextKind === 'periodic'
            ? task.repeat ?? {
                mode: 'after_completion',
                interval: 3,
                unit: 'day',
                nextDueAt: now,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
                paused: false,
              }
            : undefined,
        steps:
          nextKind === 'composite'
            ? task.steps && task.steps.length > 0
              ? task.steps
              : [
                  { id: uid('step'), title: '第一步', order: 0, status: 'pending' },
                  { id: uid('step'), title: '第二步', order: 1, status: 'pending' },
                ]
            : undefined,
        updatedAt: now,
      };
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)) }));
      void trackPersist(universeRepo.saveTask(updated));
      get().showToast(`已转换为${nextKind === 'periodic' ? '周期' : nextKind === 'composite' ? '复合' : '普通'}卫星`);
    },

    toggleTaskComplete: (taskId) => {
      const prevTasks = get().tasks;
      const task = prevTasks.find((t) => t.id === taskId);
      if (!task) return;

      const now = new Date();
      const nowIso = now.toISOString();
      const isArchived = task.placement === 'archive';
      const isDormant = task.status === 'dormant';
      const isCompositeReadyToArchive =
        task.kind === 'composite' && task.status === 'completed' && task.placement === 'satellite';

      let updated: Task;
      let evt: TaskEvent;

      if (isArchived || isDormant) {
        updated = {
          ...task,
          status: 'active',
          placement: task.planetId ? 'satellite' : 'comet',
          updatedAt: nowIso,
        };
        evt = makeEvent(taskId, 'reopened', '重新激活');
      } else if (task.kind === 'periodic' && task.repeat) {
        const nextDueAt = computeNextOccurrence(task.repeat, now);
        updated = {
          ...task,
          status: 'dormant',
          repeat: { ...task.repeat, nextDueAt },
          updatedAt: nowIso,
        };
        evt = makeEvent(taskId, 'completed', `周期完成，下次激活：${nextDueAt.slice(0, 10)}`);
      } else if (task.kind === 'normal' || isCompositeReadyToArchive) {
        // Normal satellite (even if previously marked completed in old DB) or finished composite archives on confirm
        updated = {
          ...task,
          status: 'completed',
          placement: 'archive',
          updatedAt: nowIso,
        };
        evt = makeEvent(taskId, 'completed', '完成并消散归档');
      } else {
        updated = { ...task, status: 'completed', updatedAt: nowIso };
        evt = makeEvent(taskId, 'completed', '完成任务');
      }

      const undoRec: UndoRecord = {
        label: `撤销完成「${task.title}」`,
        restore: () => {
          set({ tasks: prevTasks });
          void trackPersist(universeRepo.saveTask(task));
        },
      };
      const didComplete =
        updated.placement === 'archive' ||
        updated.status === 'dormant' ||
        updated.status === 'completed';
      const returnPlanetRef: SelectionRef =
        didComplete && updated.planetId ? { type: 'planet', id: updated.planetId } : null;

      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvents: [...s.taskEvents, evt],
        selection:
          returnPlanetRef && s.selection?.id === taskId
            ? returnPlanetRef
            : s.selection,
        navRequest:
          returnPlanetRef && s.selection?.id === taskId
            ? { target: returnPlanetRef, instant: s.reducedMotion, nonce: Date.now() }
            : s.navRequest,
        lastUndo: undoRec,
        undoStack: [undoRec, ...s.undoStack].slice(0, 10),
      }));
      void trackPersist(universeRepo.saveTask(updated, evt));
      get().showToast(
        updated.placement === 'archive'
          ? `「${task.title}」已消散归档（可随时撤销或重新打开）`
          : updated.status === 'completed'
            ? `已完成「${task.title}」`
            : updated.status === 'dormant'
              ? `周期卫星进入休眠，下次激活 ${updated.repeat?.nextDueAt.slice(0, 10)}`
              : `已重新激活「${task.title}」`
      );

      // Passive AI recall once per planet per session after completing a satellite
      if (
        (updated.placement === 'archive' || updated.status === 'dormant') &&
        task.planetId &&
        get().aiEnabled &&
        !passiveAiTriggeredPlanets.has(task.planetId)
      ) {
        passiveAiTriggeredPlanets.add(task.planetId);
        void get().triggerAiAssociation(task.planetId, task.id);
      }
    },

    skipPeriodicOnce: (taskId) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task || task.kind !== 'periodic' || !task.repeat) return;
      const now = new Date();
      const nextDueAt = computeNextOccurrence(task.repeat, now);
      const updated: Task = {
        ...task,
        status: 'dormant',
        repeat: { ...task.repeat, nextDueAt },
        updatedAt: now.toISOString(),
      };
      const evt = makeEvent(taskId, 'skipped', `跳过本次周期，下次：${nextDueAt.slice(0, 10)}`);
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvents: [...s.taskEvents, evt],
      }));
      void trackPersist(universeRepo.saveTask(updated, evt));
      get().showToast(`已跳过本次周期，下次 ${nextDueAt.slice(0, 10)}`);
    },

    togglePeriodicPause: (taskId) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task || task.kind !== 'periodic' || !task.repeat) return;
      const nextPaused = !task.repeat.paused;
      const updated: Task = {
        ...task,
        repeat: { ...task.repeat, paused: nextPaused },
        updatedAt: new Date().toISOString(),
      };
      const evt = makeEvent(taskId, nextPaused ? 'paused' : 'resumed');
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvents: [...s.taskEvents, evt],
      }));
      void trackPersist(universeRepo.saveTask(updated, evt));
      get().showToast(nextPaused ? '已暂停该周期卫星' : '已恢复该周期卫星');
    },

    updateRepeatRule: (taskId, patch) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task || !task.repeat) return;
      const updated: Task = {
        ...task,
        repeat: { ...task.repeat, ...patch },
        updatedAt: new Date().toISOString(),
      };
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)) }));
      void trackPersist(universeRepo.saveTask(updated));
    },

    checkPeriodicActivations: (simulatedDate) => {
      const refNow = simulatedDate ?? new Date();
      const { updatedTasks, reactivatedIds } = evaluatePeriodicActivations(get().tasks, refNow);
      if (reactivatedIds.length > 0) {
        set({ tasks: updatedTasks });
        void trackPersist(universeRepo.saveTasksBulk(updatedTasks.filter((t) => reactivatedIds.includes(t.id))));
        get().showToast(`${reactivatedIds.length} 颗周期卫星已重新激活`);
      } else if (simulatedDate) {
        get().showToast('当前模拟时间暂无到期休眠的周期卫星');
      }
      return reactivatedIds.length;
    },

    cycleCompositeStep: (taskId, stepId, action) => {
      let updatedTask: Task | null = null;
      const evt =
        action === 'complete'
          ? makeEvent(taskId, 'step_completed', stepId)
          : action === 'skip'
            ? makeEvent(taskId, 'step_skipped', stepId)
            : undefined;

      set((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== taskId || !t.steps) return t;
          const steps = t.steps.map((st) =>
            st.id === stepId
              ? {
                  ...st,
                  status:
                    action === 'complete'
                      ? ('completed' as const)
                      : action === 'skip'
                        ? ('skipped' as const)
                        : ('pending' as const),
                }
              : st
          );
          const allResolved = steps.length > 0 && steps.every((st) => st.status !== 'pending');
          updatedTask = {
            ...t,
            steps,
            status: allResolved ? 'completed' : 'in_progress',
            updatedAt: new Date().toISOString(),
          };
          return updatedTask;
        }),
        taskEvents: evt ? [...s.taskEvents, evt] : s.taskEvents,
      }));
      if (updatedTask) void trackPersist(universeRepo.saveTask(updatedTask, evt));
    },

    addCompositeStep: (taskId, title) => {
      const clean = title.trim();
      if (!clean) return;
      let updatedTask: Task | null = null;
      set((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== taskId || t.kind !== 'composite') return t;
          const steps = [
            ...(t.steps ?? []),
            { id: uid('step'), title: clean, order: (t.steps ?? []).length, status: 'pending' as const },
          ];
          updatedTask = { ...t, steps, status: 'in_progress', updatedAt: new Date().toISOString() };
          return updatedTask;
        }),
      }));
      if (updatedTask) void trackPersist(universeRepo.saveTask(updatedTask));
    },

    moveCompositeStep: (taskId, stepId, direction) => {
      let updatedTask: Task | null = null;
      set((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== taskId || !t.steps) return t;
          const idx = t.steps.findIndex((st) => st.id === stepId);
          const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (idx < 0 || swapIdx < 0 || swapIdx >= t.steps.length) return t;
          const next = [...t.steps];
          [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
          const normalized = next.map((st, i) => ({ ...st, order: i }));
          updatedTask = { ...t, steps: normalized, updatedAt: new Date().toISOString() };
          return updatedTask;
        }),
      }));
      if (updatedTask) void trackPersist(universeRepo.saveTask(updatedTask));
    },

    removeCompositeStep: (taskId, stepId) => {
      let updatedTask: Task | null = null;
      set((s) => ({
        tasks: s.tasks.map((t) => {
          if (t.id !== taskId || !t.steps || t.steps.length <= 1) return t;
          const next = t.steps.filter((st) => st.id !== stepId).map((st, i) => ({ ...st, order: i }));
          updatedTask = { ...t, steps: next, updatedAt: new Date().toISOString() };
          return updatedTask;
        }),
      }));
      if (updatedTask) void trackPersist(universeRepo.saveTask(updatedTask));
    },

    setAiEnabled: (enabled) => {
      if (!enabled) {
        if (activeAiAbort) {
          activeAiAbort.abort();
          activeAiAbort = null;
        }
        set({ aiEnabled: false, aiLoading: false, aiError: null, suggestions: [] });
        get().showToast('AI 联想已关闭，未确认潜在卫星已隐藏');
      } else {
        set({ aiEnabled: true, aiError: null });
        get().showToast('AI 联想已开启（本地启发式引擎）');
      }
      void universeRepo.saveSetting('aiEnabled', enabled);
    },

    updateAiConfig: (patch) => {
      set((s) => ({ aiConfig: { ...s.aiConfig, ...patch } }));
    },

    triggerAiAssociation: async (planetId, focusTaskId) => {
      const state = get();
      if (!state.aiEnabled) {
        get().showToast('请先开启 AI 联想开关');
        return;
      }
      const planet = state.planets.find((p) => p.id === planetId);
      if (!planet) return;

      if (activeAiAbort) activeAiAbort.abort();
      const controller = new AbortController();
      activeAiAbort = controller;

      set({ aiLoading: true, aiError: null });

      try {
        const focusTask = focusTaskId ? state.tasks.find((t) => t.id === focusTaskId) : undefined;
        const ctx = {
          planet,
          focusTask,
          allPlanets: state.planets,
          allTasks: state.tasks,
          rejectedTitles: state.rejectedTitles,
          maxCount: 4,
        };
        const raw = await aiProvider.generateSuggestions(ctx, controller.signal);

        if (!get().aiEnabled || controller.signal.aborted) return;

        const clean = validateAndSanitizeSuggestions(raw, ctx);
        const existingPotentials = get().suggestions.filter(
          (s) => s.targetPlanetId === planetId && s.state === 'potential'
        );
        const existingTitles = new Set(existingPotentials.map((s) => s.title.toLowerCase()));

        const existingSatellites = get().tasks.filter(
          (t) => t.planetId === planetId && t.placement === 'satellite'
        );
        const maxSatRadius = existingSatellites.reduce(
          (maxR, t) => Math.max(maxR, t.orbit?.radius ?? planet.appearance.radius * 1.45),
          planet.appearance.radius * 1.5
        );
        const outerPotentialBase = Math.max(planet.appearance.radius * 2.25 + 6.0, maxSatRadius + 7.5);
        const basePhase = Math.random() * Math.PI * 2;

        const newSuggestions: Suggestion[] = clean
          .filter((item) => !existingTitles.has(item.title.toLowerCase()))
          .map((item, idx) => ({
            id: uid('sug'),
            ...item,
            orbit: {
              radius: outerPotentialBase + (existingPotentials.length + idx) * 2.8,
              inclination: (idx % 2 === 0 ? 1 : -1) * (0.28 + Math.random() * 0.25),
              phase: basePhase + (idx / Math.max(1, clean.length)) * Math.PI * 2,
              speed: 0.055 + Math.random() * 0.025,
            },
            state: 'potential',
            createdAt: new Date().toISOString(),
          }));

        set((s) => ({
          aiLoading: false,
          suggestions: [
            ...s.suggestions.filter((x) => x.state !== 'rejected' && x.state !== 'accepted'),
            ...newSuggestions,
          ].slice(-8),
        }));

        if (newSuggestions.length > 0) {
          fuiAudio.playAssociationWhisper();
        }
        get().showToast(newSuggestions.length > 0 ? `生成 ${newSuggestions.length} 条潜在联想线索` : '暂无新的去重线索');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        set({ aiLoading: false, aiError: '联想生成失败，非 AI 功能不受影响' });
      }
    },

    acceptSuggestion: (suggestionId, editedTitle) => {
      fuiAudio.playCondense();
      set((s) => ({
        suggestions: s.suggestions.map((sug) =>
          sug.id === suggestionId
            ? { ...sug, title: editedTitle?.trim() || sug.title, state: 'condensing' }
            : sug
        ),
      }));
    },

    finalizeCondensedSuggestion: (suggestionId) => {
      const sug = get().suggestions.find((x) => x.id === suggestionId);
      if (!sug || sug.state !== 'condensing') return;

      const state = get();
      const hostPlanet = state.planets.find((p) => p.id === sug.targetPlanetId);
      const existingOnPlanet = state.tasks.filter(
        (t) => t.planetId === sug.targetPlanetId && t.placement === 'satellite'
      ).length;
      const innerOrbitRadius = hostPlanet
        ? hostPlanet.appearance.radius * 1.4 + existingOnPlanet * 3.1
        : Math.max(18, sug.orbit.radius * 0.6);

      const now = new Date().toISOString();
      const newTask: Task = {
        id: uid('task'),
        title: sug.title,
        planetId: sug.targetPlanetId,
        kind: 'normal',
        status: 'active',
        placement: 'satellite',
        orbit: {
          radius: innerOrbitRadius,
          inclination: sug.orbit.inclination * 0.65,
          phase: sug.orbit.phase,
          speed: 0.11 / Math.sqrt(Math.max(1, innerOrbitRadius / 20)),
        },
        note: sug.reason,
        createdAt: now,
        updatedAt: now,
      };

      set((s) => ({
        tasks: [...s.tasks, newTask],
        suggestions: s.suggestions.filter((x) => x.id !== suggestionId),
        selection: { type: 'satellite', id: newTask.id },
      }));
      void trackPersist(universeRepo.saveTask(newTask));
      get().showToast(`潜在线索已凝聚并保存为卫星「${newTask.title}」`);
    },

    rejectSuggestion: (suggestionId) => {
      const sug = get().suggestions.find((x) => x.id === suggestionId);
      if (!sug) return;
      const nextRejected = [...get().rejectedTitles, sug.title];
      set((s) => ({
        suggestions: s.suggestions.map((x) => (x.id === suggestionId ? { ...x, state: 'dispersing' } : x)),
        rejectedTitles: nextRejected,
      }));
      void universeRepo.saveSetting('rejectedTitles', nextRejected);
    },

    removeSuggestion: (suggestionId) => {
      set((s) => ({
        suggestions: s.suggestions.filter((x) => x.id !== suggestionId),
        selection: s.selection?.type === 'potential' && s.selection.id === suggestionId ? null : s.selection,
      }));
    },

    clearRejectedMemory: () => {
      set({ rejectedTitles: [] });
      void universeRepo.saveSetting('rejectedTitles', []);
      get().showToast('已清空本地拒绝线索记忆');
    },

    setP1DrawerOpen: (open, tab) =>
      set((s) => ({
        activeSurface: open ? 'observatory' : s.activeSurface === 'observatory' ? 'none' : s.activeSurface,
        p1DrawerOpen: open,
        p1Tab: tab ?? s.p1Tab,
        searchOpen: open ? false : s.searchOpen,
        backupOpen: open ? false : s.backupOpen,
        inspectorOpen: false,
      })),

    deferTaskToBlackHole: (taskId) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task) return;
      const updated: Task = {
        ...task,
        status: 'deferred',
        placement: 'blackhole',
        updatedAt: new Date().toISOString(),
      };
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        selection: s.selection?.id === taskId ? null : s.selection,
        blackHolePulseNonce: s.blackHolePulseNonce + 1,
      }));
      void trackPersist(universeRepo.saveTask(updated));
      get().showToast(`已将「${task.title}」搁置入黑洞（可随时恢复）`);
    },

    restoreTaskFromBlackHole: (taskId, targetPlanetId) => {
      const task = get().tasks.find((t) => t.id === taskId);
      if (!task) return;
      const planetId = targetPlanetId !== undefined ? targetPlanetId : task.planetId;
      const now = new Date();
      const updated: Task = {
        ...task,
        planetId: planetId ?? null,
        placement: planetId ? 'satellite' : 'comet',
        status: 'active',
        repeat: task.repeat
          ? { ...task.repeat, nextDueAt: computeNextOccurrence(task.repeat, now) }
          : undefined,
        updatedAt: now.toISOString(),
      };
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        selection: planetId ? { type: 'satellite', id: taskId } : { type: 'comet', id: taskId },
        blackHolePulseNonce: s.blackHolePulseNonce + 1,
      }));
      void trackPersist(universeRepo.saveTask(updated));
      get().showToast(`已从黑洞恢复「${task.title}」`);
    },

    addAttentionRef: (taskId) => {
      if (get().attentionRefs.some((r) => r.taskId === taskId)) {
        get().showToast('该任务已在空间站注意力集合中');
        return;
      }
      const ref: AttentionRef = {
        id: uid('attn'),
        taskId,
        order: get().attentionRefs.length,
        addedAt: new Date().toISOString(),
      };
      set((s) => ({ attentionRefs: [...s.attentionRefs, ref] }));
      void trackPersist(universeRepo.saveAttentionRef(ref));
      get().showToast('已投影至空间站注意力调度集合（引用同步，不复制原任务）');
    },

    removeAttentionRef: (refId) => {
      set((s) => ({ attentionRefs: s.attentionRefs.filter((r) => r.id !== refId) }));
      void trackPersist(universeRepo.deleteAttentionRef(refId));
    },

    clearAttentionRefs: () => {
      set({ attentionRefs: [] });
      void trackPersist(universeRepo.clearAttentionRefs());
      get().showToast('已清空注意力集合（原行星卫星完好保留）');
    },

    createRoute: (name, nodes) => {
      if (!name.trim() || nodes.length === 0) return;
      const now = new Date().toISOString();
      const r: Route = {
        id: uid('route'),
        name: name.trim(),
        nodes,
        currentIndex: 0,
        createdAt: now,
        updatedAt: now,
      };
      set((s) => ({ routes: [...s.routes, r] }));
      void trackPersist(universeRepo.saveRoute(r));
      get().showToast(`已创建航线「${r.name}」`);
    },

    deleteRoute: (id) => {
      set((s) => ({ routes: s.routes.filter((r) => r.id !== id) }));
      void trackPersist(universeRepo.deleteRoute(id));
      get().showToast('已删除航线');
    },

    setRouteIndex: (routeId, index) => {
      const route = get().routes.find((r) => r.id === routeId);
      if (!route || index < 0 || index >= route.nodes.length) return;
      const updated = { ...route, currentIndex: index, updatedAt: new Date().toISOString() };
      set((s) => ({ routes: s.routes.map((r) => (r.id === routeId ? updated : r)) }));
      void trackPersist(universeRepo.saveRoute(updated));
      const node = route.nodes[index];
      get().selectEntity({ type: node.type === 'planet' ? 'planet' : 'satellite', id: node.id }, true);
    },

    reorderRouteNode: (routeId, index, dir) => {
      const route = get().routes.find((r) => r.id === routeId);
      if (!route) return;
      const swap = dir === 'up' ? index - 1 : index + 1;
      if (swap < 0 || swap >= route.nodes.length) return;
      const nextNodes = [...route.nodes];
      [nextNodes[index], nextNodes[swap]] = [nextNodes[swap], nextNodes[index]];
      const updated = { ...route, nodes: nextNodes, updatedAt: new Date().toISOString() };
      set((s) => ({ routes: s.routes.map((r) => (r.id === routeId ? updated : r)) }));
      void trackPersist(universeRepo.saveRoute(updated));
    },

    setReducedMotion: (v) => {
      set({ reducedMotion: v });
      void universeRepo.saveSetting('reducedMotion', v);
    },
    setShowLabels: (v) => {
      set({ showLabels: v });
      void universeRepo.saveSetting('showLabels', v);
    },
    setShowOrbits: (v) => {
      set({ showOrbits: v });
      void universeRepo.saveSetting('showOrbits', v);
    },
    setShowDevTelemetry: (v) => set({ showDevTelemetry: v }),
    setInspectorOpen: (v) =>
      set((s) => ({
        activeSurface: v ? 'context_index' : s.activeSurface === 'context_index' ? 'none' : s.activeSurface,
        inspectorOpen: false,
        p1DrawerOpen: v ? false : s.p1DrawerOpen,
        searchOpen: v ? false : s.searchOpen,
        backupOpen: v ? false : s.backupOpen,
      })),
    setSearchOpen: (v) =>
      set((s) => ({
        activeSurface: v ? 'search' : s.activeSurface === 'search' ? 'none' : s.activeSurface,
        searchOpen: v,
        p1DrawerOpen: v ? false : s.p1DrawerOpen,
        backupOpen: v ? false : s.backupOpen,
        inspectorOpen: false,
      })),
    setBackupOpen: (v) =>
      set((s) => ({
        activeSurface: v ? 'backup' : s.activeSurface === 'backup' ? 'none' : s.activeSurface,
        backupOpen: v,
        p1DrawerOpen: v ? false : s.p1DrawerOpen,
        searchOpen: v ? false : s.searchOpen,
        inspectorOpen: false,
      })),
    setTelemetry: (t) => set({ telemetry: t }),
    setSpatialLabels: (labels) => set({ spatialLabels: labels }),

    undoLast: () => {
      const stack = get().undoStack;
      const u = stack[0] ?? get().lastUndo;
      if (!u) return;
      u.restore();
      const rest = stack.slice(1);
      set({ undoStack: rest, lastUndo: rest[0] ?? null });
      get().showToast(`已执行：${u.label}`);
    },

    showToast: (msg) => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toastMessage: msg });
      toastTimer = setTimeout(() => {
        set({ toastMessage: null });
      }, 3000);
    },
  };
});
