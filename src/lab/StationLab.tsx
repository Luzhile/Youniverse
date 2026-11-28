import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Plus,
  Radar,
  RotateCcw,
  Route as RouteIcon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Starfield } from '../core/particles/Starfield';
import { createParticleMaterial } from '../core/particles/shaders';
import { createSeededRandom } from '../core/physics/math';
import { universeRepo } from '../data/repository';
import { EntityRef } from '../data/types';
import { runStationRuleScan } from '../features/stationScan';
import { useUniverseStore } from '../store/useUniverseStore';
import { StationOnboardingCallout } from '../ui/StationOnboardingCallout';
import {
  buildObservatoryProjection,
  computeRouteStopBasePos,
  createCircleRing,
  createMiniCelestialPoints,
  createStitchCurve,
  createStitchFilamentMesh,
  ObsFilter,
  ObsNodeVisual,
  RouteDraftStop,
  RouteLayoutPreset,
  StationMode,
} from './stationScene';

interface CandidateItem {
  key: string;
  targetKind: 'planet' | 'task';
  targetId: string;
}

interface ScreenAnchor {
  key: string;
  x: number;
  y: number;
  visible: boolean;
}

const FILTER_LABELS: Array<{ id: ObsFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'periodic', label: '周期' },
  { id: 'due', label: '临期' },
  { id: 'comet', label: '彗星' },
];

const LAYOUT_PRESETS: Array<{ id: RouteLayoutPreset; label: string }> = [
  { id: 'diagonal', label: '斜向星河' },
  { id: 'arc', label: '新月弧轨' },
  { id: 'constellation', label: '自由星群' },
];

function makeUid(): string {
  return `stop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface StationLabProps {
  embedded?: boolean;
  onClose?: () => void;
  onTriggerMainScanWave?: () => void;
}

/**
 * Youniverse — Space Station (Observatory & Route Atelier)
 * - Mode 1: Universe Observatory (3D miniature particle planetarium, scan wave, signal filters, candidate pool)
 * - Mode 2: Route Atelier (3D star-map constellation + animated orbital light-filament stitching + 3D Star-Branch selector)
 */
export const StationLab: React.FC<StationLabProps> = ({
  embedded = false,
  onClose,
  onTriggerMainScanWave,
}) => {
  const {
    hydrated,
    hydrateFromDB,
    galaxies,
    planets,
    tasks,
    suggestions,
    routes,
    createRoute,
    startRoute,
  } = useUniverseStore();

  useEffect(() => {
    if (!hydrated) {
      void hydrateFromDB();
    }
  }, [hydrated, hydrateFromDB]);

  // Shared Space Station state (preserved across mode switches per §3)
  const [mode, setMode] = useState<StationMode>(() => {
    const p = new URLSearchParams(window.location.search).get('mode');
    return p === 'route' ? 'route' : 'observatory';
  });
  const [filter, setFilter] = useState<ObsFilter>('all');
  const [focusedObsKey, setFocusedObsKey] = useState<string | null>(null);
  const [scanWaveTick, setScanWaveTick] = useState(0);

  // Candidate pool (bridges Observatory -> Route Atelier without a heavy drawer)
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);

  // Route Atelier state
  const [routeTitle, setRouteTitle] = useState('临时航线');
  const [stops, setStops] = useState<RouteDraftStop[]>([]);
  const [undoStack, setUndoStack] = useState<RouteDraftStop[][]>([]);
  const [layoutPreset, setLayoutPreset] = useState<RouteLayoutPreset>('diagonal');
  const [layoutOffsets, setLayoutOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [selectedStopUid, setSelectedStopUid] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expandedPlanetId, setExpandedPlanetId] = useState<string | null>(null);
  const [hoveredBranchKey, setHoveredBranchKey] = useState<string | null>(null);
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const [draggingCandidate, setDraggingCandidate] = useState<CandidateItem | null>(null);
  const [insertPreviewIndex, setInsertPreviewIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Projected 2D screen coordinates for Spatial / Ghost UI overlays
  const [obsAnchors, setObsAnchors] = useState<Record<string, ScreenAnchor>>({});
  const [routeAnchors, setRouteAnchors] = useState<Record<string, ScreenAnchor>>({});
  const [dormantAnchor, setDormantAnchor] = useState<ScreenAnchor | null>(null);
  const [branchAnchors, setBranchAnchors] = useState<
    Array<{
      key: string;
      kind: 'planet' | 'task';
      id: string;
      title: string;
      color: string;
      x: number;
      y: number;
      visible: boolean;
      isExpanded?: boolean;
      isDimmed?: boolean;
      satCount?: number;
    }>
  >([]);
  const [segMidAnchors, setSegMidAnchors] = useState<Array<{ idx: number; x: number; y: number }>>([]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  // Seed initial demo draft once hydrated if empty so user immediately sees the star-chart stitching aesthetic
  const seededDemoRef = useRef(false);
  useEffect(() => {
    if (!hydrated || seededDemoRef.current || planets.length === 0) return;
    seededDemoRef.current = true;
    const p0 = planets[0];
    const p1 = planets[1];
    const sats0 = tasks.filter((t) => t.planetId === p0.id && t.placement === 'satellite');
    const sats1 = p1 ? tasks.filter((t) => t.planetId === p1.id && t.placement === 'satellite') : [];

    const initialStops: RouteDraftStop[] = [{ uid: makeUid(), targetKind: 'planet', targetId: p0.id }];
    if (sats0[0]) initialStops.push({ uid: makeUid(), targetKind: 'task', targetId: sats0[0].id });
    if (sats0[1]) initialStops.push({ uid: makeUid(), targetKind: 'task', targetId: sats0[1].id });
    if (p1) initialStops.push({ uid: makeUid(), targetKind: 'planet', targetId: p1.id });
    setStops(initialStops);

    // Seed 2 helpful candidate chips from remaining objects
    const initCands: CandidateItem[] = [];
    if (sats1[0]) initCands.push({ key: `task:${sats1[0].id}`, targetKind: 'task', targetId: sats1[0].id });
    if (planets[2]) initCands.push({ key: `planet:${planets[2].id}`, targetKind: 'planet', targetId: planets[2].id });
    setCandidates(initCands);
  }, [hydrated, planets, tasks]);

  // Rule scan findings (local deterministic memory cues)
  const findings = useMemo(
    () => runStationRuleScan(planets, tasks, new Date()),
    [planets, tasks, scanWaveTick]
  );
  const findingByTaskId = useMemo(() => new Map(findings.map((f) => [f.taskId, f])), [findings]);
  const urgentIds = useMemo(
    () => new Set(findings.filter((f) => f.category === 'due' || f.category === 'periodic').map((f) => f.taskId)),
    [findings]
  );
  const untouchedIds = useMemo(
    () => new Set(findings.filter((f) => f.category === 'untouched').map((f) => f.taskId)),
    [findings]
  );

  // Resolve metadata for any planet/task/suggestion
  const resolveMeta = (kind: 'planet' | 'task' | 'suggestion', id: string) => {
    if (kind === 'planet') {
      const p = planets.find((x) => x.id === id);
      const count = tasks.filter((t) => t.planetId === id && t.placement === 'satellite').length;
      return {
        title: p?.name ?? '已删除行星',
        sub: `行星情境 · ${count} 颗卫星`,
        color: p?.appearance.color ?? '#9BB9EB',
        visualKind: 'planet' as const,
        hasRing: p?.appearance.ring ?? false,
        seed: p?.appearance.seed ?? 42,
        reason: '完整情境节点',
      };
    }
    if (kind === 'suggestion') {
      const s = suggestions.find((x) => x.id === id);
      const host = s ? planets.find((p) => p.id === s.targetPlanetId) : undefined;
      return {
        title: s?.title ?? '潜在联想',
        sub: `AI 潜在线索 · ${host?.name ?? '深空'}`,
        color: '#C8B0E5',
        visualKind: 'ai' as const,
        hasRing: false,
        seed: 7001,
        reason: s?.reason || '未确认的 AI 联想，需先在主宇宙凝聚为正式待办',
      };
    }
    const t = tasks.find((x) => x.id === id);
    const host = t?.planetId ? planets.find((p) => p.id === t.planetId) : undefined;
    const finding = findingByTaskId.get(id);
    const isComet = t?.placement === 'comet';
    const kindText = isComet
      ? '游离彗星 · 未归属'
      : t?.kind === 'periodic'
        ? t.status === 'dormant'
          ? '周期卫星 · 休眠中'
          : '周期卫星 · 待处理'
        : t?.kind === 'composite'
          ? `复合星茧 · ${(t.steps ?? []).filter((s) => s.status === 'completed').length}/${(t.steps ?? []).length}`
          : '普通卫星';
    return {
      title: t?.title ?? '已删除任务',
      sub: `${host ? `${host.name} · ` : ''}${kindText}`,
      color: isComet ? '#DEC49C' : host?.appearance.color ?? '#9BB9EB',
      visualKind: (isComet ? 'comet' : t?.kind ?? 'normal') as 'normal' | 'periodic' | 'composite' | 'comet',
      hasRing: false,
      seed: Array.from(id).reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17),
      reason: finding?.reason ?? (isComet ? '待归属游离信号' : '活跃卫星任务'),
    };
  };

  // Route mutation helpers with Undo
  const commitStops = (next: RouteDraftStop[]) => {
    setUndoStack((prev) => [...prev.slice(-19), stops]);
    setStops(next);
  };

  const addStop = (item: { targetKind: 'planet' | 'task'; targetId: string }, insertAt?: number) => {
    if (item.targetKind === 'task' && stops.some((s) => s.targetKind === 'task' && s.targetId === item.targetId)) {
      showToast('该卫星已在当前航线中（不重复生成副本）');
      return;
    }
    const newStop: RouteDraftStop = { uid: makeUid(), targetKind: item.targetKind, targetId: item.targetId };
    const next = [...stops];
    if (insertAt !== undefined && insertAt >= 0 && insertAt <= next.length) {
      next.splice(insertAt, 0, newStop);
    } else {
      next.push(newStop);
    }
    commitStops(next);
    setSelectedStopUid(newStop.uid);
    // Remove from candidate pool once stitched into route
    setCandidates((prev) => prev.filter((c) => !(c.targetKind === item.targetKind && c.targetId === item.targetId)));
    // Trigger stitch reveal animation
    stitchRevealRef.current = 0.01;
  };

  const removeStop = (uid: string) => {
    commitStops(stops.filter((s) => s.uid !== uid));
    if (selectedStopUid === uid) setSelectedStopUid(null);
    stitchRevealRef.current = 0.25;
  };

  const moveStop = (uid: string, dir: -1 | 1) => {
    const idx = stops.findIndex((s) => s.uid === uid);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= stops.length) return;
    const next = [...stops];
    [next[idx], next[target]] = [next[target], next[idx]];
    commitStops(next);
    stitchRevealRef.current = 0.2;
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setStops(prev);
  };

  const toggleCandidate = (targetKind: 'planet' | 'task', targetId: string) => {
    const key = `${targetKind}:${targetId}`;
    setCandidates((prev) => {
      if (prev.some((c) => c.key === key)) {
        return prev.filter((c) => c.key !== key);
      }
      return [...prev, { key, targetKind, targetId }];
    });
  };

  const handleSaveRoute = async (andStartCruise = false) => {
    if (stops.length === 0) {
      showToast('请先点击末端休眠行星添加至少 1 个停靠点');
      return;
    }
    const nodes: EntityRef[] = stops.map((s) => ({ type: s.targetKind, id: s.targetId }));
    const name = routeTitle.trim() || '星途航线';
    createRoute(name, nodes);
    const latest = useUniverseStore.getState().routes;
    const created = latest[latest.length - 1];
    if (created) {
      await universeRepo.saveRoute(created);
    }
    showToast(`已保存航线「${name}」（${nodes.length} 站）`);
    if (andStartCruise && created) {
      if (embedded) {
        startRoute(created.id);
        onClose?.();
      } else {
        try {
          sessionStorage.setItem('youniverse_autostart_route', created.id);
        } catch {
          // ignore
        }
        window.location.href = '/';
      }
    }
  };

  // Keyboard support (§8: arrow reorder, delete, undo, escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'Escape' && pickerOpen) {
        e.preventDefault();
        closeStarBranch();
      } else if (mode === 'route' && selectedStopUid) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          moveStop(selectedStopUid, -1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          moveStop(selectedStopUid, 1);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeStop(selectedStopUid);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, selectedStopUid, stops, undoStack, pickerOpen]);

  // Star-Branch Spatial Selector open/close/select helpers with natural dispersion
  const openStarBranch = () => {
    setSelectedStopUid(null);
    setExpandedPlanetId(null);
    setHoveredBranchKey(null);
    bloomStateRef.current = { active: true, dispersing: false, progress: 0.01 };
    setPickerOpen(true);
  };

  const closeStarBranch = () => {
    if (!pickerOpen) return;
    setHoveredBranchKey(null);
    setExpandedPlanetId(null);
    bloomStateRef.current = { active: false, dispersing: true, progress: Math.max(0.01, bloomStateRef.current.progress) };
    setPickerOpen(false);
  };

  const selectFromStarBranch = (kind: 'planet' | 'task', id: string) => {
    if (kind === 'planet') {
      const sats = tasks.filter((t) => t.planetId === id && t.placement === 'satellite');
      if (sats.length > 0 && expandedPlanetId !== id) {
        // First click on a planet with satellites unfolds its satellite star-branch!
        setExpandedPlanetId(id);
        return;
      }
    }
    addStop({ targetKind: kind, targetId: id });
    closeStarBranch();
  };

  const openStarBranchRef = useRef(openStarBranch);
  const closeStarBranchRef = useRef(closeStarBranch);
  const selectFromStarBranchRef = useRef(selectFromStarBranch);
  openStarBranchRef.current = openStarBranch;
  closeStarBranchRef.current = closeStarBranch;
  selectFromStarBranchRef.current = selectFromStarBranch;

  // =========================================================================
  // THREE.JS DUAL-MODE PLANETARIUM + ROUTE ATELIER CANVAS ENGINE
  // =========================================================================
  const mountRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<StationMode>(mode);
  const filterRef = useRef<ObsFilter>(filter);
  const focusedObsRef = useRef<string | null>(focusedObsKey);
  const candidateKeysRef = useRef<Set<string>>(new Set());
  const selectedStopRef = useRef<string | null>(selectedStopUid);
  const insertPreviewRef = useRef<number | null>(insertPreviewIndex);
  const scanWaveRadiusRef = useRef<number>(0);
  const stitchRevealRef = useRef<number>(1.0);
  const obsOrbitRef = useRef({ yaw: 0.45, pitch: 0.36, dist: 24, target: new THREE.Vector3(0, 0, 0) });

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const obsGroupRef = useRef<THREE.Group | null>(null);
  const obsNodesRef = useRef<ObsNodeVisual[]>([]);
  const routeGroupRef = useRef<THREE.Group | null>(null);
  const routeNodeObjsRef = useRef<
    Array<{
      uid: string;
      pos: THREE.Vector3;
      group: THREE.Group;
      proxy: THREE.Mesh;
      halo: THREE.LineLoop;
    }>
  >([]);
  const routeFilamentsRef = useRef<Array<{ mesh: THREE.Mesh; material: THREE.ShaderMaterial }>>([]);
  const routeCurvesRef = useRef<THREE.CubicBezierCurve3[]>([]);
  const routeFlowPtsRef = useRef<{ points: THREE.Points; seeds: number[] } | null>(null);
  const dormantNodeRef = useRef<{ pos: THREE.Vector3; group: THREE.Group; proxy: THREE.Mesh; halo: THREE.LineLoop } | null>(null);
  const previewGroupRef = useRef<THREE.Group | null>(null);
  const bloomGroupRef = useRef<THREE.Group | null>(null);
  const bloomPreviewGroupRef = useRef<THREE.Group | null>(null);
  const bloomNodesRef = useRef<
    Array<{
      key: string;
      kind: 'planet' | 'task';
      id: string;
      title: string;
      color: string;
      targetOffset: THREE.Vector3;
      group: THREE.Group;
      proxy: THREE.Mesh;
      material: THREE.ShaderMaterial;
      isExpanded?: boolean;
      isDimmed?: boolean;
      satCount?: number;
    }>
  >([]);
  const bloomStateRef = useRef<{ active: boolean; dispersing: boolean; progress: number }>({
    active: false,
    dispersing: false,
    progress: 0,
  });
  const pickerOpenRef = useRef(pickerOpen);
  const hoveredBranchRef = useRef<string | null>(hoveredBranchKey);
  const draggingStopUidRef = useRef<string | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);
  useEffect(() => {
    focusedObsRef.current = focusedObsKey;
  }, [focusedObsKey]);
  useEffect(() => {
    candidateKeysRef.current = new Set(candidates.map((c) => c.key));
  }, [candidates]);
  useEffect(() => {
    selectedStopRef.current = selectedStopUid;
  }, [selectedStopUid]);
  useEffect(() => {
    insertPreviewRef.current = insertPreviewIndex;
  }, [insertPreviewIndex]);
  useEffect(() => {
    pickerOpenRef.current = pickerOpen;
  }, [pickerOpen]);
  useEffect(() => {
    hoveredBranchRef.current = hoveredBranchKey;
  }, [hoveredBranchKey]);

  // Trigger 3D spherical scan wave
  const triggerScanWave = () => {
    scanWaveRadiusRef.current = 0.2;
    setScanWaveTick((t) => t + 1);
    onTriggerMainScanWave?.();
    showToast(`空间站扫描完成 · 发现 ${findings.length} 处记忆信号`);
  };

  // Initialize WebGL renderer, bloom, starfield, scan sphere, pointer interaction & main RAF loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color().setRGB(0.0016, 0.002, 0.0034);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(46, container.clientWidth / container.clientHeight, 0.1, 2400);
    cameraRef.current = camera;

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.35,
      0.46,
      0.56
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const starfield = new Starfield();
    scene.add(starfield.group);

    // Expanding spherical particle scan wave (Observatory mode)
    const wavePts: number[] = [];
    const waveCol: number[] = [];
    const waveSz: number[] = [];
    const waveAl: number[] = [];
    const wavePh: number[] = [];
    const wRand = createSeededRandom(31415);
    const waveColor = new THREE.Color('#9BB9EB');
    for (let i = 0; i < 620; i++) {
      const u = wRand();
      const v = wRand();
      const th = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      wavePts.push(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
      waveCol.push(waveColor.r, waveColor.g, waveColor.b);
      waveSz.push(0.75 + wRand() * 0.45);
      waveAl.push(0.55 + wRand() * 0.35);
      wavePh.push(wRand() * Math.PI * 2);
    }
    const waveGeo = new THREE.BufferGeometry();
    waveGeo.setAttribute('position', new THREE.Float32BufferAttribute(wavePts, 3));
    waveGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(waveCol, 3));
    waveGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(waveSz, 1));
    waveGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(waveAl, 1));
    waveGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(wavePh, 1));
    const waveMat = createParticleMaterial({ opacity: 0.0, sizeScale: 0.72, breathAmp: 0.03 });
    const scanWaveMesh = new THREE.Points(waveGeo, waveMat);
    scanWaveMesh.visible = false;
    scene.add(scanWaveMesh);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const dragHit = new THREE.Vector3();
    let isOrbiting = false;
    let moved = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;

    const toNdc = (clientX: number, clientY: number) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - r.left) / r.width) * 2 - 1;
      pointerNdc.y = -((clientY - r.top) / r.height) * 2 + 1;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      downX = lastX = e.clientX;
      downY = lastY = e.clientY;
      moved = false;
      toNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);

      if (modeRef.current === 'route') {
        // Check active 3D Star-Branch Selector nodes first
        if (pickerOpenRef.current && bloomNodesRef.current.length > 0) {
          const bHits = raycaster.intersectObjects(
            bloomNodesRef.current.map((b) => b.proxy),
            false
          );
          if (bHits.length > 0) {
            const { branchKind, branchId } = bHits[0].object.userData as {
              branchKind: 'planet' | 'task';
              branchId: string;
            };
            selectFromStarBranchRef.current(branchKind, branchId);
            return;
          }
        }
        // Check unformed dormant planet at the tail of the route
        if (dormantNodeRef.current) {
          const dHits = raycaster.intersectObject(dormantNodeRef.current.proxy, false);
          if (dHits.length > 0) {
            if (pickerOpenRef.current) closeStarBranchRef.current();
            else openStarBranchRef.current();
            return;
          }
        }
        if (pickerOpenRef.current) {
          closeStarBranchRef.current();
          return;
        }
        const proxies = routeNodeObjsRef.current.map((n) => n.proxy);
        const hits = raycaster.intersectObjects(proxies, false);
        if (hits.length > 0) {
          const uid = hits[0].object.userData.stopUid as string;
          draggingStopUidRef.current = uid;
          setSelectedStopUid(uid);
          renderer.domElement.style.cursor = 'grabbing';
          return;
        }
      }
      isOrbiting = true;
    };

    const onMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) moved = true;

      if (draggingStopUidRef.current && modeRef.current === 'route') {
        // Position-only free drag (NEVER alters route order per §5.3!)
        toNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(dragPlane, dragHit)) {
          const uid = draggingStopUidRef.current;
          const idx = routeNodeObjsRef.current.findIndex((n) => n.uid === uid);
          const total = routeNodeObjsRef.current.length;
          if (idx >= 0) {
            const base = computeRouteStopBasePos(idx, total + 1, layoutPresetRef.current);
            setLayoutOffsets((prev) => ({
              ...prev,
              [uid]: {
                x: THREE.MathUtils.clamp(dragHit.x - base.x, -5.5, 5.5),
                y: THREE.MathUtils.clamp(dragHit.y - base.y, -4.0, 4.0),
              },
            }));
          }
        }
        return;
      }

      if (isOrbiting && modeRef.current === 'observatory') {
        obsOrbitRef.current.yaw -= (e.clientX - lastX) * 0.0055;
        obsOrbitRef.current.pitch = THREE.MathUtils.clamp(
          obsOrbitRef.current.pitch + (e.clientY - lastY) * 0.0055,
          -1.25,
          1.25
        );
      } else if (modeRef.current === 'route' && pickerOpenRef.current && bloomNodesRef.current.length > 0) {
        // Live 3D hover detection on Star-Branch nodes -> updates live curved preview filament!
        toNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const bHits = raycaster.intersectObjects(
          bloomNodesRef.current.map((b) => b.proxy),
          false
        );
        if (bHits.length > 0) {
          const key = bHits[0].object.userData.branchKey as string;
          if (hoveredBranchRef.current !== key) setHoveredBranchKey(key);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          if (hoveredBranchRef.current !== null) setHoveredBranchKey(null);
          renderer.domElement.style.cursor = 'default';
        }
      }
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onUp = (e: PointerEvent) => {
      if (draggingStopUidRef.current) {
        draggingStopUidRef.current = null;
        renderer.domElement.style.cursor = 'default';
        return;
      }
      isOrbiting = false;

      if (!moved) {
        toNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        if (modeRef.current === 'observatory') {
          const hits = raycaster.intersectObjects(
            obsNodesRef.current.map((n) => n.proxy),
            false
          );
          if (hits.length > 0) {
            const key = hits[0].object.userData.obsKey as string;
            setFocusedObsKey(key);
          } else {
            setFocusedObsKey(null);
          }
        } else {
          const hits = raycaster.intersectObjects(
            routeNodeObjsRef.current.map((n) => n.proxy),
            false
          );
          if (hits.length > 0) {
            setSelectedStopUid(hits[0].object.userData.stopUid as string);
          } else {
            setSelectedStopUid(null);
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (modeRef.current !== 'observatory') return;
      e.preventDefault();
      obsOrbitRef.current.dist = THREE.MathUtils.clamp(obsOrbitRef.current.dist * (1 + e.deltaY * 0.001), 7.5, 42);
    };

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloom.resolution.set(w, h);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastProjPush = 0;
    const smoothCamPos = new THREE.Vector3(10, 8, 22);
    const smoothLookAt = new THREE.Vector3(0, 0, 0);
    const tmpProj = new THREE.Vector3();

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const curMode = modeRef.current;
      if (obsGroupRef.current) obsGroupRef.current.visible = curMode === 'observatory';
      if (routeGroupRef.current) routeGroupRef.current.visible = curMode === 'route';
      if (previewGroupRef.current) previewGroupRef.current.visible = curMode === 'route';
      if (bloomGroupRef.current) bloomGroupRef.current.visible = curMode === 'route';
      if (bloomPreviewGroupRef.current) bloomPreviewGroupRef.current.visible = curMode === 'route';

      // Camera choreography: independent planetarium orbit vs Route Atelier vs gentle Star-Branch framing
      const desiredCam = new THREE.Vector3();
      const desiredLook = new THREE.Vector3();
      if (curMode === 'observatory') {
        const { yaw, pitch, dist, target } = obsOrbitRef.current;
        desiredCam.set(
          target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
          target.y + Math.sin(pitch) * dist,
          target.z + Math.cos(yaw) * Math.cos(pitch) * dist
        );
        desiredLook.copy(target);
      } else if (pickerOpenRef.current && dormantNodeRef.current) {
        // Gently pan toward the route tail so the radial Star-Branch has abundant negative space
        const dp = dormantNodeRef.current.pos;
        desiredCam.set(dp.x * 0.62, dp.y * 0.55 + 0.35, 14.8);
        desiredLook.set(dp.x * 0.68, dp.y * 0.55, 0);
      } else {
        desiredCam.set(Math.sin(elapsed * 0.14) * 0.35, 0.7 + Math.cos(elapsed * 0.11) * 0.18, 17.2);
        desiredLook.set(0, -0.1, 0);
      }
      smoothCamPos.lerp(desiredCam, 1 - Math.exp(-5.5 * dt));
      smoothLookAt.lerp(desiredLook, 1 - Math.exp(-5.5 * dt));
      camera.position.copy(smoothCamPos);
      camera.lookAt(smoothLookAt);

      // Update Observatory nodes + signal semantics + scan wave
      if (curMode === 'observatory') {
        if (scanWaveRadiusRef.current > 0) {
          scanWaveRadiusRef.current += dt * 14.5;
          const prog = scanWaveRadiusRef.current / 20;
          scanWaveMesh.visible = prog < 1;
          scanWaveMesh.scale.setScalar(scanWaveRadiusRef.current);
          waveMat.uniforms.uOpacity.value = Math.sin(Math.min(prog, 1) * Math.PI) * 0.55;
          waveMat.uniforms.uTime.value = elapsed;
          if (prog >= 1) {
            scanWaveRadiusRef.current = 0;
            scanWaveMesh.visible = false;
          }
        }

        const f = filterRef.current;
        const cSet = candidateKeysRef.current;
        const focKey = focusedObsRef.current;

        for (const node of obsNodesRef.current) {
          node.material.uniforms.uTime.value = elapsed;
          node.points.rotation.y += dt * (node.category === 'planet' ? 0.14 : 0.28);

          // Non-destructive filter emphasis (never hides/deletes unmatched objects!)
          const matches =
            f === 'all' ||
            (f === 'periodic' && node.category === 'periodic') ||
            (f === 'due' && node.isUrgent) ||
            (f === 'comet' && node.category === 'comet');

          const isFocused = focKey === node.key;
          const isCand = cSet.has(node.key);
          const targetOpacity = matches || isFocused || isCand ? 0.94 : 0.22;
          node.material.uniforms.uOpacity.value = THREE.MathUtils.lerp(
            node.material.uniforms.uOpacity.value as number,
            targetOpacity,
            1 - Math.exp(-6 * dt)
          );

          const haloMat = node.haloRing.material as THREE.LineBasicMaterial;
          haloMat.opacity = isFocused ? 0.85 : isCand ? 0.62 : 0.0;
          node.haloRing.lookAt(camera.position);

          if (node.pulseRing) {
            node.pulseRing.lookAt(camera.position);
            const pCycle = (elapsed * (node.isUrgent ? 0.85 : 0.42)) % 1;
            node.pulseRing.scale.setScalar(0.85 + pCycle * 0.9);
            (node.pulseRing.material as THREE.LineBasicMaterial).opacity =
              Math.sin(pCycle * Math.PI) * (matches ? 0.52 : 0.12);
          }
        }
      } else {
        // Update Route Atelier 3D nodes + orbital stitching filaments + directional stardust flow
        stitchRevealRef.current = Math.min(1, stitchRevealRef.current + dt * 1.45);
        for (const fObj of routeFilamentsRef.current) {
          fObj.material.uniforms.uTime.value = elapsed;
          fObj.material.uniforms.uReveal.value = stitchRevealRef.current;
        }
        for (const nObj of routeNodeObjsRef.current) {
          nObj.group.children.forEach((ch) => {
            if (ch instanceof THREE.Points) {
              ch.rotation.y += dt * 0.25;
              const m = ch.material as THREE.ShaderMaterial;
              if (m.uniforms?.uTime) m.uniforms.uTime.value = elapsed;
            }
          });
          nObj.halo.lookAt(camera.position);
          const sel = selectedStopRef.current === nObj.uid;
          (nObj.halo.material as THREE.LineBasicMaterial).opacity = sel ? 0.85 : 0.22;
          nObj.halo.scale.setScalar(sel ? 1.15 + Math.sin(elapsed * 3) * 0.05 : 1.0);
        }

        // Animate dormant unformed planet at the route tail
        if (dormantNodeRef.current) {
          const dNode = dormantNodeRef.current;
          dNode.group.children.forEach((ch) => {
            if (ch instanceof THREE.Points) {
              ch.rotation.y += dt * 0.14;
              const m = ch.material as THREE.ShaderMaterial;
              if (m.uniforms?.uTime) m.uniforms.uTime.value = elapsed;
            }
          });
          dNode.halo.lookAt(camera.position);
          const breathe = 0.96 + Math.sin(elapsed * 1.8) * 0.05;
          dNode.halo.scale.setScalar(breathe);
        }

        // Animate 3D Star-Branch Spatial Selector bloom & natural stardust dispersion
        const bs = bloomStateRef.current;
        if (bloomGroupRef.current && (bs.active || bs.dispersing)) {
          if (bs.active) {
            bs.progress = Math.min(1, bs.progress + dt * 2.8);
          } else if (bs.dispersing) {
            bs.progress = Math.max(0, bs.progress - dt * 2.8);
            if (bs.progress <= 0.001) {
              bs.dispersing = false;
              bloomGroupRef.current.visible = false;
            }
          }
          const ease = 1 - Math.pow(1 - bs.progress, 3);
          const disperseDrift = bs.dispersing ? 1 + (1 - bs.progress) * 0.34 : ease;
          // Smoothly fade concentric rings & twig lines along with the stardust dispersion
          bloomGroupRef.current.traverse((obj) => {
            if ((obj instanceof THREE.Line || obj instanceof THREE.LineLoop) && obj.userData.baseOpacity !== undefined) {
              const mat = obj.material as THREE.LineBasicMaterial;
              mat.opacity = (obj.userData.baseOpacity as number) * bs.progress;
            }
          });
          for (const bNode of bloomNodesRef.current) {
            bNode.group.position.copy(bNode.targetOffset).multiplyScalar(disperseDrift);
            bNode.group.children.forEach((ch) => {
              if (ch instanceof THREE.Points) {
                ch.rotation.y += dt * 0.28;
              }
            });
            const isHov = hoveredBranchRef.current === bNode.key;
            const baseOp = bNode.isDimmed ? 0.24 : isHov ? 1.0 : 0.88;
            bNode.material.uniforms.uOpacity.value = baseOp * bs.progress;
            bNode.material.uniforms.uTime.value = elapsed;
            const targetScale = isHov ? 1.18 : bNode.isExpanded ? 1.12 : bNode.isDimmed ? 0.84 : 1.0;
            bNode.group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 1 - Math.exp(-8 * dt));
          }
        }
        if (bloomPreviewGroupRef.current) {
          bloomPreviewGroupRef.current.traverse((o) => {
            if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && o.material.uniforms?.uTime) {
              o.material.uniforms.uTime.value = elapsed;
            }
          });
        }

        // Directional stardust motes gliding along each stitched curve
        if (routeFlowPtsRef.current && routeCurvesRef.current.length > 0) {
          const { points, seeds } = routeFlowPtsRef.current;
          const posAttr = points.geometry.attributes.position as THREE.BufferAttribute;
          const curves = routeCurvesRef.current;
          for (let i = 0; i < seeds.length; i++) {
            const cIdx = i % curves.length;
            const u = (elapsed * 0.24 + seeds[i]) % 1;
            const pt = curves[cIdx].getPoint(u);
            posAttr.setXYZ(i, pt.x, pt.y, pt.z);
          }
          posAttr.needsUpdate = true;
          (points.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
        }
      }

      // Throttled 3D -> 2D anchor projection for Spatial / Ghost UI labels
      if (now - lastProjPush >= 34) {
        lastProjPush = now;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (curMode === 'observatory') {
          const next: Record<string, ScreenAnchor> = {};
          for (const node of obsNodesRef.current) {
            tmpProj.copy(node.group.position).project(camera);
            next[node.key] = {
              key: node.key,
              x: (tmpProj.x * 0.5 + 0.5) * w,
              y: (-tmpProj.y * 0.5 + 0.5) * h,
              visible: tmpProj.z > -1 && tmpProj.z < 1,
            };
          }
          setObsAnchors(next);
        } else {
          const next: Record<string, ScreenAnchor> = {};
          for (const nObj of routeNodeObjsRef.current) {
            tmpProj.copy(nObj.pos).project(camera);
            next[nObj.uid] = {
              key: nObj.uid,
              x: (tmpProj.x * 0.5 + 0.5) * w,
              y: (-tmpProj.y * 0.5 + 0.5) * h,
              visible: tmpProj.z > -1 && tmpProj.z < 1,
            };
          }
          setRouteAnchors(next);

          if (dormantNodeRef.current) {
            tmpProj.copy(dormantNodeRef.current.pos).project(camera);
            setDormantAnchor({
              key: '__dormant_add__',
              x: (tmpProj.x * 0.5 + 0.5) * w,
              y: (-tmpProj.y * 0.5 + 0.5) * h,
              visible: tmpProj.z > -1 && tmpProj.z < 1,
            });
          } else {
            setDormantAnchor(null);
          }

          // Project 3D Star-Branch candidate labels
          if (pickerOpenRef.current && bloomGroupRef.current && bloomNodesRef.current.length > 0) {
            const origin = bloomGroupRef.current.position;
            const bAnchors = bloomNodesRef.current.map((b) => {
              tmpProj.copy(origin).add(b.group.position).project(camera);
              return {
                key: b.key,
                kind: b.kind,
                id: b.id,
                title: b.title,
                color: b.color,
                x: (tmpProj.x * 0.5 + 0.5) * w,
                y: (-tmpProj.y * 0.5 + 0.5) * h,
                visible: tmpProj.z > -1 && tmpProj.z < 1,
                isExpanded: b.isExpanded,
                isDimmed: b.isDimmed,
                satCount: b.satCount,
              };
            });
            setBranchAnchors(bAnchors);
          } else {
            setBranchAnchors((prev) => (prev.length === 0 ? prev : []));
          }

          const mids: Array<{ idx: number; x: number; y: number }> = [];
          routeCurvesRef.current.forEach((curve, idx) => {
            const mid = curve.getPoint(0.5);
            tmpProj.copy(mid).project(camera);
            if (tmpProj.z > -1 && tmpProj.z < 1) {
              mids.push({
                idx,
                x: (tmpProj.x * 0.5 + 0.5) * w,
                y: (-tmpProj.y * 0.5 + 0.5) * h,
              });
            }
          });
          setSegMidAnchors(mids);
        }
      }

      starfield.update(elapsed);
      composer.render();
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      waveGeo.dispose();
      waveMat.dispose();
      starfield.dispose();
      composer.dispose();
      renderer.dispose();
      if (dom.parentElement === container) container.removeChild(dom);
    };
  }, []);

  const layoutPresetRef = useRef<RouteLayoutPreset>(layoutPreset);
  useEffect(() => {
    layoutPresetRef.current = layoutPreset;
  }, [layoutPreset]);

  // Rebuild Observatory 3D Projection whenever universe entities change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (obsGroupRef.current) {
      scene.remove(obsGroupRef.current);
      obsGroupRef.current.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
    }
    const built = buildObservatoryProjection(galaxies, planets, tasks, suggestions, urgentIds, untouchedIds);
    built.group.visible = modeRef.current === 'observatory';
    scene.add(built.group);
    obsGroupRef.current = built.group;
    obsNodesRef.current = built.nodes;
  }, [galaxies, planets, tasks, suggestions, urgentIds, untouchedIds]);

  // Rebuild Route Atelier 3D Star-Map + Orbital Stitching Filaments whenever stops / layout change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (routeGroupRef.current) {
      scene.remove(routeGroupRef.current);
      routeGroupRef.current.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
    }

    const rGroup = new THREE.Group();
    rGroup.visible = modeRef.current === 'route';
    const builtNodes: typeof routeNodeObjsRef.current = [];
    const builtFilaments: typeof routeFilamentsRef.current = [];
    const builtCurves: THREE.CubicBezierCurve3[] = [];

    const totalSlots = stops.length + 1; // Reserve final slot for the unformed dormant planet
    stops.forEach((stop, idx) => {
      const meta = resolveMeta(stop.targetKind, stop.targetId);
      const base = computeRouteStopBasePos(idx, totalSlots, layoutPreset);
      const off = layoutOffsets[stop.uid] ?? { x: 0, y: 0 };
      const pos = new THREE.Vector3(base.x + off.x, base.y + off.y, base.z);

      const holder = new THREE.Group();
      holder.position.copy(pos);

      const { points } = createMiniCelestialPoints(meta.visualKind, meta.color, meta.seed, {
        radiusScale: meta.visualKind === 'planet' ? 0.92 : 1.08,
        hasRing: meta.hasRing,
      });
      holder.add(points);

      const halo = createCircleRing(meta.visualKind === 'planet' ? 1.32 : 0.92, meta.color, 0.25);
      holder.add(halo);

      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 12, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.userData = { stopUid: stop.uid };
      holder.add(proxy);

      rGroup.add(holder);
      builtNodes.push({ uid: stop.uid, pos, group: holder, proxy, halo });
    });

    // Stitch curved light filaments between consecutive stops
    for (let i = 0; i < builtNodes.length - 1; i++) {
      const curve = createStitchCurve(builtNodes[i].pos, builtNodes[i + 1].pos, i);
      builtCurves.push(curve);
      const fil = createStitchFilamentMesh(curve, false);
      rGroup.add(fil.mesh);
      builtFilaments.push(fil);
    }

    // Unformed Dormant Planet at the tail end of the route (extra breathing room so radial Star-Branch never overlaps last stop)
    const dormantBase = computeRouteStopBasePos(stops.length, totalSlots, layoutPreset);
    const dormantPos = dormantBase.clone().add(new THREE.Vector3(stops.length > 0 ? 0.95 : 0, 0, 0));
    const dHolder = new THREE.Group();
    dHolder.position.copy(dormantPos);
    const { points: dPts } = createMiniCelestialPoints('dormant', '#8BA4C9', 99017, { radiusScale: 0.92 });
    dHolder.add(dPts);
    const dHalo = createCircleRing(1.06, '#9BB9EB', 0.34, true);
    dHolder.add(dHalo);
    const dProxy = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    dProxy.userData = { isDormantAdd: true };
    dHolder.add(dProxy);
    rGroup.add(dHolder);
    dormantNodeRef.current = { pos: dormantPos, group: dHolder, proxy: dProxy, halo: dHalo };

    // Whisper-faint dashed ghost tether from last stop to the dormant planet
    if (builtNodes.length > 0) {
      const lastPos = builtNodes[builtNodes.length - 1].pos;
      const ghostCurve = createStitchCurve(lastPos, dormantPos, builtNodes.length);
      const ghostGeo = new THREE.BufferGeometry().setFromPoints(ghostCurve.getPoints(32));
      const ghostMat = new THREE.LineDashedMaterial({
        color: 0x8ea9d4,
        transparent: true,
        opacity: 0.34,
        dashSize: 0.22,
        gapSize: 0.2,
        depthWrite: false,
      });
      const ghostLine = new THREE.Line(ghostGeo, ghostMat);
      ghostLine.computeLineDistances();
      rGroup.add(ghostLine);
    }

    // Flowing directional stardust motes along stitched route
    if (builtCurves.length > 0) {
      const flowCount = builtCurves.length * 14;
      const fPos = new Float32Array(flowCount * 3);
      const fCol = new Float32Array(flowCount * 3);
      const fSz = new Float32Array(flowCount);
      const fAl = new Float32Array(flowCount);
      const fPh = new Float32Array(flowCount);
      const seeds: number[] = [];
      const cA = new THREE.Color('#E8F1FF');
      const cB = new THREE.Color('#B8D8C3');
      for (let i = 0; i < flowCount; i++) {
        seeds.push((i / flowCount) * 1.0 + (i % 3) * 0.08);
        const c = cA.clone().lerp(cB, (i % 5) / 5);
        fCol[i * 3] = c.r;
        fCol[i * 3 + 1] = c.g;
        fCol[i * 3 + 2] = c.b;
        fSz[i] = 0.72;
        fAl[i] = 0.85;
        fPh[i] = i * 0.7;
      }
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
      fGeo.setAttribute('aColor', new THREE.BufferAttribute(fCol, 3));
      fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSz, 1));
      fGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fAl, 1));
      fGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPh, 1));
      const fMat = createParticleMaterial({ opacity: 0.9, sizeScale: 0.75, breathAmp: 0.05 });
      const fPts = new THREE.Points(fGeo, fMat);
      rGroup.add(fPts);
      routeFlowPtsRef.current = { points: fPts, seeds };
    } else {
      routeFlowPtsRef.current = null;
    }

    scene.add(rGroup);
    routeGroupRef.current = rGroup;
    routeNodeObjsRef.current = builtNodes;
    routeFilamentsRef.current = builtFilaments;
    routeCurvesRef.current = builtCurves;
  }, [stops, layoutPreset, layoutOffsets, planets, tasks]);

  // Insertion split-and-stitch preview curve when hovering/dragging candidate onto a segment
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (previewGroupRef.current) {
      scene.remove(previewGroupRef.current);
      previewGroupRef.current.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
      previewGroupRef.current = null;
    }
    if (insertPreviewIndex === null || !routeCurvesRef.current[insertPreviewIndex]) return;

    const pGroup = new THREE.Group();
    const curve = routeCurvesRef.current[insertPreviewIndex];
    const mid = curve.getPoint(0.5).clone().add(new THREE.Vector3(0, 0.85, 0.4));
    const a = routeNodeObjsRef.current[insertPreviewIndex]?.pos;
    const b = routeNodeObjsRef.current[insertPreviewIndex + 1]?.pos;
    if (a && b) {
      const c1 = createStitchCurve(a, mid, 0);
      const c2 = createStitchCurve(mid, b, 1);
      pGroup.add(createStitchFilamentMesh(c1, true).mesh);
      pGroup.add(createStitchFilamentMesh(c2, true).mesh);
      const ghostRing = createCircleRing(0.68, '#B8D8C3', 0.85, true);
      ghostRing.position.copy(mid);
      pGroup.add(ghostRing);
    }
    scene.add(pGroup);
    previewGroupRef.current = pGroup;
  }, [insertPreviewIndex]);

  // =========================================================================
  // 3D STAR-BRANCH SPATIAL SELECTOR (Concentric Rings + Radial Planet Bloom + Satellite Twig Fan)
  // =========================================================================
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (bloomGroupRef.current) {
      scene.remove(bloomGroupRef.current);
      bloomGroupRef.current.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
      bloomGroupRef.current = null;
      bloomNodesRef.current = [];
    }

    if (!pickerOpen && !bloomStateRef.current.dispersing) return;
    if (!dormantNodeRef.current) return;

    const origin = dormantNodeRef.current.pos.clone();
    const bGroup = new THREE.Group();
    bGroup.position.copy(origin);
    bGroup.visible = modeRef.current === 'route';

    // Delicate concentric astronomical rings around the dormant '+' hub (fade cleanly on dispersion)
    const innerRing = createCircleRing(1.26, '#DCE8FA', 0.16, false);
    innerRing.userData.baseOpacity = 0.16;
    const outerDashed = createCircleRing(2.26, '#9BB9EB', 0.34, true);
    outerDashed.userData.baseOpacity = 0.34;
    const hubRing = createCircleRing(0.42, '#E8F1FF', 0.52, false);
    hubRing.userData.baseOpacity = 0.52;
    bGroup.add(innerRing, outerDashed, hubRing);

    const built: typeof bloomNodesRef.current = [];
    const ringRadius = 2.26;

    planets.forEach((p, idx) => {
      // Arrange cleanly starting at top (90 deg) clockwise: Top -> Right -> Bottom -> Left
      const angle = Math.PI / 2 - (idx / Math.max(1, planets.length)) * Math.PI * 2;
      const offset = new THREE.Vector3(Math.cos(angle) * ringRadius, Math.sin(angle) * ringRadius, 0.25);

      const isExpanded = expandedPlanetId === p.id;
      const isDimmed = expandedPlanetId !== null && !isExpanded;
      const sats = tasks.filter((t) => t.planetId === p.id && t.placement === 'satellite');

      const holder = new THREE.Group();
      const curScale = bloomStateRef.current.progress || 0.01;
      holder.position.copy(offset).multiplyScalar(curScale);

      const { points, material } = createMiniCelestialPoints('planet', p.appearance.color, p.appearance.seed, {
        radiusScale: 0.62,
        hasRing: p.appearance.ring,
      });
      holder.add(points);

      if (isExpanded) {
        const expHalo = createCircleRing(0.84, p.appearance.color, 0.55, false);
        holder.add(expHalo);
      }

      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(0.82, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.userData = { branchKey: `planet:${p.id}`, branchKind: 'planet', branchId: p.id };
      holder.add(proxy);

      bGroup.add(holder);
      built.push({
        key: `planet:${p.id}`,
        kind: 'planet',
        id: p.id,
        title: p.name,
        color: p.appearance.color,
        targetOffset: offset,
        group: holder,
        proxy,
        material,
        isExpanded,
        isDimmed,
        satCount: sats.length,
      });

      // Level 2: If this planet is expanded, fan out its satellites as a graceful outward Star-Branch!
      if (isExpanded && sats.length > 0) {
        const outDir = angle;
        const spreadSpan = Math.min(Math.PI * 0.72, Math.max(0.55, (sats.length - 1) * 0.44));
        const satRadius = 1.92;

        sats.forEach((sat, sIdx) => {
          const frac = sats.length === 1 ? 0 : sIdx / (sats.length - 1) - 0.5;
          const sAng = outDir + frac * spreadSpan;
          const satOffset = new THREE.Vector3(
            offset.x + Math.cos(sAng) * satRadius,
            offset.y + Math.sin(sAng) * satRadius,
            0.35
          );

          // Delicate curved starlight twig from expanded planet -> satellite
          const twigCurve = createStitchCurve(offset, satOffset, sIdx);
          const twigGeo = new THREE.BufferGeometry().setFromPoints(twigCurve.getPoints(24));
          const twigMat = new THREE.LineBasicMaterial({
            color: new THREE.Color(p.appearance.color),
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
          });
          const twigLine = new THREE.Line(twigGeo, twigMat);
          twigLine.userData.baseOpacity = 0.36;
          bGroup.add(twigLine);

          const sHolder = new THREE.Group();
          sHolder.position.copy(satOffset);
          const seed = Array.from(sat.id).reduce((a, ch) => a * 31 + ch.charCodeAt(0), 19);
          const { points: sPts, material: sMat } = createMiniCelestialPoints(sat.kind, p.appearance.color, seed, {
            radiusScale: 0.68,
          });
          sHolder.add(sPts);

          const sProxy = new THREE.Mesh(
            new THREE.SphereGeometry(0.65, 10, 10),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          sProxy.userData = { branchKey: `task:${sat.id}`, branchKind: 'task', branchId: sat.id };
          sHolder.add(sProxy);

          bGroup.add(sHolder);
          built.push({
            key: `task:${sat.id}`,
            kind: 'task',
            id: sat.id,
            title: sat.title,
            color: p.appearance.color,
            targetOffset: satOffset,
            group: sHolder,
            proxy: sProxy,
            material: sMat,
          });
        });
      }
    });

    scene.add(bGroup);
    bloomGroupRef.current = bGroup;
    bloomNodesRef.current = built;
  }, [pickerOpen, expandedPlanetId, planets, tasks, layoutPreset]);

  // Live Curved Luminous Preview Filament from last route stop -> hovered Star-Branch destination!
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (bloomPreviewGroupRef.current) {
      scene.remove(bloomPreviewGroupRef.current);
      bloomPreviewGroupRef.current.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
      bloomPreviewGroupRef.current = null;
    }

    if (!pickerOpen || !hoveredBranchKey || !bloomGroupRef.current) return;
    const targetNode = bloomNodesRef.current.find((b) => b.key === hoveredBranchKey);
    if (!targetNode) return;

    const endWorld = bloomGroupRef.current.position.clone().add(targetNode.targetOffset);
    const startWorld =
      routeNodeObjsRef.current.length > 0
        ? routeNodeObjsRef.current[routeNodeObjsRef.current.length - 1].pos.clone()
        : bloomGroupRef.current.position.clone();

    const pGroup = new THREE.Group();
    const curve = createStitchCurve(startWorld, endWorld, routeNodeObjsRef.current.length);
    const fil = createStitchFilamentMesh(curve, true);
    pGroup.add(fil.mesh);
    scene.add(pGroup);
    bloomPreviewGroupRef.current = pGroup;
  }, [pickerOpen, hoveredBranchKey, expandedPlanetId]);

  // Helper to focus camera onto an Observatory node
  const focusObservatoryNode = (key: string) => {
    setFocusedObsKey(key);
    const node = obsNodesRef.current.find((n) => n.key === key);
    if (node) {
      obsOrbitRef.current.target.copy(node.basePos);
      obsOrbitRef.current.dist = 9.5;
    }
  };

  const resetPanorama = () => {
    setFocusedObsKey(null);
    obsOrbitRef.current.target.set(0, 0, 0);
    obsOrbitRef.current.dist = 24;
  };

  // Focused Observatory item details
  const focusedObsMeta = useMemo(() => {
    if (!focusedObsKey) return null;
    const [kind, ...rest] = focusedObsKey.split(':');
    const id = rest.join(':');
    if (kind !== 'planet' && kind !== 'task' && kind !== 'suggestion') return null;
    return {
      key: focusedObsKey,
      kind: kind as 'planet' | 'task' | 'suggestion',
      id,
      ...resolveMeta(kind as 'planet' | 'task' | 'suggestion', id),
    };
  }, [focusedObsKey, planets, tasks, suggestions, findings]);

  const selectedStopIdx = selectedStopUid ? stops.findIndex((s) => s.uid === selectedStopUid) : -1;
  const selectedStop = selectedStopIdx >= 0 ? stops[selectedStopIdx] : null;

  return (
    <div
      className="station-aperture-enter"
      style={{
        position: embedded ? 'fixed' : 'relative',
        inset: embedded ? 0 : undefined,
        width: '100vw',
        height: '100vh',
        zIndex: embedded ? 38 : undefined,
        background: '#050609',
        overflow: 'hidden',
      }}
    >
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Console Power-Up Horizontal Calibration Scanline */}
      <div
        className="station-console-scan"
        style={{
          position: 'fixed',
          left: 10,
          right: 10,
          top: 0,
          height: 2,
          pointerEvents: 'none',
          zIndex: 45,
          background:
            'linear-gradient(90deg, transparent 0%, rgba(155, 185, 235, 0.72) 50%, transparent 100%)',
          boxShadow: '0 0 28px 6px rgba(155, 185, 235, 0.28)',
        }}
      />

      {/* Space Station Observatory Viewport Perimeter Frame FX */}
      <div
        className="station-viewport-frame"
        style={{
          position: 'fixed',
          inset: 10,
          borderRadius: 22,
          pointerEvents: 'none',
          zIndex: 19,
        }}
      >
        {/* Four Ultra-Fine Astronomical Corner Reticle Brackets */}
        {(
          [
            { top: -1, left: -1, rot: 0 },
            { top: -1, right: -1, rot: 90 },
            { bottom: -1, right: -1, rot: 180 },
            { bottom: -1, left: -1, rot: 270 },
          ] as const
        ).map((c, i) => (
          <svg
            key={i}
            width="28"
            height="28"
            viewBox="0 0 28 28"
            style={{
              position: 'absolute',
              ...('top' in c ? { top: c.top } : {}),
              ...('bottom' in c ? { bottom: c.bottom } : {}),
              ...('left' in c ? { left: c.left } : {}),
              ...('right' in c ? { right: c.right } : {}),
              transform: `rotate(${c.rot}deg)`,
              opacity: 0.62,
            }}
          >
            <path
              d="M 1 22 L 1 12 Q 1 1 12 1 L 22 1"
              fill="none"
              stroke={mode === 'observatory' ? '#9BB9EB' : '#B8D8C3'}
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <circle cx="5.5" cy="5.5" r="1" fill="#E8F1FF" opacity="0.65" />
          </svg>
        ))}
      </div>

      {/* =====================================================================
          TOP MINIMAL SPATIAL HEADER (Zero Heavy Panels)
      ===================================================================== */}
      <div
        className="station-console-top"
        style={{
          position: 'fixed',
          top: 20,
          left: 26,
          right: 26,
          zIndex: 25,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        {/* Left: Dedicated Space Station Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}>
          <span
            className="font-serif-title"
            style={{
              fontSize: 27,
              color: '#F2F6FD',
              lineHeight: 1,
              letterSpacing: '0.08em',
              textShadow: '0 2px 16px rgba(0, 0, 0, 0.9)',
            }}
          >
            空间站
          </span>
        </div>

        {/* Right: Clean 2-Mode Switcher (观测 / 航线) + Return */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}>
          <div
            className="liquid-glass liquid-glass-air"
            style={{
              borderRadius: 999,
              padding: 3,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 2,
            }}
          >
            <button
              type="button"
              data-station-tour="observatory-btn"
              onClick={() => setMode('observatory')}
              style={{
                background: mode === 'observatory' ? 'rgba(155, 185, 235, 0.22)' : 'transparent',
                border: 'none',
                borderRadius: 999,
                padding: '5px 15px',
                color: mode === 'observatory' ? '#F5F8FD' : '#8A96A6',
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 260ms var(--ease-liquid)',
              }}
            >
              <Radar size={12} /> 观测
            </button>
            <button
              type="button"
              data-station-tour="route-btn"
              onClick={() => setMode('route')}
              style={{
                background: mode === 'route' ? 'rgba(184, 216, 195, 0.2)' : 'transparent',
                border: 'none',
                borderRadius: 999,
                padding: '5px 15px',
                color: mode === 'route' ? '#F5F8FD' : '#8A96A6',
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 260ms var(--ease-liquid)',
              }}
            >
              <RouteIcon size={12} /> 航线
              {candidates.length > 0 && (
                <span
                  className="font-mono-tech"
                  style={{
                    fontSize: 11.5,
                    color: '#B8D8C3',
                    background: 'rgba(184,216,195,0.16)',
                    borderRadius: 999,
                    padding: '1px 6px',
                  }}
                >
                  +{candidates.length}
                </span>
              )}
            </button>
          </div>

          {embedded ? (
            <button
              type="button"
              onClick={onClose}
              className="ghost-btn"
              style={{ fontSize: 13.5, color: 'rgba(225,232,239,0.78)' }}
            >
              <ArrowLeft size={13} /> 返回主宇宙
            </button>
          ) : (
            <a
              href="/"
              className="ghost-btn"
              style={{ textDecoration: 'none', fontSize: 13.5, color: 'rgba(225,232,239,0.78)' }}
            >
              <ArrowLeft size={13} /> 返回主宇宙
            </a>
          )}
        </div>
      </div>

      {/* =====================================================================
          MODE 1: UNIVERSE OBSERVATORY (Ghost UI + 3D Miniature Cosmos)
      ===================================================================== */}
      {mode === 'observatory' && (
        <>
          {/* Planetarium Spatial Labels (Planets always softly labeled; satellites appear on focus/filter) */}
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 12 }}>
            {planets.map((p) => {
              const anc = obsAnchors[`planet:${p.id}`];
              if (!anc?.visible) return null;
              const isCand = candidates.some((c) => c.key === `planet:${p.id}`);
              return (
                <div
                  key={p.id}
                  style={{
                    position: 'absolute',
                    left: anc.x,
                    top: anc.y - 26,
                    transform: 'translate(-50%, -100%)',
                    textAlign: 'center',
                    textShadow: '0 2px 12px rgba(3,4,6,0.95)',
                  }}
                >
                  <div style={{ fontSize: 12.5, color: '#EBF1FA', letterSpacing: '0.06em' }}>
                    {p.name}
                    {isCand && <span style={{ color: '#B8D8C3', marginLeft: 5 }}>●</span>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Focused Celestial Spatial Callout (Attached directly near the 3D object) */}
          {focusedObsMeta && obsAnchors[focusedObsMeta.key]?.visible && (
            <div
              className="liquid-glass liquid-glass-air liquid-enter"
              style={{
                position: 'fixed',
                left: Math.min(window.innerWidth - 290, Math.max(24, obsAnchors[focusedObsMeta.key].x + 26)),
                top: Math.min(window.innerHeight - 190, Math.max(84, obsAnchors[focusedObsMeta.key].y - 40)),
                width: 260,
                borderRadius: 20,
                padding: '14px 16px',
                zIndex: 24,
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="font-mono-tech" style={{ fontSize: 11.5, color: focusedObsMeta.color, letterSpacing: '0.12em' }}>
                  {focusedObsMeta.sub}
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  style={{ padding: 2 }}
                  onClick={() => setFocusedObsKey(null)}
                >
                  <X size={12} />
                </button>
              </div>
              <div className="font-serif-title" style={{ fontSize: 22, color: '#F5F8FD', lineHeight: 1.15 }}>
                {focusedObsMeta.title}
              </div>
              <div style={{ fontSize: 13, color: 'rgba(225,232,239,0.68)', lineHeight: 1.5 }}>
                {focusedObsMeta.reason}
              </div>

              {focusedObsMeta.kind !== 'suggestion' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className={`liquid-chip ${candidates.some((c) => c.key === focusedObsMeta.key) ? 'is-active' : ''}`}
                    style={{ padding: '4px 12px', fontSize: 13 }}
                    onClick={() => toggleCandidate(focusedObsMeta.kind as 'planet' | 'task', focusedObsMeta.id)}
                  >
                    {candidates.some((c) => c.key === focusedObsMeta.key) ? (
                      <>
                        <Check size={11} /> 已入航线候选
                      </>
                    ) : (
                      <>
                        <Plus size={11} /> 加入航线候选
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="font-mono-tech" style={{ fontSize: 12, color: '#C8B0E5', marginTop: 2 }}>
                  AI 潜在信号 · 确认凝聚后可入航线
                </div>
              )}
            </div>
          )}

          {/* Top-Left Whisper-Quiet Signal Filter */}
          <div
            style={{
              position: 'fixed',
              top: 72,
              left: 26,
              zIndex: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            {FILTER_LABELS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    borderBottom: active ? '1px solid #9BB9EB' : '1px solid transparent',
                    padding: '4px 2px',
                    fontSize: 12.5,
                    color: active ? '#F5F8FD' : '#798594',
                    cursor: 'pointer',
                    letterSpacing: '0.04em',
                    transition: 'color 220ms ease',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Prominent Bottom-Center Spherical Scan Wave Trigger */}
          <div
            className="station-console-bottom"
            style={{
              position: 'fixed',
              bottom: 26,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 22,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <button
              type="button"
              className="liquid-glass liquid-btn"
              onClick={triggerScanWave}
              style={{
                borderRadius: 999,
                padding: '11px 24px',
                color: '#F5F8FD',
                fontSize: 13.5,
                letterSpacing: '0.08em',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                borderColor: 'rgba(155, 185, 235, 0.36)',
                boxShadow: '0 10px 32px rgba(0, 0, 0, 0.5), 0 0 24px rgba(155, 185, 235, 0.16)',
              }}
            >
              <Radar size={15} color="#9BB9EB" />
              <span>发射扫描波</span>
              <span
                className="font-mono-tech"
                style={{
                  fontSize: 12,
                  color: '#B8D8C3',
                  background: 'rgba(184, 216, 195, 0.14)',
                  borderRadius: 999,
                  padding: '2px 8px',
                }}
              >
                {findings.length} 处信号
              </span>
            </button>
          </div>
        </>
      )}

      {/* =====================================================================
          MODE 2: ROUTE ATELIER (3D Star-Map + Orbital Stitching)
      ===================================================================== */}
      {mode === 'route' && (
        <>
          {/* 3D-Projected Exhibition Stop Labels & Mid-Segment Stitch Insertion Targets */}
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 14 }}>
            {stops.map((stop, idx) => {
              const anc = routeAnchors[stop.uid];
              if (!anc?.visible) return null;
              const meta = resolveMeta(stop.targetKind, stop.targetId);
              const isSel = selectedStopUid === stop.uid;
              return (
                <div
                  key={stop.uid}
                  style={{
                    position: 'absolute',
                    left: anc.x,
                    top: anc.y + (meta.visualKind === 'planet' ? 68 : 42),
                    transform: 'translate(-50%, 0)',
                    textAlign: 'center',
                    textShadow: '0 2px 14px rgba(3,4,6,0.98)',
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <div
                    className="font-mono-tech"
                    style={{
                      fontSize: 11.5,
                      color: isSel ? '#B8D8C3' : meta.color,
                      letterSpacing: '0.16em',
                    }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </div>
                  <div
                    style={{
                      fontSize: isSel ? 15 : 13.5,
                      color: isSel ? '#FFFFFF' : '#E6EDF7',
                      letterSpacing: '0.04em',
                      whiteSpace: 'nowrap',
                      marginTop: 1,
                    }}
                  >
                    {meta.title}
                  </div>
                </div>
              );
            })}

            {/* Unformed Dormant Planet Spatial Label at the Tail of the Route (Clickable) */}
            {dormantAnchor?.visible && (
              <button
                type="button"
                onClick={() => {
                  if (pickerOpen) closeStarBranch();
                  else openStarBranch();
                }}
                style={{
                  position: 'absolute',
                  left: dormantAnchor.x,
                  top: pickerOpen ? dormantAnchor.y : dormantAnchor.y + 46,
                  transform: pickerOpen ? 'translate(-50%, -50%)' : 'translate(-50%, 0)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                  textAlign: 'center',
                  textShadow: '0 2px 14px rgba(3,4,6,0.98)',
                }}
              >
                {pickerOpen ? (
                  <span style={{ fontSize: 18, color: '#E8F1FF', fontWeight: 300, lineHeight: 1 }} title="收起星枝 (Esc)">
                    +
                  </span>
                ) : (
                  <>
                    <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#8BA4C9', letterSpacing: '0.14em' }}>
                      + {String(stops.length + 1).padStart(2, '0')}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'rgba(225,232,239,0.72)', whiteSpace: 'nowrap', marginTop: 1 }}>
                      添加停靠点
                    </div>
                  </>
                )}
              </button>
            )}

            {/* 3D Star-Branch Spatial Selector Frameless Ghost Typography (Zero Boxes, Zero Pills!) */}
            {pickerOpen &&
              branchAnchors.map((b) => {
                if (!b.visible) return null;
                const isHov = hoveredBranchKey === b.key;
                return (
                  <div
                    key={b.key}
                    onMouseEnter={() => setHoveredBranchKey(b.key)}
                    onMouseLeave={() => setHoveredBranchKey((cur) => (cur === b.key ? null : cur))}
                    style={{
                      position: 'absolute',
                      left: b.x,
                      top: b.y + (b.kind === 'planet' ? 30 : 22),
                      transform: 'translate(-50%, 0)',
                      pointerEvents: 'auto',
                      textAlign: 'center',
                      opacity: b.isDimmed && !isHov ? 0.32 : 1,
                      transition: 'opacity 280ms ease, transform 280ms var(--ease-liquid-spring)',
                      textShadow: '0 2px 16px rgba(3,4,6,0.98)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => selectFromStarBranch(b.kind, b.id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: isHov ? '#FFFFFF' : b.color,
                        fontSize: b.kind === 'planet' ? (isHov || b.isExpanded ? 15.5 : 14) : isHov ? 13 : 12,
                        letterSpacing: '0.06em',
                        whiteSpace: 'nowrap',
                        padding: '2px 4px',
                        transition: 'color 220ms ease',
                      }}
                    >
                      {b.title}
                    </button>
                    {b.kind === 'planet' && b.isExpanded && (
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            addStop({ targetKind: 'planet', targetId: b.id });
                            closeStarBranch();
                          }}
                          className="font-mono-tech"
                          style={{
                            background: 'none',
                            border: 'none',
                            borderBottom: '0.5px solid rgba(255,255,255,0.28)',
                            color: 'rgba(225,232,239,0.78)',
                            fontSize: 11.5,
                            cursor: 'pointer',
                            padding: '1px 2px',
                            marginTop: 2,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          直接停靠此行星
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Segment Midpoint Stitch-Insert Drop Zones (appear when dragging a candidate or hovered) */}
            {segMidAnchors.map((m) => (
              <div
                key={`seg-${m.idx}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setInsertPreviewIndex(m.idx);
                }}
                onDragLeave={() => setInsertPreviewIndex((cur) => (cur === m.idx ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingCandidate) {
                    addStop(draggingCandidate, m.idx + 1);
                  }
                  setDraggingCandidate(null);
                  setInsertPreviewIndex(null);
                }}
                style={{
                  position: 'absolute',
                  left: m.x,
                  top: m.y,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: draggingCandidate ? 'auto' : 'none',
                  padding: draggingCandidate ? '16px 22px' : 0,
                }}
              >
                {draggingCandidate && (
                  <div
                    className="liquid-glass liquid-glass-air"
                    style={{
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 12,
                      color: insertPreviewIndex === m.idx ? '#B8D8C3' : '#9BB9EB',
                      whiteSpace: 'nowrap',
                      borderColor: insertPreviewIndex === m.idx ? 'rgba(184,216,195,0.55)' : undefined,
                    }}
                  >
                    {insertPreviewIndex === m.idx ? '松手缝合插入此处' : '+ 拖入缝合'}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Empty Route Atelier State */}
          {stops.length === 0 && (
            <div
              style={{
                position: 'fixed',
                left: '50%',
                top: '48%',
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
                zIndex: 18,
              }}
            >
              <div className="font-serif-title" style={{ fontSize: 28, color: '#E8EEF5' }}>
                在深空中编织你的星途
              </div>
              <div style={{ fontSize: 12.5, color: '#798594', marginTop: 8 }}>
                点击下方候选星尘或「+ 添加停靠点」，光丝将依次缝合成有序航迹
              </div>
            </div>
          )}

          {/* Selected Stop Contextual Ghost Bar (Explicit Order Controls + Remove — Position Drag Never Mutates Order!) */}
          {selectedStop && routeAnchors[selectedStop.uid]?.visible && (
            <div
              className="liquid-glass liquid-glass-air liquid-enter"
              style={{
                position: 'fixed',
                left: Math.min(window.innerWidth - 205, Math.max(205, routeAnchors[selectedStop.uid].x)),
                top: Math.max(108, routeAnchors[selectedStop.uid].y - 74),
                transform: 'translate(-50%, -100%)',
                zIndex: 26,
                borderRadius: 999,
                padding: '5px 12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#8A96A6', padding: '0 4px', whiteSpace: 'nowrap' }}>
                {resolveMeta(selectedStop.targetKind, selectedStop.targetId).sub}
              </span>
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '3px 7px', fontSize: 13, whiteSpace: 'nowrap' }}
                disabled={selectedStopIdx <= 0}
                onClick={() => moveStop(selectedStop.uid, -1)}
                title="顺序前移 (←)"
              >
                <ArrowLeft size={11} /> 前移
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '3px 7px', fontSize: 13, whiteSpace: 'nowrap' }}
                disabled={selectedStopIdx >= stops.length - 1}
                onClick={() => moveStop(selectedStop.uid, 1)}
                title="顺序后移 (→)"
              >
                后移 <ArrowRight size={11} />
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '3px 7px', fontSize: 13, color: '#E09B9B', whiteSpace: 'nowrap' }}
                onClick={() => removeStop(selectedStop.uid)}
                title="移出航线（不删除原任务）"
              >
                <Trash2 size={11} /> 移除
              </button>
            </div>
          )}

          {/* Bottom Edge: Candidate Stardust Pool + Add Stop + Save / Launch Cruise */}
          <div
            style={{
              position: 'fixed',
              bottom: 22,
              left: 26,
              right: 26,
              zIndex: 22,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            {/* Left: Candidate Signals (Add Stop now lives on the dormant planet at the route's tail!) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', maxWidth: '58vw' }}>
              {candidates.length > 0 ? (
                <>
                  <span className="font-mono-tech" style={{ fontSize: 12, color: '#6E7A8A' }}>
                    候选信号（点击串联或拖入航段缝合）:
                  </span>
                  {candidates.map((cand) => {
                    const meta = resolveMeta(cand.targetKind, cand.targetId);
                    return (
                      <button
                        key={cand.key}
                        type="button"
                        draggable
                        onDragStart={() => setDraggingCandidate(cand)}
                        onDragEnd={() => {
                          setDraggingCandidate(null);
                          setInsertPreviewIndex(null);
                        }}
                        onClick={() => addStop(cand)}
                        className="subtle-btn"
                        style={{ borderRadius: 999, padding: '4px 11px', fontSize: 13, cursor: 'grab' }}
                      >
                        <span style={{ width: 5, height: 5, borderRadius: '50%', background: meta.color }} />
                        {meta.title}
                      </button>
                    );
                  })}
                </>
              ) : (
                <span className="font-mono-tech" style={{ fontSize: 12, color: '#6E7A8A' }}>
                  点击航线末端休眠星体可继续凝聚停靠点 · 拖动星体可微调星图构图
                </span>
              )}
            </div>

            {/* Right: Undo / Saved Routes / Clear / Save / Start Cruise */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="ghost-btn"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                style={{ opacity: undoStack.length === 0 ? 0.35 : 1 }}
                title="撤销上一步编排 (Ctrl+Z)"
              >
                <RotateCcw size={13} /> 撤销
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setSavedDrawerOpen((v) => !v)}
                title="已保存航线"
              >
                <Bookmark size={13} /> 已存 ({routes.length})
              </button>
              {stops.length > 0 && (
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    commitStops([]);
                    setSelectedStopUid(null);
                  }}
                >
                  清空
                </button>
              )}
              <button
                type="button"
                className="liquid-chip"
                onClick={() => void handleSaveRoute(false)}
                style={{ padding: '6px 14px', fontSize: 13.5 }}
              >
                保存航线
              </button>
              <button
                type="button"
                className="liquid-chip is-active"
                onClick={() => void handleSaveRoute(true)}
                style={{ padding: '6px 16px', fontSize: 13.5 }}
              >
                <Sparkles size={12} /> 开始巡航 →
              </button>
            </div>
          </div>

          {/* Subtle Star-Branch Spatial Cue when Destination Selector is Bloomed */}
          {pickerOpen && (
            <div
              className="font-mono-tech liquid-enter"
              style={{
                position: 'fixed',
                top: 146,
                left: 26,
                zIndex: 20,
                fontSize: 12,
                color: '#8FA7CA',
                letterSpacing: '0.2em',
                pointerEvents: 'none',
              }}
            >
              SELECT DESTINATION · {expandedPlanetId ? '点选卫星或再次点击行星停靠' : '悬停预览光丝 · 点击行星展开卫星分支'}
            </div>
          )}

          {/* On-Demand Saved Routes Loader */}
          {savedDrawerOpen && (
            <div
              className="liquid-glass liquid-enter"
              style={{
                position: 'fixed',
                bottom: 72,
                right: 26,
                width: 300,
                maxHeight: '46vh',
                borderRadius: 22,
                padding: '14px 16px',
                zIndex: 30,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="font-mono-tech" style={{ fontSize: 12, color: '#8A96A6', letterSpacing: '0.16em' }}>
                  SAVED ROUTES · 已保存航线
                </span>
                <button type="button" className="ghost-btn" style={{ padding: 4 }} onClick={() => setSavedDrawerOpen(false)}>
                  <X size={13} />
                </button>
              </div>
              {routes.length === 0 ? (
                <div style={{ fontSize: 13.5, color: '#6E7A8A', padding: '12px 0' }}>暂无已保存航线</div>
              ) : (
                routes.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    className="liquid-row"
                    style={{
                      padding: '9px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      color: '#E8EEF5',
                      fontSize: 12.5,
                    }}
                    onClick={() => {
                      setRouteTitle(rt.name);
                      commitStops(
                        rt.nodes.map((n) => ({ uid: makeUid(), targetKind: n.type, targetId: n.id }))
                      );
                      setSavedDrawerOpen(false);
                      stitchRevealRef.current = 0.01;
                    }}
                  >
                    <span>{rt.name}</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#8A96A6' }}>
                      {rt.nodes.length} 站
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          className="liquid-glass liquid-enter-centered"
          style={{
            position: 'fixed',
            bottom: 76,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 40,
            borderRadius: 999,
            padding: '7px 16px',
            fontSize: 13.5,
            color: '#F2F6FD',
          }}
        >
          {toast}
        </div>
      )}

      <StationOnboardingCallout mode={mode} />
    </div>
  );
};
