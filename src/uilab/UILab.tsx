import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ArrowRight, Check, Dices, Plus, Sparkles } from 'lucide-react';
import { Starfield } from '../core/particles/Starfield';
import { buildParticleStudy, BuiltStudy } from '../lab/planetStudies';
import { LiquidSegmentedControl } from '../ui/LiquidSegmentedControl';

type UISceneId = 'context' | 'satellites' | 'editor' | 'whisper' | 'atelier' | 'directory';

const UI_SCENES: Array<{ id: UISceneId; label: string }> = [
  { id: 'context', label: '01 · 情境浮层' },
  { id: 'satellites', label: '02 · 三类卫星体验' },
  { id: 'editor', label: '03 · 任务微调' },
  { id: 'whisper', label: '04 · AI 星尘低语' },
  { id: 'atelier', label: '05 · 天体工作室' },
  { id: 'directory', label: '06 · 宇宙目录 & 观测馆' },
];

const PALETTE_SWATCHES = [
  { name: '冰蓝', hex: '#9BB9EB' },
  { name: '鼠尾草', hex: '#B8D8C3' },
  { name: '星紫', hex: '#C8B0E5' },
  { name: '暖沙', hex: '#DEC49C' },
  { name: '雾玫', hex: '#D9A7B0' },
];

function getInitialUIScene(): UISceneId {
  const s = new URLSearchParams(window.location.search).get('scene') as UISceneId | null;
  if (s && UI_SCENES.some((x) => x.id === s)) return s;
  return 'context';
}

/**
 * Youniverse UI 2.0 — Floating Fragments Lab (?uilab=1)
 *
 * Architectural shift from "dashboard panels with nested rounded rectangles" to
 * independent, frameless spatial fragments floating in deep space:
 * - Zero nested rounded boxes; hierarchy built via void space, 0.5px hairlines, and typography
 * - Only ONE contextual fragment active at a time
 * - Keeps the live 3D Pure-Volumetric C4 particle planet, Apple hairline Liquid Glass,
 *   and viscous Q-elastic lead-lag Bezier motion
 */
export const UILab: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const studyRef = useRef<BuiltStudy | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  const [activeScene, setActiveScene] = useState<UISceneId>(getInitialUIScene);
  const [sceneDir, setSceneDir] = useState<'left' | 'right'>('right');

  // 01 Context Fragment state
  const [hoveredSat, setHoveredSat] = useState<string | null>('sat-1');
  const [emptySatOpen, setEmptySatOpen] = useState(false);
  const [emptySatInput, setEmptySatInput] = useState('');
  const [contextSats, setContextSats] = useState([
    { id: 'sat-1', title: '倒垃圾', kind: '普通卫星', hint: '点击着陆完成', x: 26, y: 56, color: '#E1E8EF' },
    { id: 'sat-2', title: '每三天洗袜子', kind: '周期 · 第 2/3 天', hint: '环轨伴飞', x: 70, y: 63, color: '#B8D8C3' },
    { id: 'sat-3', title: '周末大扫除', kind: '星茧 · 3 层', hint: '逐层剥离', x: 64, y: 31, color: '#9BB9EB' },
  ]);

  // 02 Three Satellite Experiences state
  const [satTab, setSatTab] = useState<'normal' | 'periodic' | 'composite'>('normal');
  const [normalDone, setNormalDone] = useState(false);
  const [periodicDone, setPeriodicDone] = useState(false);
  const [cocoonStep, setCocoonStep] = useState(0);

  // 03 On-Demand Task Editor state
  const [editTitle, setEditTitle] = useState('每三天洗袜子');
  const [editKind, setEditKind] = useState<'normal' | 'periodic' | 'composite'>('periodic');
  const [editInterval, setEditInterval] = useState(3);
  const [editNote, setEditNote] = useState('放在阳台晾衣架旁，顺手检查洗衣液余量。');

  // 04 AI Whispering Dust state
  const [whisperState, setWhisperState] = useState<'floating' | 'condensed' | 'dispersed'>('floating');

  // 05 Celestial Atelier state (wired live to 3D particle planet)
  const [atelierColor, setAtelierColor] = useState('#9BB9EB');
  const [atelierScale, setAtelierScale] = useState(74);
  const [atelierCohesion, setAtelierCohesion] = useState(80);
  const [atelierDispersion, setAtelierDispersion] = useState(24);
  const [atelierRing, setAtelierRing] = useState(true);

  // 06 Universe Directory & Observatory state
  const [dirTab, setDirTab] = useState<'directory' | 'observatory'>('directory');
  const [activeGalaxy, setActiveGalaxy] = useState<'all' | 'life' | 'study'>('all');
  const [obsPinned, setObsPinned] = useState<string[]>(['obs-1']);

  const morphRef = useRef({ potential: 0, dissipate: 0, capturePulse: 0 });

  // Mount live 3D Pure-Volumetric C4 planet canvas
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color().setRGB(0.0012, 0.0015, 0.0024);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(48, container.clientWidth / container.clientHeight, 0.1, 2400);
    camera.position.set(14, 6, 35);
    camera.lookAt(-2, 0, 0);

    const starfield = new Starfield();
    scene.add(starfield.group);

    const study = buildParticleStudy('C4', '#9BB9EB');
    study.group.position.set(-4, -0.5, 0);
    scene.add(study.group);
    studyRef.current = study;

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(
      new UnrealBloomPass(new THREE.Vector2(container.clientWidth, container.clientHeight), 0.14, 0.45, 0.84)
    );
    composer.addPass(new OutputPass());

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const m = morphRef.current;
      m.capturePulse = Math.max(0, m.capturePulse - dt * 1.4);
      starfield.update(elapsed);
      studyRef.current?.update(elapsed, dt, {
        potential: m.potential,
        dissipate: m.dissipate,
        capturePulse: m.capturePulse,
      });
      camera.position.x = 14 + Math.sin(elapsed * 0.14) * 1.8;
      camera.position.y = 6 + Math.cos(elapsed * 0.11) * 1.1;
      camera.lookAt(-2, -0.3, 0);
      composer.render();
    };
    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      composer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      studyRef.current?.dispose();
      starfield.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Live rebuild 3D planet when Atelier pigment or ring changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !studyRef.current) return;
    scene.remove(studyRef.current.group);
    studyRef.current.dispose();
    const next = buildParticleStudy('C4', atelierColor);
    next.group.position.set(-4, -0.5, 0);
    const s = 0.68 + (atelierScale / 100) * 0.52;
    next.group.scale.setScalar(s);
    next.group.children.forEach((child, idx) => {
      if (idx === 1) child.visible = atelierRing;
    });
    scene.add(next.group);
    studyRef.current = next;
    morphRef.current.capturePulse = 0.9;
  }, [atelierColor, atelierRing]);

  useEffect(() => {
    if (!studyRef.current) return;
    const s = 0.68 + (atelierScale / 100) * 0.52;
    studyRef.current.group.scale.setScalar(s);
  }, [atelierScale]);

  const switchScene = (id: UISceneId) => {
    const prevIdx = UI_SCENES.findIndex((s) => s.id === activeScene);
    const nextIdx = UI_SCENES.findIndex((s) => s.id === id);
    setSceneDir(nextIdx >= prevIdx ? 'right' : 'left');
    setActiveScene(id);
    const url = new URL(window.location.href);
    url.searchParams.set('uilab', '1');
    url.searchParams.set('scene', id);
    window.history.replaceState({}, '', url.toString());
  };

  const sceneAnimClass = sceneDir === 'right' ? 'liquid-slide-from-right' : 'liquid-slide-from-left';

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        background: '#030405',
        color: '#E1E8EF',
        fontFamily: "'Inter', 'Noto Sans SC', sans-serif",
        overflow: 'hidden',
      }}
    >
      {/* Live 3D Pure-Volumetric Planet Canvas */}
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Top Exhibition Header & Floating Fragment Scene Switcher */}
      <header
        style={{
          position: 'fixed',
          top: 20,
          left: 28,
          right: 28,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, pointerEvents: 'auto' }}>
          <span className="font-serif-title" style={{ fontSize: 22, color: '#E8EEF5', letterSpacing: '0.05em' }}>
            Youniverse
          </span>
          <span className="font-mono-tech" style={{ fontSize: 10, color: '#6E7A8A', letterSpacing: '0.14em' }}>
            UI 2.0 · FLOATING FRAGMENTS LAB
          </span>
        </div>

        <LiquidSegmentedControl
          className="liquid-glass liquid-glass-air"
          value={activeScene}
          onChange={switchScene}
          options={UI_SCENES}
          style={{ padding: '4px 6px', pointerEvents: 'auto' }}
          trailing={
            <>
              <div style={{ width: 0.5, height: 14, background: 'rgba(255,255,255,0.14)', margin: '0 4px', position: 'relative', zIndex: 1 }} />
              <a
                href="/"
                style={{
                  color: '#9BB9EB',
                  textDecoration: 'none',
                  fontSize: 11.5,
                  padding: '6px 11px',
                  position: 'relative',
                  zIndex: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                主宇宙
              </a>
            </>
          }
        />
      </header>

      {/* =====================================================================
          01 · 情境浮层 (CONTEXT VIEW — Zero Boxes, Pure Spatial Typography)
      ===================================================================== */}
      {activeScene === 'context' && (
        <div key="sc-context" className={sceneAnimClass} style={{ position: 'fixed', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          {/* Frameless Exhibition Planet Placard — Top Left Space */}
          <div style={{ position: 'absolute', left: '8vw', top: '18vh', pointerEvents: 'auto', maxWidth: 320 }}>
            <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.2em' }}>
              CONTEXT · LIVING GALAXY
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginTop: 6 }}>
              <span className="font-serif-title" style={{ fontSize: 56, lineHeight: 1, color: '#F3F7FC', letterSpacing: '0.04em' }}>
                宿舍
              </span>
              <span className="font-mono-tech" style={{ fontSize: 11, color: '#B8D8C3' }}>
                0{contextSats.length} SATELLITES
              </span>
            </div>
            {/* Ultra-thin 0.5px hairline divider — no rectangle box! */}
            <div style={{ width: 180, height: 0.5, background: 'rgba(255,255,255,0.16)', margin: '14px 0' }} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 12, color: 'rgba(225,232,239,0.68)' }}>
              <button
                type="button"
                onClick={() => setEmptySatOpen((v) => !v)}
                style={{ background: 'none', border: 'none', color: '#E8EEF5', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
              >
                <Plus size={12} /> 凝聚卫星
              </button>
              <button
                type="button"
                onClick={() => switchScene('whisper')}
                style={{ background: 'none', border: 'none', color: '#C8B0E5', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
              >
                <Sparkles size={11} /> 星尘联想
              </button>
              <button
                type="button"
                onClick={() => switchScene('atelier')}
                style={{ background: 'none', border: 'none', color: '#8A96A6', cursor: 'pointer', fontSize: 12 }}
              >
                天体工作室
              </button>
              <button
                type="button"
                onClick={() => switchScene('directory')}
                style={{ background: 'none', border: 'none', color: '#8A96A6', cursor: 'pointer', fontSize: 12 }}
              >
                宇宙目录
              </button>
            </div>
          </div>

          {/* Starlight Leader Hairlines for Orbiting Satellites */}
          <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            {contextSats.map((s) => {
              const isHov = hoveredSat === s.id;
              return (
                <g key={s.id} opacity={isHov ? 0.95 : 0.45} style={{ transition: 'opacity 320ms var(--ease-liquid)' }}>
                  <circle cx={`${s.x}%`} cy={`${s.y}%`} r={isHov ? 3.5 : 2.2} fill={s.color} />
                  <line
                    x1={`${s.x}%`}
                    y1={`${s.y}%`}
                    x2={`${s.x + 4.5}%`}
                    y2={`${s.y - 3}%`}
                    stroke={s.color}
                    strokeWidth={isHov ? '0.9' : '0.55'}
                  />
                </g>
              );
            })}
          </svg>

          {/* Frameless Floating Satellite Typography */}
          {contextSats.map((s) => {
            const isHov = hoveredSat === s.id;
            return (
              <div
                key={s.id}
                onMouseEnter={() => setHoveredSat(s.id)}
                onClick={() => switchScene('satellites')}
                style={{
                  position: 'absolute',
                  left: `${s.x + 5}%`,
                  top: `${s.y - 3.5}%`,
                  transform: `translateY(-50%) translateX(${isHov ? 4 : 0}px)`,
                  pointerEvents: 'auto',
                  cursor: 'pointer',
                  transition: 'transform 420ms var(--ease-liquid-spring), opacity 300ms var(--ease-liquid)',
                  textShadow: '0 2px 14px rgba(3,4,5,0.95)',
                }}
              >
                <div style={{ fontSize: isHov ? 16 : 14, color: isHov ? '#FFFFFF' : 'rgba(232,238,245,0.82)', letterSpacing: '0.04em', transition: 'all 320ms var(--ease-liquid)' }}>
                  {s.title}
                </div>
                <div className="font-mono-tech" style={{ fontSize: 10, color: isHov ? s.color : '#798594', marginTop: 2 }}>
                  {s.kind} {isHov ? `· ${s.hint} →` : ''}
                </div>
              </div>
            );
          })}

          {/* Uncondensed Empty Satellite — Bare Hairline Input in Space */}
          {emptySatOpen && (
            <form
              className="liquid-enter"
              onSubmit={(e) => {
                e.preventDefault();
                if (!emptySatInput.trim()) return;
                setContextSats((prev) => [
                  ...prev,
                  {
                    id: `sat-${Date.now()}`,
                    title: emptySatInput.trim(),
                    kind: '普通卫星',
                    hint: '刚刚凝聚',
                    x: 48,
                    y: 72,
                    color: '#E1E8EF',
                  },
                ]);
                setEmptySatInput('');
                setEmptySatOpen(false);
                morphRef.current.capturePulse = 1;
              }}
              style={{
                position: 'absolute',
                left: '50%',
                bottom: '12vh',
                transform: 'translateX(-50%)',
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                paddingBottom: 8,
                borderBottom: '0.5px solid rgba(255,255,255,0.34)',
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', border: '0.8px dashed #9BB9EB' }} />
              <input
                autoFocus
                value={emptySatInput}
                onChange={(e) => setEmptySatInput(e.target.value)}
                placeholder="命名一颗即将在轨道凝聚的新卫星…"
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: '#F4F8FC',
                  fontSize: 15,
                  width: 280,
                  letterSpacing: '0.03em',
                }}
              />
              <button
                type="submit"
                className="liquid-chip"
                style={{ padding: '4px 12px', fontSize: 11.5 }}
              >
                凝聚
              </button>
            </form>
          )}
        </div>
      )}

      {/* =====================================================================
          02 · 三类卫星独立体验 (ZERO SHARED GIANT CAPSULE!)
      ===================================================================== */}
      {activeScene === 'satellites' && (
        <div key="sc-satellites" className={sceneAnimClass} style={{ position: 'fixed', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          {/* 2.1 Normal Satellite · Exhibition Poster Landing Moment */}
          {satTab === 'normal' && (
            <div
              key="sat-normal"
              className="liquid-enter"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                pointerEvents: 'auto',
              }}
            >
              <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.24em' }}>
                宿舍 / LANDING MOMENT
              </div>
              <div
                className="font-serif-title"
                style={{
                  fontSize: 64,
                  color: normalDone ? 'rgba(225,232,239,0.28)' : '#F5F8FD',
                  marginTop: 10,
                  letterSpacing: '0.06em',
                  transition: 'all 500ms var(--ease-liquid)',
                }}
              >
                倒垃圾
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 36, marginTop: 36 }}>
                <button
                  type="button"
                  onClick={() => switchScene('context')}
                  style={{ background: 'none', border: 'none', color: '#798594', fontSize: 12.5, cursor: 'pointer', letterSpacing: '0.06em' }}
                >
                  稍后处理
                </button>
                <div style={{ width: 32, height: 0.5, background: 'rgba(255,255,255,0.16)' }} />
                <button
                  type="button"
                  onClick={() => {
                    setNormalDone((v) => !v);
                    morphRef.current.capturePulse = 1;
                  }}
                  className="liquid-glass liquid-btn"
                  style={{
                    width: 86,
                    height: 86,
                    borderRadius: '50%',
                    color: normalDone ? '#B8D8C3' : '#F4F8FC',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <Check size={18} strokeWidth={1.5} />
                  <span style={{ fontSize: 10, letterSpacing: '0.1em' }}>{normalDone ? '已消散' : '确认完成'}</span>
                </button>
                <div style={{ width: 32, height: 0.5, background: 'rgba(255,255,255,0.16)' }} />
                <button
                  type="button"
                  onClick={() => switchScene('editor')}
                  style={{ background: 'none', border: 'none', color: '#798594', fontSize: 12.5, cursor: 'pointer', letterSpacing: '0.06em' }}
                >
                  微调详情
                </button>
              </div>
            </div>
          )}

          {/* 2.2 Periodic Satellite · Open Astronomical Dial (Zero Capsule Box) */}
          {satTab === 'periodic' && (
            <div
              key="sat-periodic"
              className="liquid-enter"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'auto',
              }}
            >
              <div style={{ position: 'relative', width: 340, height: 340 }}>
                <svg width="340" height="340" viewBox="0 0 340 340">
                  <circle cx="170" cy="170" r="142" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" strokeDasharray="2 7" />
                  <circle
                    cx="170"
                    cy="170"
                    r="142"
                    fill="none"
                    stroke="#B8D8C3"
                    strokeWidth="1.6"
                    strokeDasharray={periodicDone ? '892 892' : '595 892'}
                    strokeLinecap="round"
                    transform="rotate(-90 170 170)"
                    style={{ transition: 'stroke-dasharray 700ms var(--ease-liquid-morph)' }}
                  />
                  {/* Day ticks around the open void */}
                  {[0, 120, 240].map((deg, idx) => {
                    const rad = ((deg - 90) * Math.PI) / 180;
                    const x = 170 + Math.cos(rad) * 158;
                    const y = 170 + Math.sin(rad) * 158;
                    return (
                      <text
                        key={deg}
                        x={x}
                        y={y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={idx < 2 || periodicDone ? '#B8D8C3' : '#5F6B7A'}
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        D{idx + 1}
                      </text>
                    );
                  })}
                </svg>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                  }}
                >
                  <div className="font-mono-tech" style={{ fontSize: 10, color: '#B8D8C3', letterSpacing: '0.16em' }}>
                    {periodicDone ? '已进入下一周期休眠' : 'TEMPORAL ORBIT · 2 / 3 天'}
                  </div>
                  <div className="font-serif-title" style={{ fontSize: 34, color: '#F4F8FC', marginTop: 8 }}>
                    每三天洗袜子
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 22 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodicDone((v) => !v);
                        morphRef.current.capturePulse = 0.9;
                      }}
                      className={`liquid-chip ${periodicDone ? 'is-active' : ''}`}
                      style={{ padding: '7px 18px', fontSize: 12 }}
                    >
                      {periodicDone ? '唤醒本周期' : '完成本次环绕'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2.3 Composite Satellite · Vertical Depth Spine (No Checklist Card!) */}
          {satTab === 'composite' && (
            <div
              key="sat-composite"
              className="liquid-enter"
              style={{
                position: 'absolute',
                right: '14vw',
                top: '50%',
                transform: 'translateY(-50%)',
                pointerEvents: 'auto',
                width: 340,
              }}
            >
              <div className="font-mono-tech" style={{ fontSize: 10, color: '#9BB9EB', letterSpacing: '0.2em' }}>
                COCOON PASSAGE · 潮汐星茧
              </div>
              <div className="font-serif-title" style={{ fontSize: 32, color: '#F4F8FC', marginTop: 4 }}>
                周末大扫除
              </div>

              {/* Open Vertical Depth Spine */}
              <div style={{ position: 'relative', marginTop: 28, paddingLeft: 22, borderLeft: '0.5px solid rgba(255,255,255,0.16)', display: 'flex', flexDirection: 'column', gap: 22 }}>
                {['整理桌面与线材', '擦拭书架与窗台', '扫地拖地 · 唤醒星核'].map((step, i) => {
                  const done = i < cocoonStep;
                  const active = i === cocoonStep;
                  return (
                    <div
                      key={step}
                      onClick={() => setCocoonStep(i)}
                      style={{ position: 'relative', cursor: 'pointer', transition: 'all 400ms var(--ease-liquid)' }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          left: -26,
                          top: 7,
                          width: active ? 8 : 5,
                          height: active ? 8 : 5,
                          borderRadius: '50%',
                          background: done ? '#B8D8C3' : active ? '#9BB9EB' : '#4E5968',
                          boxShadow: active ? '0 0 14px #9BB9EB' : 'none',
                          transition: 'all 360ms var(--ease-liquid-spring)',
                        }}
                      />
                      <div className="font-mono-tech" style={{ fontSize: 9.5, color: done ? '#B8D8C3' : active ? '#9BB9EB' : '#5E6A79' }}>
                        SHELL 0{i + 1} {done ? '· 已剥离' : active ? '· 当前星壳' : ''}
                      </div>
                      <div
                        style={{
                          fontSize: active ? 20 : 14,
                          color: done ? 'rgba(225,232,239,0.34)' : active ? '#F6F9FF' : 'rgba(225,232,239,0.5)',
                          textDecoration: done ? 'line-through' : 'none',
                          marginTop: 3,
                          transition: 'all 380ms var(--ease-liquid)',
                        }}
                      >
                        {step}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 30 }}>
                <button
                  type="button"
                  onClick={() => {
                    setCocoonStep((s) => (s + 1) % 3);
                    morphRef.current.capturePulse = 1;
                  }}
                  className="liquid-glass liquid-glass-air liquid-btn"
                  style={{
                    borderRadius: 999,
                    padding: '9px 20px',
                    color: '#F4F8FC',
                    fontSize: 12.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  剥离当前星壳 <ArrowRight size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => switchScene('editor')}
                  style={{ background: 'none', border: 'none', color: '#798594', fontSize: 12, cursor: 'pointer' }}
                >
                  编辑步骤
                </button>
              </div>
            </div>
          )}

          {/* Bottom Satellite Experience Switcher */}
          <div style={{ position: 'fixed', bottom: 30, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'auto' }}>
            <LiquidSegmentedControl
              className="liquid-glass liquid-glass-air"
              value={satTab}
              onChange={setSatTab}
              options={[
                { id: 'normal', label: '普通 · 着陆时刻' },
                { id: 'periodic', label: '周期 · 时间环轨' },
                { id: 'composite', label: '复合 · 纵深星茧' },
              ]}
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          03 · 独立任务微调 (ON-DEMAND EDITOR — Hairline Sections, Zero Nested Boxes)
      ===================================================================== */}
      {activeScene === 'editor' && (
        <div key="sc-editor" className={sceneAnimClass} style={{ position: 'fixed', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          <aside
            className="liquid-glass"
            style={{
              position: 'fixed',
              top: 84,
              right: '6vw',
              bottom: 42,
              width: 'min(400px, 88vw)',
              borderRadius: 28,
              padding: '28px 30px',
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div>
                <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.18em' }}>
                  TASK EDITOR · 按需微调（与日常执行分离）
                </div>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="font-serif-title"
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '0.5px solid rgba(255,255,255,0.16)',
                    outline: 'none',
                    color: '#F5F8FD',
                    fontSize: 30,
                    padding: '8px 0 10px',
                    marginTop: 4,
                  }}
                />
              </div>

              <div>
                <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.14em', marginBottom: 10 }}>
                  卫星形态
                </div>
                <LiquidSegmentedControl
                  layout="grid"
                  value={editKind}
                  onChange={setEditKind}
                  style={{ width: '100%', background: 'rgba(255,255,255,0.035)', border: '0.5px solid rgba(255,255,255,0.08)' }}
                  options={[
                    { id: 'normal', label: '普通卫星' },
                    { id: 'periodic', label: '周期环轨' },
                    { id: 'composite', label: '复合星茧' },
                  ]}
                />
              </div>

              <div style={{ height: 0.5, background: 'rgba(255,255,255,0.09)' }} />

              {editKind === 'periodic' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: 'rgba(225,232,239,0.78)' }}>环绕周期</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => setEditInterval((n) => Math.max(1, n - 1))}
                    >
                      −
                    </button>
                    <span className="font-mono-tech" style={{ fontSize: 14, color: '#B8D8C3' }}>
                      每 {editInterval} 天
                    </span>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => setEditInterval((n) => Math.min(30, n + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.14em', marginBottom: 8 }}>
                  情境备注
                </div>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '0.5px solid rgba(255,255,255,0.12)',
                    outline: 'none',
                    color: 'rgba(232,238,245,0.82)',
                    fontSize: 13,
                    lineHeight: 1.65,
                    resize: 'none',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
            </div>

            {/* Quiet Bottom Low-Frequency Actions */}
            <div style={{ paddingTop: 16, borderTop: '0.5px solid rgba(255,255,255,0.09)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
                <button type="button" style={{ background: 'none', border: 'none', color: '#DEC49C', cursor: 'pointer' }}>
                  移入黑洞
                </button>
                <button type="button" style={{ background: 'none', border: 'none', color: '#798594', cursor: 'pointer' }}>
                  释放为彗星
                </button>
              </div>
              <button type="button" className="liquid-chip is-active" onClick={() => switchScene('satellites')}>
                完成微调
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* =====================================================================
          04 · AI 星尘低语 (WHISPERING DUST — Frameless in Open Space!)
      ===================================================================== */}
      {activeScene === 'whisper' && (
        <div key="sc-whisper" className={sceneAnimClass} style={{ position: 'fixed', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          {/* Diffuse Lavender Potential Satellite Anchor + Dotted Hairline */}
          <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            <circle
              cx="44%"
              cy="47%"
              r={whisperState === 'condensed' ? 6 : 26}
              fill={whisperState === 'condensed' ? '#B8D8C3' : 'rgba(200,176,229,0.12)'}
              stroke={whisperState === 'condensed' ? '#B8D8C3' : 'rgba(200,176,229,0.45)'}
              strokeWidth="0.8"
              strokeDasharray={whisperState === 'condensed' ? undefined : '2 5'}
              style={{ transition: 'all 600ms var(--ease-liquid-morph)' }}
            />
            <line
              x1="46%"
              y1="47%"
              x2="51%"
              y2="42%"
              stroke="rgba(200,176,229,0.42)"
              strokeWidth="0.7"
              strokeDasharray="2 4"
            />
            <line
              x1="51%"
              y1="42%"
              x2="55%"
              y2="42%"
              stroke="rgba(200,176,229,0.42)"
              strokeWidth="0.7"
              strokeDasharray="2 4"
            />
          </svg>

          {/* Frameless Poetic Whisper Floating Directly in the Void */}
          <div
            style={{
              position: 'absolute',
              left: '56%',
              top: '38%',
              width: 'min(380px, 40vw)',
              pointerEvents: 'auto',
              opacity: whisperState === 'dispersed' ? 0.22 : 1,
              transition: 'opacity 480ms var(--ease-liquid)',
              textShadow: '0 4px 24px rgba(3,4,5,0.95)',
            }}
          >
            <div className="font-mono-tech" style={{ fontSize: 10, color: '#C8B0E5', letterSpacing: '0.18em', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={11} /> WHISPERING DUST · 潜在卫星
            </div>
            <div className="font-serif-title" style={{ fontSize: 32, lineHeight: 1.32, color: '#F5F8FD', marginTop: 10 }}>
              最近有没有什么东西快用完了？
            </div>
            <div style={{ width: 120, height: 0.5, background: 'rgba(200,176,229,0.3)', margin: '14px 0' }} />
            <div style={{ fontSize: 12.5, color: 'rgba(225,232,239,0.58)', lineHeight: 1.65 }}>
              依附「宿舍 · 倒垃圾」自然浮现的开放式回忆线索，确认前不写入正式任务。
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 22 }}>
              <button
                type="button"
                className={`liquid-chip ${whisperState === 'condensed' ? 'is-active' : ''}`}
                onClick={() => {
                  setWhisperState('condensed');
                  morphRef.current.capturePulse = 1;
                }}
              >
                {whisperState === 'condensed' && <Check size={11} />}
                {whisperState === 'condensed' ? '已凝聚为正式卫星' : '凝聚为卫星'}
              </button>
              <button
                type="button"
                onClick={() => setWhisperState(whisperState === 'dispersed' ? 'floating' : 'dispersed')}
                style={{ background: 'none', border: 'none', color: '#798594', fontSize: 12, cursor: 'pointer' }}
              >
                {whisperState === 'dispersed' ? '重新浮现' : '让它消散'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          05 · 天体工作室 (CELESTIAL ATELIER — Digital Art Studio, Zero Boxes)
      ===================================================================== */}
      {activeScene === 'atelier' && (
        <div key="sc-atelier" className={sceneAnimClass} style={{ position: 'fixed', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          {/* Left Exhibition Artwork Placard */}
          <div style={{ position: 'absolute', left: '6vw', bottom: '10vh', pointerEvents: 'none' }}>
            <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.2em' }}>
              CELESTIAL ATELIER · LIVE SPECIMEN
            </div>
            <div className="font-serif-title" style={{ fontSize: 44, color: '#F4F8FC', marginTop: 4 }}>
              宿舍
            </div>
            <div className="font-mono-tech" style={{ fontSize: 10.5, color: atelierColor, marginTop: 6 }}>
              SCALE {atelierScale} · COHESION {atelierCohesion} · HALO {atelierDispersion}
            </div>
          </div>

          {/* Right Frameless Artist Ribbon — Pigments & Tactile Hairline Tracks */}
          <div
            style={{
              position: 'absolute',
              right: '6vw',
              top: '50%',
              transform: 'translateY(-50%)',
              width: 260,
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
            }}
          >
            {/* Floating Pigment Orbs */}
            <div>
              <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.16em', marginBottom: 12 }}>
                星尘色相
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                {PALETTE_SWATCHES.map((sw) => {
                  const active = atelierColor === sw.hex;
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      onClick={() => setAtelierColor(sw.hex)}
                      style={{
                        width: active ? 24 : 18,
                        height: active ? 24 : 18,
                        borderRadius: '50%',
                        background: sw.hex,
                        border: active ? '1.5px solid #FFFFFF' : '0.5px solid rgba(255,255,255,0.2)',
                        boxShadow: active ? `0 0 18px ${sw.hex}` : 'none',
                        cursor: 'pointer',
                        transition: 'all 360ms var(--ease-liquid-spring)',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div style={{ height: 0.5, background: 'rgba(255,255,255,0.12)' }} />

            {/* Perceptual Hairline Sliders */}
            {(
              [
                ['天体尺度', atelierScale, setAtelierScale],
                ['引力凝聚', atelierCohesion, setAtelierCohesion],
                ['外晕弥散', atelierDispersion, setAtelierDispersion],
              ] as const
            ).map(([label, val, setter]) => (
              <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'rgba(232,238,245,0.78)', letterSpacing: '0.06em' }}>{label}</span>
                  <span className="font-mono-tech" style={{ fontSize: 10.5, color: '#798594' }}>
                    {val}
                  </span>
                </div>
                <input
                  type="range"
                  className="star-slider"
                  min={20}
                  max={100}
                  value={val}
                  onChange={(e) => setter(Number(e.target.value))}
                />
              </div>
            ))}

            <div style={{ height: 0.5, background: 'rgba(255,255,255,0.12)' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className={`liquid-chip ${atelierRing ? 'is-active' : ''}`}
                onClick={() => setAtelierRing((r) => !r)}
              >
                {atelierRing ? '行星光环 · 开' : '行星光环 · 关'}
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  const pick = PALETTE_SWATCHES[Math.floor(Math.random() * PALETTE_SWATCHES.length)];
                  setAtelierColor(pick.hex);
                  setAtelierScale(48 + Math.floor(Math.random() * 48));
                  setAtelierRing(Math.random() > 0.35);
                }}
              >
                <Dices size={13} />
                随机
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          06 · 宇宙目录 & 观测馆 (EXHIBITION CATALOG — Hairline Dividers, Zero Nested Boxes)
      ===================================================================== */}
      {activeScene === 'directory' && (
        <div
          key="sc-directory"
          className={sceneAnimClass}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            className="liquid-glass"
            style={{
              borderRadius: 30,
              padding: '32px 38px',
              width: 'min(680px, 90vw)',
              pointerEvents: 'auto',
            }}
          >
            {/* Header Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <div className="font-mono-tech" style={{ fontSize: 10, color: '#798594', letterSpacing: '0.2em' }}>
                  {dirTab === 'directory' ? 'YOUNIVERSE / CATALOG' : 'YOUNIVERSE / OBSERVATORY'}
                </div>
                <div className="font-serif-title" style={{ fontSize: 36, color: '#F4F8FC', marginTop: 4 }}>
                  {dirTab === 'directory' ? '星系与行星目录' : '一些尚未远去的念头。'}
                </div>
              </div>
              <LiquidSegmentedControl
                value={dirTab}
                onChange={setDirTab}
                style={{ background: 'rgba(255,255,255,0.04)', border: '0.5px solid rgba(255,255,255,0.08)' }}
                options={[
                  { id: 'directory', label: '宇宙目录' },
                  { id: 'observatory', label: '私人观测馆' },
                ]}
              />
            </div>

            {dirTab === 'directory' ? (
              <div key="dir-list" className="liquid-enter" style={{ marginTop: 22 }}>
                {/* Galaxy Filter Text Tabs (No Boxes) */}
                <div style={{ display: 'flex', gap: 20, paddingBottom: 12, borderBottom: '0.5px solid rgba(255,255,255,0.1)', fontSize: 12 }}>
                  {(
                    [
                      ['all', '全部星系 (4)'],
                      ['life', '生活星系 (2)'],
                      ['study', '成长与关系 (2)'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveGalaxy(id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: activeGalaxy === id ? '#F4F8FC' : '#798594',
                        borderBottom: activeGalaxy === id ? '1px solid #9BB9EB' : '1px solid transparent',
                        paddingBottom: 6,
                        cursor: 'pointer',
                        transition: 'all 260ms var(--ease-liquid)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Exhibition Index Rows — Hairline Separated, Zero Nested Rounded Rectangles */}
                <div>
                  {[
                    { idx: '01', name: '宿舍', galaxy: 'life', galaxyName: '生活星系', sats: '3 卫星', color: '#B8D8C3' },
                    { idx: '02', name: '出门', galaxy: 'life', galaxyName: '生活星系', sats: '1 复合星茧', color: '#DEC49C' },
                    { idx: '03', name: '学习', galaxy: 'study', galaxyName: '成长星系', sats: '2 卫星', color: '#9BB9EB' },
                    { idx: '04', name: '关系', galaxy: 'study', galaxyName: '关系星系', sats: '1 卫星', color: '#C8B0E5' },
                  ]
                    .filter((p) => activeGalaxy === 'all' || p.galaxy === activeGalaxy)
                    .map((p) => (
                      <div
                        key={p.idx}
                        onClick={() => switchScene('context')}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '42px 1fr 140px 80px',
                          alignItems: 'center',
                          padding: '15px 6px',
                          borderBottom: '0.5px solid rgba(255,255,255,0.08)',
                          cursor: 'pointer',
                          transition: 'padding-left 360ms var(--ease-liquid-spring), background 300ms var(--ease-liquid)',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.paddingLeft = '14px';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.paddingLeft = '6px';
                        }}
                      >
                        <span className="font-mono-tech" style={{ fontSize: 11, color: '#697585' }}>
                          {p.idx}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 16, color: '#F2F6FC' }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: p.color }} />
                          {p.name}
                        </span>
                        <span className="font-mono-tech" style={{ fontSize: 11, color: '#798594' }}>
                          {p.galaxyName}
                        </span>
                        <span className="font-mono-tech" style={{ fontSize: 11, color: p.color, textAlign: 'right' }}>
                          {p.sats} →
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <div key="obs-list" className="liquid-enter" style={{ marginTop: 22 }}>
                <div style={{ fontSize: 12, color: '#798594', paddingBottom: 14, borderBottom: '0.5px solid rgba(255,255,255,0.1)' }}>
                  3 个待关注的记忆信号 · 引用投影，不复制或移动原卫星
                </div>
                <div>
                  {[
                    { id: 'obs-1', idx: '01', title: '每三天洗袜子', meta: '宿舍 · 周期已到', color: '#B8D8C3' },
                    { id: 'obs-2', idx: '02', title: '整理矩阵错题', meta: '学习 · 长期未访问', color: '#9BB9EB' },
                    { id: 'obs-3', idx: '03', title: '回复朋友消息', meta: '关系 · 未完成', color: '#C8B0E5' },
                  ].map((item) => {
                    const pinned = obsPinned.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        onClick={() =>
                          setObsPinned((prev) =>
                            prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                          )
                        }
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '40px 1fr auto',
                          alignItems: 'center',
                          padding: '16px 6px',
                          borderBottom: '0.5px solid rgba(255,255,255,0.08)',
                          cursor: 'pointer',
                        }}
                      >
                        <span className="font-mono-tech" style={{ fontSize: 11, color: '#697585' }}>
                          {item.idx}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: item.color,
                              boxShadow: pinned ? `0 0 12px ${item.color}` : 'none',
                              transition: 'box-shadow 360ms var(--ease-liquid)',
                            }}
                          />
                          <div>
                            <div style={{ fontSize: 15, color: '#F2F6FC' }}>{item.title}</div>
                            <div className="font-mono-tech" style={{ fontSize: 10.5, color: '#798594', marginTop: 2 }}>
                              {item.meta}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`liquid-chip ${pinned ? 'is-active' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setObsPinned((prev) =>
                              prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                            );
                          }}
                        >
                          {pinned && <Check size={11} strokeWidth={2.2} />}
                          {pinned ? '已加入关注' : '投影关注'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
