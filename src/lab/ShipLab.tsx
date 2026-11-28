import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ArrowLeft, Columns3, Eye, Pause, Play, Sparkles } from 'lucide-react';
import { Starfield } from '../core/particles/Starfield';
import { buildShipStudy, BuiltShipStudy, SHIP_STUDY_LIST, ShipStudyId } from './shipStudies';

/**
 * Standalone Youniverse Origami Spacecraft Atelier (?shiplab=1)
 * Explores 3 aesthetically distinct material & line expressions of the exact existing ship geometry:
 * - A: 星丝折纸 (Starlight Filaments)
 * - B: 星尘凝聚 (Pure Stardust Origami)
 * - C: 光纱折翼 (Luminous Gossamer Veil)
 * Supports both Triptych side-by-side comparison and Solo 360° close-up inspection.
 */
export const ShipLab: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<'triptych' | 'solo'>('triptych');
  const [activeId, setActiveId] = useState<ShipStudyId>('filament');
  const [cruising, setCruising] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);

  const viewModeRef = useRef(viewMode);
  const activeIdRef = useRef(activeId);
  const cruisingRef = useRef(cruising);
  const autoRotateRef = useRef(autoRotate);
  const orbitRef = useRef({ yaw: 0.56, pitch: 0.32, dist: 2.35 });

  useEffect(() => {
    viewModeRef.current = viewMode;
    orbitRef.current =
      viewMode === 'triptych'
        ? { yaw: 0.0, pitch: 0.34, dist: 4.9 }
        : { yaw: 0.58, pitch: 0.32, dist: 1.95 };
  }, [viewMode]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    cruisingRef.current = cruising;
  }, [cruising]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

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

    const camera = new THREE.PerspectiveCamera(44, container.clientWidth / container.clientHeight, 0.05, 2400);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.36,
      0.48,
      0.56
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const starfield = new Starfield();
    scene.add(starfield.group);

    // Build all 3 origami spacecraft studies once
    const studies: Record<ShipStudyId, BuiltShipStudy> = {
      filament: buildShipStudy('filament'),
      stardust: buildShipStudy('stardust'),
      gossamer: buildShipStudy('gossamer'),
    };
    const holders: Record<ShipStudyId, THREE.Group> = {
      filament: new THREE.Group(),
      stardust: new THREE.Group(),
      gossamer: new THREE.Group(),
    };
    (['filament', 'stardust', 'gossamer'] as ShipStudyId[]).forEach((id) => {
      holders[id].add(studies[id].group);
      scene.add(holders[id]);
    });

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
      orbitRef.current.yaw -= (e.clientX - lastX) * 0.006;
      orbitRef.current.pitch = THREE.MathUtils.clamp(
        orbitRef.current.pitch + (e.clientY - lastY) * 0.006,
        -1.25,
        1.25
      );
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.dist = THREE.MathUtils.clamp(
        orbitRef.current.dist * (1 + e.deltaY * 0.001),
        1.1,
        8.5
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

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let spinAngle = 0.45;
    const smoothCam = new THREE.Vector3(0, 1.4, 4.6);

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      if (autoRotateRef.current) {
        spinAngle += dt * 0.36;
      }

      const mode = viewModeRef.current;
      const curId = activeIdRef.current;
      const isCruise = cruisingRef.current;

      const xTargets: Record<ShipStudyId, number> = {
        filament: -1.48,
        stardust: 0,
        gossamer: 1.48,
      };

      (['filament', 'stardust', 'gossamer'] as ShipStudyId[]).forEach((id, idx) => {
        const holder = holders[id];
        const study = studies[id];
        const visible = mode === 'triptych' || id === curId;
        holder.visible = visible;
        if (!visible) return;

        const targetX = mode === 'triptych' ? xTargets[id] : 0;
        const bobY = Math.sin(elapsed * 1.15 + idx * 1.6) * 0.035;
        holder.position.x = THREE.MathUtils.lerp(holder.position.x, targetX, 1 - Math.exp(-6 * dt));
        holder.position.y = bobY;

        // Graceful origami presentation angle
        study.group.rotation.y = spinAngle;
        study.group.rotation.x = Math.sin(elapsed * 0.7 + idx) * 0.08 - 0.12;
        study.group.rotation.z = Math.cos(elapsed * 0.6 + idx) * 0.09;
        study.update(dt, elapsed, isCruise);
      });

      const { yaw, pitch, dist } = orbitRef.current;
      const desiredCam = new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      );
      smoothCam.lerp(desiredCam, 1 - Math.exp(-7 * dt));
      camera.position.copy(smoothCam);
      camera.lookAt(0, 0, 0);

      starfield.update(elapsed);
      composer.render();
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      (['filament', 'stardust', 'gossamer'] as ShipStudyId[]).forEach((id) => studies[id].dispose());
      starfield.dispose();
      composer.dispose();
      renderer.dispose();
      if (dom.parentElement === container) container.removeChild(dom);
    };
  }, []);

  const activeMeta = SHIP_STUDY_LIST.find((s) => s.id === activeId)!;

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', background: '#050609' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Top Left Header */}
      <div
        style={{
          position: 'fixed',
          top: 22,
          left: 26,
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <a
            href="/"
            className="liquid-glass liquid-glass-air liquid-btn"
            style={{
              borderRadius: 999,
              padding: '6px 14px',
              color: '#E8EEF5',
              fontSize: 12,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <ArrowLeft size={13} /> 返回主宇宙
          </a>
          <div>
            <div className="font-mono-tech" style={{ fontSize: 9.5, color: '#798594', letterSpacing: '0.2em' }}>
              YOUNIVERSE · ORIGAMI SPACECRAFT ATELIER
            </div>
            <div className="font-serif-title" style={{ fontSize: 24, color: '#F5F8FD', lineHeight: 1.1 }}>
              星光折纸飞船 · 三材质独立探索
            </div>
          </div>
        </div>
      </div>

      {/* Top Right Controls */}
      <div
        style={{
          position: 'fixed',
          top: 22,
          right: 26,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <button
          type="button"
          className={`liquid-chip ${viewMode === 'triptych' ? 'is-active' : ''}`}
          onClick={() => setViewMode('triptych')}
        >
          <Columns3 size={12} /> 三版本同屏对比
        </button>
        <button
          type="button"
          className={`liquid-chip ${viewMode === 'solo' ? 'is-active' : ''}`}
          onClick={() => setViewMode('solo')}
        >
          <Eye size={12} /> 单版本特写
        </button>
        <button
          type="button"
          className={`liquid-chip ${cruising ? 'is-active' : ''}`}
          onClick={() => setCruising((v) => !v)}
        >
          <Sparkles size={12} /> {cruising ? '巡航光流 · 开' : '悬停静谧态'}
        </button>
        <button
          type="button"
          className="ghost-btn"
          onClick={() => setAutoRotate((v) => !v)}
          title={autoRotate ? '暂停旋转' : '继续旋转'}
        >
          {autoRotate ? <Pause size={14} /> : <Play size={14} />}
        </button>
      </div>

      {/* Bottom Interactive Selection Cards */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          width: viewMode === 'triptych' ? 'min(980px, 92vw)' : 'min(540px, 90vw)',
          display: 'grid',
          gridTemplateColumns: viewMode === 'triptych' ? 'repeat(3, 1fr)' : '1fr',
          gap: 14,
        }}
      >
        {(viewMode === 'triptych' ? SHIP_STUDY_LIST : [activeMeta]).map((item) => {
          const isSelected = item.id === activeId;
          return (
            <div
              key={item.id}
              onClick={() => {
                setActiveId(item.id);
                if (viewMode === 'triptych') setViewMode('solo');
              }}
              className={`liquid-glass liquid-glass-air ${isSelected && viewMode === 'solo' ? 'is-active' : ''}`}
              style={{
                borderRadius: 22,
                padding: '16px 20px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                borderColor: isSelected ? 'rgba(155, 185, 235, 0.35)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="font-mono-tech" style={{ fontSize: 11, color: '#9BB9EB' }}>
                    0{item.code === 'A' ? 1 : item.code === 'B' ? 2 : 3}
                  </span>
                  <span className="font-serif-title" style={{ fontSize: 21, color: '#F5F8FD' }}>
                    {item.name}
                  </span>
                </div>
                <span className="font-mono-tech" style={{ fontSize: 9.5, color: '#8A96A6' }}>
                  {item.direction}
                </span>
              </div>

              <div style={{ fontSize: 12, color: 'rgba(225, 232, 239, 0.7)', lineHeight: 1.6 }}>
                {item.summary}
              </div>

              {viewMode === 'solo' ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  {SHIP_STUDY_LIST.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`liquid-chip ${tab.id === activeId ? 'is-active' : ''}`}
                      style={{ padding: '4px 12px', fontSize: 11 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveId(tab.id);
                      }}
                    >
                      {tab.code} · {tab.name}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="font-mono-tech" style={{ fontSize: 10, color: '#9BB9EB', marginTop: 2 }}>
                  点击进入 360° 特写检视 →
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
