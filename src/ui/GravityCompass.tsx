import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, Compass, Dices, Plus, Sparkles, X } from 'lucide-react';
import { BLACK_HOLE_POS } from '../core/particles/BlackHoleVisual';
import { PlanetVisual } from '../core/particles/PlanetCloud';
import { SPACE_STATION_POS } from '../core/particles/SpaceStationVisual';
import { Planet, PlanetAppearance, Vec3 } from '../data/types';
import { SelectionRef, useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

interface GravityCompassProps {
  open: boolean;
  onClose: () => void;
}

interface CompassDestination {
  id: string;
  name: string;
  sub: string;
  distLabel: string;
  angleDeg: number;
  color: string;
  target: SelectionRef;
}

const STATION_POS: Vec3 = SPACE_STATION_POS;
const BLACKHOLE_POS: Vec3 = BLACK_HOLE_POS;

const PLANET_PALETTE = [
  { name: '星蓝', hex: '#9BB9EB' },
  { name: '鼠尾草', hex: '#B8D8C3' },
  { name: '星紫', hex: '#C8B0E5' },
  { name: '暖沙', hex: '#DEC49C' },
  { name: '雾玫', hex: '#E0B4B4' },
  { name: '海雾', hex: '#A8DADC' },
];

function makeInitialAppearance(): PlanetAppearance {
  const pick = PLANET_PALETTE[Math.floor(Math.random() * PLANET_PALETTE.length)];
  return {
    seed: Math.floor(Math.random() * 900000) + 100000,
    color: pick.hex,
    radius: 10.8,
    particleCount: 4800,
    density: 1.15,
    dispersion: 0.26,
    spin: 0.1,
    tilt: 0.22,
    shape: 'sphere',
    ring: true,
    ringTilt: 0.34,
  };
}

/**
 * Live 3D Volumetric Particle Planet Mini-Preview (PRD §5: real-time generator preview)
 */
const PlanetPreviewCanvas: React.FC<{ appearance: PlanetAppearance }> = ({ appearance }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const planetVisRef = useRef<PlanetVisual | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const anglesRef = useRef({ yaw: 0.42, pitch: 0.22 });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 320, container.clientHeight || 320);
    renderer.setClearColor(0x050609, 0.85);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 320) / Math.max(1, container.clientHeight || 320),
      0.1,
      400
    );
    cameraRef.current = camera;

    const previewPlanet: Planet = {
      id: '__preview__',
      name: '预览',
      galaxyId: null,
      position: [0, 0, 0],
      mass: 100,
      captureRadius: 30,
      appearance,
      createdAt: '',
      updatedAt: '',
    };
    const vis = new PlanetVisual(previewPlanet);
    scene.add(vis.group);
    planetVisRef.current = vis;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      anglesRef.current.yaw -= (e.clientX - lastX) * 0.008;
      anglesRef.current.pitch = THREE.MathUtils.clamp(
        anglesRef.current.pitch + (e.clientY - lastY) * 0.008,
        -1.1,
        1.1
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const dist = Math.max(24, (planetVisRef.current ? appearance.radius : 10) * 3.15);
      const { yaw, pitch } = anglesRef.current;
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(0, 0, 0);

      planetVisRef.current?.update(dt, elapsed, dist);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      planetVisRef.current?.dispose();
      planetVisRef.current = null;
      renderer.dispose();
      if (dom.parentElement === container) container.removeChild(dom);
    };
  }, []);

  // Sync live appearance changes without recreating WebGL context
  useEffect(() => {
    if (!planetVisRef.current) return;
    planetVisRef.current.sync({
      id: '__preview__',
      name: '预览',
      galaxyId: null,
      position: [0, 0, 0],
      mass: 100,
      captureRadius: 30,
      appearance,
      createdAt: '',
      updatedAt: '',
    });
    if (cameraRef.current) {
      const dist = Math.max(24, appearance.radius * 3.15);
      const { yaw, pitch } = anglesRef.current;
      cameraRef.current.position.set(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      );
      cameraRef.current.lookAt(0, 0, 0);
    }
  }, [appearance]);

  return (
    <div
      ref={mountRef}
      style={{
        width: '100%',
        height: '100%',
        minHeight: 280,
        borderRadius: 20,
        overflow: 'hidden',
        border: '0.5px solid rgba(255,255,255,0.1)',
        background: 'radial-gradient(circle at 45% 42%, rgba(28,38,56,0.34), rgba(5,6,9,0.94))',
      }}
    />
  );
};

/**
 * 4.1 Gravity Compass (引力罗盘) + Custom Planet Genesis Studio (PRD §5)
 * Summonable via Space-hold, G, or Compass button:
 * - Compass mode: radial spatial navigation across all planets, space station, and black hole
 * - Create mode: live 3D particle planet preview with full PRD §5 appearance customization
 */
export const GravityCompass: React.FC<GravityCompassProps> = ({ open, onClose }) => {
  const { planets, tasks, selection, selectEntity, createPlanet } = useUniverseStore();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mode, setMode] = useState<'compass' | 'create'>('compass');
  const [draftName, setDraftName] = useState('');
  const [draftApp, setDraftApp] = useState<PlanetAppearance>(makeInitialAppearance);

  // Reset mode when closed
  useEffect(() => {
    if (!open) {
      setMode('compass');
    }
  }, [open]);

  const destinations = useMemo<CompassDestination[]>(() => {
    const activePlanet =
      selection?.type === 'planet'
        ? planets.find((p) => p.id === selection.id)
        : selection?.type === 'satellite'
          ? planets.find((p) => p.id === tasks.find((t) => t.id === selection.id)?.planetId)
          : planets[0];

    const origin: Vec3 = activePlanet?.position ?? [0, 0, 0];

    const raw: Array<{
      id: string;
      name: string;
      sub: string;
      pos: Vec3;
      color: string;
      target: SelectionRef;
    }> = [
      ...planets.map((p) => {
        const satCount = tasks.filter((t) => t.planetId === p.id && t.placement === 'satellite').length;
        return {
          id: `planet-${p.id}`,
          name: p.name,
          sub: `${satCount} 卫星`,
          pos: p.position,
          color: p.appearance.color,
          target: { type: 'planet' as const, id: p.id },
        };
      }),
      {
        id: 'station',
        name: '空间站',
        sub: '观测 · 航线',
        pos: STATION_POS,
        color: '#DCE4F2',
        target: { type: 'station' as const, id: 'space-station' },
      },
      {
        id: 'blackhole',
        name: '黑洞',
        sub: `${tasks.filter((t) => t.placement === 'blackhole' || t.status === 'deferred').length} 搁置`,
        pos: BLACKHOLE_POS,
        color: '#E8C9A0',
        target: { type: 'blackhole' as const, id: 'black-hole' },
      },
    ];

    const withRawAngles = raw.map((item, idx) => {
      const dx = item.pos[0] - origin[0];
      const dy = item.pos[1] - origin[1];
      const dz = item.pos[2] - origin[2];
      const dist = Math.round(Math.hypot(dx, dy, dz));
      const angleDeg = dist < 2 ? -90 + idx * 45 : (Math.atan2(dz, dx) * 180) / Math.PI;
      return { ...item, dist, angleDeg };
    });

    const sorted = [...withRawAngles].sort((a, b) => a.angleDeg - b.angleDeg);
    const minGap = Math.min(44, 340 / Math.max(1, sorted.length));
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].angleDeg - sorted[i - 1].angleDeg < minGap) {
          sorted[i].angleDeg = sorted[i - 1].angleDeg + minGap;
        }
      }
    }

    return sorted.map((item) => ({
      id: item.id,
      name: item.name,
      sub: item.sub,
      distLabel: item.dist < 2 ? '当前' : `${item.dist} ly`,
      angleDeg: item.angleDeg,
      color: item.color,
      target: item.target,
    }));
  }, [planets, tasks, selection]);

  useEffect(() => {
    if (open && destinations.length > 0 && !hoveredId) {
      setHoveredId(destinations[0].id);
    }
  }, [open, destinations, hoveredId]);

  const { mounted, exiting } = useAnimatedPresence(open, 300);

  if (!mounted) return null;

  const patchApp = (patch: Partial<PlanetAppearance>) => setDraftApp((prev) => ({ ...prev, ...patch }));

  const handleRandomize = () => {
    const pick = PLANET_PALETTE[Math.floor(Math.random() * PLANET_PALETTE.length)];
    setDraftApp({
      seed: Math.floor(Math.random() * 900000) + 100000,
      color: pick.hex,
      radius: Number((7.5 + Math.random() * 6.5).toFixed(1)),
      particleCount: Math.round((3200 + Math.random() * 6400) / 400) * 400,
      density: Number((0.75 + Math.random() * 0.95).toFixed(2)),
      dispersion: Number((0.14 + Math.random() * 0.48).toFixed(2)),
      spin: Number((0.04 + Math.random() * 0.16).toFixed(2)),
      tilt: Number(((Math.random() - 0.5) * 0.9).toFixed(2)),
      shape: Math.random() > 0.72 ? 'ellipsoid' : 'sphere',
      ring: Math.random() > 0.35,
      ringTilt: Number(((Math.random() - 0.5) * 1.0).toFixed(2)),
    });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draftName.trim() || '新情境';
    createPlanet(name, null, draftApp);
    setDraftName('');
    setDraftApp(makeInitialAppearance());
    setMode('compass');
    onClose();
  };

  return (
    <div
      className={exiting ? 'liquid-backdrop-exit' : 'liquid-backdrop'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        background: 'radial-gradient(circle at center, rgba(5, 7, 11, 0.32) 0%, rgba(3, 4, 6, 0.72) 100%)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {mode === 'compass' ? (
        <div
          className={exiting ? 'liquid-exit' : 'liquid-enter'}
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 22,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: 460,
              height: 460,
              maxWidth: '90vw',
              maxHeight: '90vw',
            }}
          >
            {/* Concentric fine astronomical rings */}
            <svg
              width="460"
              height="460"
              viewBox="0 0 460 460"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
            >
              <circle cx="230" cy="230" r="210" fill="none" stroke="rgba(225,232,239,0.08)" strokeDasharray="2 6" />
              <circle cx="230" cy="230" r="142" fill="none" stroke="rgba(225,232,239,0.12)" />
              <circle cx="230" cy="230" r="54" fill="rgba(14,18,25,0.44)" stroke="rgba(255,255,255,0.14)" strokeWidth="0.7" />
              {Array.from({ length: 36 }).map((_, i) => {
                const a = (i / 36) * Math.PI * 2;
                const r1 = i % 3 === 0 ? 136 : 139;
                const r2 = 144;
                return (
                  <line
                    key={i}
                    x1={230 + Math.cos(a) * r1}
                    y1={230 + Math.sin(a) * r1}
                    x2={230 + Math.cos(a) * r2}
                    y2={230 + Math.sin(a) * r2}
                    stroke="rgba(225,232,239,0.22)"
                    strokeWidth={i % 3 === 0 ? 1 : 0.6}
                  />
                );
              })}
              {destinations.map((t) => {
                if (t.id !== hoveredId) return null;
                const rad = (t.angleDeg * Math.PI) / 180;
                return (
                  <line
                    key={t.id}
                    x1="230"
                    y1="230"
                    x2={230 + Math.cos(rad) * 182}
                    y2={230 + Math.sin(rad) * 182}
                    stroke={t.color}
                    strokeOpacity="0.6"
                    strokeWidth="0.9"
                  />
                );
              })}
            </svg>

            {/* Center Origin Hub */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
                pointerEvents: 'none',
              }}
            >
              <Compass size={15} color="#9BB9EB" style={{ marginBottom: 4, opacity: 0.88 }} />
              <div style={{ fontSize: 13, letterSpacing: '0.14em', color: '#E1E8EF' }}>引力罗盘</div>
              <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#798594', marginTop: 2 }}>
                点击天体起航
              </div>
            </div>

            {/* Close button */}
            <button
              className="ghost-btn"
              onClick={onClose}
              title="关闭罗盘 (Esc)"
              style={{ position: 'absolute', top: 0, right: 0, padding: 6 }}
            >
              <X size={14} />
            </button>

            {/* Radial Destinations */}
            {destinations.map((t) => {
              const rad = (t.angleDeg * Math.PI) / 180;
              const x = 230 + Math.cos(rad) * 184;
              const y = 230 + Math.sin(rad) * 184;
              const isHov = hoveredId === t.id;
              return (
                <button
                  key={t.id}
                  onMouseEnter={() => setHoveredId(t.id)}
                  onClick={() => {
                    selectEntity(t.target, true);
                    if (t.target?.type !== 'station' && t.target?.type !== 'blackhole') {
                      onClose();
                    }
                  }}
                  className={isHov ? 'liquid-glass liquid-glass-air' : undefined}
                  style={{
                    position: 'absolute',
                    left: `${(x / 460) * 100}%`,
                    top: `${(y / 460) * 100}%`,
                    transform: `translate(-50%, -50%) scale(${isHov ? 1.07 : 1})`,
                    background: isHov ? undefined : 'transparent',
                    border: isHov ? undefined : '0.5px solid transparent',
                    borderRadius: 999,
                    padding: '7px 14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    color: '#E1E8EF',
                    transition: 'transform 420ms var(--ease-liquid-spring), opacity 280ms var(--ease-liquid)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: t.color,
                      boxShadow: isHov ? `0 0 12px ${t.color}` : 'none',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ fontSize: 13, letterSpacing: '0.05em' }}>{t.name}</span>
                  <span className="font-mono-tech" style={{ fontSize: 12, color: '#8A96A6' }}>
                    {isHov ? t.sub : t.distLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* New Planet Trigger integrated cleanly inside Gravity Compass */}
          <button
            type="button"
            className="liquid-glass liquid-glass-air liquid-btn"
            onClick={() => {
              setDraftApp(makeInitialAppearance());
              setDraftName('');
              setMode('create');
            }}
            style={{
              borderRadius: 999,
              padding: '9px 20px',
              color: '#EFF4FC',
              fontSize: 12.5,
              letterSpacing: '0.06em',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Plus size={14} color="#9BB9EB" />
            凝聚新行星
          </button>
        </div>
      ) : (
        /* =====================================================================
           CUSTOM PLANET GENESIS STUDIO (PRD §5 — Live 3D Preview + Full Params)
        ===================================================================== */
        <form
          onSubmit={handleCreateSubmit}
          onClick={(e) => e.stopPropagation()}
          className={`liquid-glass ${exiting ? 'liquid-exit' : 'liquid-enter'}`}
          style={{
            width: 'min(840px, 92vw)',
            maxHeight: '88vh',
            borderRadius: 30,
            padding: '26px 30px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '5px 10px' }}
                onClick={() => setMode('compass')}
              >
                <ArrowLeft size={14} /> 返回罗盘
              </button>
              <div>
                <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#798594', letterSpacing: '0.18em' }}>
                  PLANET GENESIS · 引力罗盘
                </div>
                <div className="font-serif-title" style={{ fontSize: 28, color: '#F5F8FD', lineHeight: 1.1 }}>
                  凝聚新行星
                </div>
              </div>
            </div>
            <button type="button" className="ghost-btn" style={{ padding: 6 }} onClick={onClose}>
              <X size={15} />
            </button>
          </div>

          {/* Two-Column Body: Live 3D Preview Left | Appearance Controls Right */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(260px, 0.92fr) minmax(300px, 1.08fr)',
              gap: 26,
              minHeight: 0,
              flex: 1,
              overflowY: 'auto',
              paddingRight: 2,
            }}
          >
            {/* Left: Real-time 3D Volumetric Particle Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ position: 'relative', flex: 1, minHeight: 290 }}>
                <PlanetPreviewCanvas appearance={draftApp} />
                <div
                  style={{
                    position: 'absolute',
                    left: 16,
                    bottom: 14,
                    pointerEvents: 'none',
                    textShadow: '0 2px 12px rgba(0,0,0,0.9)',
                  }}
                >
                  <div className="font-serif-title" style={{ fontSize: 24, color: '#F5F8FD' }}>
                    {draftName.trim() || '未命名情境'}
                  </div>
                  <div className="font-mono-tech" style={{ fontSize: 12, color: draftApp.color, marginTop: 2 }}>
                    R {draftApp.radius.toFixed(1)} · D {draftApp.density.toFixed(2)} · SEED #{draftApp.seed}
                  </div>
                </div>
                <div
                  className="font-mono-tech"
                  style={{
                    position: 'absolute',
                    top: 12,
                    right: 14,
                    fontSize: 11.5,
                    color: 'rgba(225,232,239,0.45)',
                    pointerEvents: 'none',
                  }}
                >
                  拖动旋转预览
                </div>
              </div>
            </div>

            {/* Right: PRD §5 Custom Appearance Parameters */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              {/* Name */}
              <div>
                <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#798594', letterSpacing: '0.16em', marginBottom: 6 }}>
                  情境名称
                </div>
                <input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="如：设计项目、旅行准备、居家、阅读…"
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '0.5px solid rgba(255,255,255,0.22)',
                    outline: 'none',
                    color: '#F5F8FD',
                    fontSize: 18,
                    padding: '6px 0',
                  }}
                />
              </div>

              {/* Color Swatches + Custom Color */}
              <div>
                <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#798594', letterSpacing: '0.16em', marginBottom: 8 }}>
                  星尘主色
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, flexWrap: 'wrap' }}>
                  {PLANET_PALETTE.map((sw) => {
                    const active = draftApp.color.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() => patchApp({ color: sw.hex })}
                        style={{
                          width: active ? 24 : 18,
                          height: active ? 24 : 18,
                          borderRadius: '50%',
                          background: sw.hex,
                          border: active ? '1.5px solid #FFFFFF' : '0.5px solid rgba(255,255,255,0.24)',
                          boxShadow: active ? `0 0 14px ${sw.hex}` : 'none',
                          cursor: 'pointer',
                          transition: 'all 320ms var(--ease-liquid-spring)',
                        }}
                      />
                    );
                  })}
                  <label
                    title="自定义色相"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 13,
                      color: '#8A96A6',
                      cursor: 'pointer',
                      marginLeft: 4,
                    }}
                  >
                    <input
                      type="color"
                      value={draftApp.color}
                      onChange={(e) => patchApp({ color: e.target.value })}
                      style={{
                        width: 18,
                        height: 18,
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    />
                    <span className="font-mono-tech" style={{ fontSize: 12 }}>
                      {draftApp.color.toUpperCase()}
                    </span>
                  </label>
                </div>
              </div>

              {/* Core Parameter Sliders */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 18px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>天体半径</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{draftApp.radius.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={6.0}
                    max={15.0}
                    step={0.2}
                    value={draftApp.radius}
                    onChange={(e) => patchApp({ radius: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>粒子数量</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{draftApp.particleCount}</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={2400}
                    max={10000}
                    step={400}
                    value={draftApp.particleCount}
                    onChange={(e) => patchApp({ particleCount: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>引力密度</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{draftApp.density.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={0.45}
                    max={1.95}
                    step={0.05}
                    value={draftApp.density}
                    onChange={(e) => patchApp({ density: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>外晕离散</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{Math.round(draftApp.dispersion * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={0.08}
                    max={0.85}
                    step={0.02}
                    value={draftApp.dispersion}
                    onChange={(e) => patchApp({ dispersion: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>自转速度</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{draftApp.spin.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={0.02}
                    max={0.28}
                    step={0.01}
                    value={draftApp.spin}
                    onChange={(e) => patchApp({ spin: Number(e.target.value) })}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'rgba(232,238,245,0.82)' }}>轴倾角</span>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{draftApp.tilt.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="star-slider"
                    min={-0.75}
                    max={0.75}
                    step={0.05}
                    value={draftApp.tilt}
                    onChange={(e) => patchApp({ tilt: Number(e.target.value) })}
                  />
                </label>
              </div>

              {/* Shape & Ring Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`liquid-chip ${draftApp.ring ? 'is-active' : ''}`}
                  onClick={() => patchApp({ ring: !draftApp.ring })}
                >
                  行星光环 · {draftApp.ring ? '开' : '关'}
                </button>
                <button
                  type="button"
                  className={`liquid-chip ${draftApp.shape === 'ellipsoid' ? 'is-active' : ''}`}
                  onClick={() => patchApp({ shape: draftApp.shape === 'sphere' ? 'ellipsoid' : 'sphere' })}
                >
                  形态 · {draftApp.shape === 'sphere' ? '正球' : '椭球'}
                </button>
                {draftApp.ring && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 140 }}>
                    <span style={{ fontSize: 13, color: '#8A96A6', whiteSpace: 'nowrap' }}>环倾角</span>
                    <input
                      type="range"
                      className="star-slider"
                      min={-0.8}
                      max={0.8}
                      step={0.04}
                      value={draftApp.ringTilt}
                      onChange={(e) => patchApp({ ringTilt: Number(e.target.value) })}
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingTop: 12,
              borderTop: '0.5px solid rgba(255,255,255,0.1)',
            }}
          >
            <button type="button" className="ghost-btn" onClick={handleRandomize}>
              <Dices size={14} /> 随机生成外观
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" className="ghost-btn" onClick={() => setMode('compass')}>
                取消
              </button>
              <button type="submit" className="liquid-chip is-active" style={{ padding: '7px 18px', fontSize: 13.5 }}>
                <Sparkles size={12} /> 凝聚并起航
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
