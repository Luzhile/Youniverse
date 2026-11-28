import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Starfield } from '../core/particles/Starfield';
import { buildParticleStudy, BuiltStudy, MorphStateMode, STUDY_LIST, StudyId } from './planetStudies';

const PALETTES = [
  { name: '星蓝', hex: '#9BB9EB' },
  { name: '月绿', hex: '#B8D8C3' },
  { name: '淡紫', hex: '#C8B0E5' },
  { name: '暖沙', hex: '#DEC49C' },
];

function getInitialStudy(): StudyId {
  const params = new URLSearchParams(window.location.search);
  const p = params.get('preset')?.toUpperCase();
  if (p === 'C1' || p === 'C2' || p === 'C3' || p === 'C4') return p;
  return 'C1';
}

/**
 * Standalone Youniverse Particle Lab (?lab=1):
 * Volumetric Core (Scheme C) deep exploration + live Task-State Morphing preview
 * (Stable / Potential Cloud / Gravitational Capture Pulse / Completion Dissipation)
 */
export const ParticleLab: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [studyId, setStudyId] = useState<StudyId>(getInitialStudy);
  const [colorHex, setColorHex] = useState<string>('#9BB9EB');
  const [withRing, setWithRing] = useState<boolean>(true);
  const [morphMode, setMorphMode] = useState<MorphStateMode>('stable');
  const [particleCount, setParticleCount] = useState<number>(0);

  const studyRef = useRef<BuiltStudy | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const morphModeRef = useRef<MorphStateMode>('stable');
  const morphValuesRef = useRef({ potential: 0, dissipate: 0, capturePulse: 0 });
  const cameraAnglesRef = useRef({ yaw: 0.42, pitch: 0.16, dist: 44 });

  useEffect(() => {
    morphModeRef.current = morphMode;
    if (morphMode === 'capture') {
      morphValuesRef.current.capturePulse = 0.01;
    }
  }, [morphMode]);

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
    scene.background = new THREE.Color().setRGB(0.0016, 0.002, 0.0034);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 2600);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.3,
      0.44,
      0.58
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const starfield = new Starfield();
    scene.add(starfield.group);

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
      cameraAnglesRef.current.yaw -= (e.clientX - lastX) * 0.005;
      cameraAnglesRef.current.pitch = THREE.MathUtils.clamp(
        cameraAnglesRef.current.pitch + (e.clientY - lastY) * 0.005,
        -1.2,
        1.2
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraAnglesRef.current.dist = THREE.MathUtils.clamp(
        cameraAnglesRef.current.dist * (1 + e.deltaY * 0.001),
        22,
        110
      );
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

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      // Smoothly animate task-state morphing uniforms
      const mv = morphValuesRef.current;
      const mode = morphModeRef.current;
      const targetPot = mode === 'potential' ? 1 : 0;
      const targetDiss = mode === 'dissipate' ? 1 : 0;
      mv.potential = THREE.MathUtils.lerp(mv.potential, targetPot, 1 - Math.exp(-3.2 * dt));
      mv.dissipate = THREE.MathUtils.lerp(mv.dissipate, targetDiss, 1 - Math.exp(-2.6 * dt));
      if (mv.capturePulse > 0) {
        mv.capturePulse += dt * 0.85;
        if (mv.capturePulse >= 1) {
          mv.capturePulse = 0;
          if (morphModeRef.current === 'capture') {
            morphModeRef.current = 'stable';
            setMorphMode('stable');
          }
        }
      }

      const { yaw, pitch, dist } = cameraAnglesRef.current;
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(0, 0, 0);

      starfield.update(elapsed);
      studyRef.current?.update(dt, elapsed, mv);
      composer.render();
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      studyRef.current?.dispose();
      starfield.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (studyRef.current) {
      scene.remove(studyRef.current.group);
      studyRef.current.dispose();
    }
    const next = buildParticleStudy(studyId, colorHex, withRing);
    scene.add(next.group);
    studyRef.current = next;
    setParticleCount(next.particleCount);
  }, [studyId, colorHex, withRing]);

  const activeMeta = STUDY_LIST.find((s) => s.id === studyId)!;

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', background: '#050609' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Top Left: Volumetric C Variants Switcher */}
      <div
        style={{
          position: 'fixed',
          top: 20,
          left: 24,
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <span className="font-serif-title" style={{ fontSize: 22, color: '#E8EFF9' }}>
            Youniverse · Particle Lab
          </span>
          <span className="font-mono-tech" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            VOLUMETRIC CORE STUDIES · {particleCount.toLocaleString()} PTS
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STUDY_LIST.map((s) => (
            <button
              key={s.id}
              className={`subtle-btn ${studyId === s.id ? 'active' : ''}`}
              onClick={() => {
                setStudyId(s.id);
                const url = new URL(window.location.href);
                url.searchParams.set('lab', '1');
                url.searchParams.set('preset', s.id);
                window.history.replaceState({}, '', url.toString());
              }}
            >
              {s.name}
            </button>
          ))}
        </div>

        {/* Task-State Morphing Language Preview */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="font-mono-tech" style={{ fontSize: 10, color: 'var(--text-muted)', marginRight: 4 }}>
            任务态演练:
          </span>
          {(
            [
              ['stable', '稳定凝聚'],
              ['potential', '潜在弥散（AI线索）'],
              ['capture', '引力脉冲（彗星捕获）'],
              ['dissipate', '完成消散'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              className={`subtle-btn ${morphMode === mode ? 'active' : ''}`}
              style={{ padding: '4px 9px', fontSize: 11 }}
              onClick={() => setMorphMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Top Right: Palette, Ring & Controls */}
      <div
        style={{
          position: 'fixed',
          top: 20,
          right: 24,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          {PALETTES.map((p) => (
            <button
              key={p.hex}
              onClick={() => setColorHex(p.hex)}
              title={p.name}
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: p.hex,
                border: colorHex === p.hex ? '2px solid #FFFFFF' : '1px solid rgba(255,255,255,0.2)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
        <button className={`subtle-btn ${withRing ? 'active' : ''}`} onClick={() => setWithRing(!withRing)}>
          光环：{withRing ? '开' : '关'}
        </button>
        <button
          className="subtle-btn"
          onClick={() => {
            cameraAnglesRef.current = { yaw: 0.42, pitch: 0.16, dist: 44 };
          }}
        >
          重置视角
        </button>
        <a href="/" className="subtle-btn" style={{ textDecoration: 'none' }}>
          返回主宇宙
        </a>
      </div>

      {/* Bottom Left: Current Study Caption */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          left: 24,
          zIndex: 20,
          maxWidth: 500,
          pointerEvents: 'none',
          textShadow: '0 2px 12px rgba(5,6,9,0.95)',
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 500, color: '#EEF2FA', marginBottom: 4 }}>
          {activeMeta.name} — {activeMeta.subtitle}
        </div>
        <div style={{ fontSize: 12, color: 'rgba(225,230,239,0.68)', lineHeight: 1.55 }}>
          {activeMeta.concept}
        </div>
      </div>
    </div>
  );
};
