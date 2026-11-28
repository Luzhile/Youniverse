import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Dices } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

const ATELIER_PALETTE = [
  { name: '翠岚', hex: '#7DD3A8' },
  { name: '蔚蓝', hex: '#6BA4FF' },
  { name: '绯紫', hex: '#D48CE8' },
  { name: '琥珀', hex: '#F2B56B' },
  { name: '雾玫', hex: '#E88DA1' },
  { name: '海雾', hex: '#6FD5DC' },
];

/**
 * Youniverse UI 2.0 — Celestial Atelier (D-Class Independent Digital Art Studio)
 * - Live 3D Pure-Volumetric planet occupies 75% of the viewport as the sole artwork
 * - Frameless artist ribbon on the right (zero nested boxes)
 * - Three-tier parameters: Base Appearance -> Dynamic Form -> Collapsible Advanced Engineering
 * - Galaxy assignment is intentionally excluded (lives in UniverseDirectoryFragment)
 */
export const CelestialAtelierFragment: React.FC = () => {
  const {
    activeSurface,
    atelierPlanetId,
    selection,
    planets,
    tasks,
    closeSurface,
    updatePlanetAppearance,
    renamePlanet,
    requestNavigate,
  } = useUniverseStore();

  const [advancedOpen, setAdvancedOpen] = useState(false);

  const targetPlanet =
    (atelierPlanetId ? planets.find((p) => p.id === atelierPlanetId) : undefined) ??
    (selection?.type === 'planet'
      ? planets.find((p) => p.id === selection.id)
      : selection?.type === 'satellite'
        ? planets.find((p) => p.id === tasks.find((t) => t.id === selection.id)?.planetId)
        : planets[0]);

  // Auto-frame the parent planet cleanly when entering Celestial Atelier from a satellite
  useEffect(() => {
    if (activeSurface === 'atelier' && targetPlanet && (selection?.type !== 'planet' || selection.id !== targetPlanet.id)) {
      requestNavigate({ type: 'planet', id: targetPlanet.id }, false);
    }
  }, [activeSurface, targetPlanet?.id]);

  const { mounted, exiting } = useAnimatedPresence(activeSurface === 'atelier' && Boolean(targetPlanet), 300);

  if (!mounted || !targetPlanet) return null;
  const app = targetPlanet.appearance;

  const handleRandomize = () => {
    const pick = ATELIER_PALETTE[Math.floor(Math.random() * ATELIER_PALETTE.length)];
    updatePlanetAppearance(targetPlanet.id, {
      color: pick.hex,
      seed: Math.floor(Math.random() * 99999),
      radius: Number((5.2 + Math.random() * 4.6).toFixed(1)),
      density: Number((0.6 + Math.random() * 1.1).toFixed(2)),
      dispersion: Number((0.12 + Math.random() * 0.55).toFixed(2)),
      spin: Number((0.03 + Math.random() * 0.14).toFixed(3)),
      ring: Math.random() > 0.35,
      shape: Math.random() > 0.72 ? 'ellipsoid' : 'sphere',
    });
  };

  return (
    <div
      className={exiting ? 'liquid-exit' : 'liquid-enter'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 34,
        pointerEvents: 'none',
        textShadow: '0 2px 16px rgba(3, 4, 5, 0.95)',
      }}
    >
      {/* Top-Left Return to Universe */}
      <div style={{ position: 'fixed', top: 22, left: 26, pointerEvents: 'auto' }}>
        <button
          type="button"
          className="liquid-glass liquid-glass-air liquid-btn"
          onClick={closeSurface}
          style={{
            borderRadius: 999,
            padding: '7px 16px',
            color: '#F2F6FC',
            fontSize: 13.5,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
          }}
        >
          <ArrowLeft size={13} />
          返回宇宙
        </button>
      </div>

      {/* Bottom-Left Exhibition Specimen Placard (Inline Editable Name) */}
      <div style={{ position: 'fixed', left: '5vw', bottom: '8vh', pointerEvents: 'auto', maxWidth: 320 }}>
        <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', letterSpacing: '0.2em' }}>
          CELESTIAL ATELIER · LIVE SPECIMEN
        </div>
        <input
          value={targetPlanet.name}
          onChange={(e) => renamePlanet(targetPlanet.id, e.target.value)}
          className="font-serif-title"
          style={{
            background: 'transparent',
            border: 'none',
            borderBottom: '0.5px solid rgba(255,255,255,0.16)',
            outline: 'none',
            color: '#F5F8FD',
            fontSize: 44,
            width: 260,
            padding: '4px 0',
            marginTop: 4,
          }}
        />
        <div className="font-mono-tech" style={{ fontSize: 12, color: app.color, marginTop: 8 }}>
          R {app.radius.toFixed(1)} · DENSITY {app.density.toFixed(2)} · HALO {Math.round(app.dispersion * 100)}%
        </div>
      </div>

      {/* Right Frameless Artist Ribbon */}
      <div
        style={{
          position: 'fixed',
          right: '5vw',
          top: '50%',
          transform: 'translateY(-50%)',
          width: 270,
          maxHeight: '82vh',
          overflowY: 'auto',
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          padding: '8px 4px',
        }}
      >
        {/* Tier 1: Base Appearance — Pigment Orbs */}
        <div>
          <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', letterSpacing: '0.16em', marginBottom: 12 }}>
            星尘色相
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {ATELIER_PALETTE.map((sw) => {
              const active = app.color.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  onClick={() => updatePlanetAppearance(targetPlanet.id, { color: sw.hex })}
                  style={{
                    width: active ? 24 : 18,
                    height: active ? 24 : 18,
                    borderRadius: '50%',
                    background: sw.hex,
                    border: active ? '1.5px solid #FFFFFF' : '0.5px solid rgba(255,255,255,0.22)',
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

        {/* Perceptual Hairline Tracks */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
              <span style={{ color: 'rgba(232,238,245,0.82)' }}>天体尺度</span>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{app.radius.toFixed(1)}</span>
            </div>
            <input
              type="range"
              className="star-slider"
              min={4.2}
              max={11.5}
              step={0.1}
              value={app.radius}
              onChange={(e) => updatePlanetAppearance(targetPlanet.id, { radius: Number(e.target.value) })}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
              <span style={{ color: 'rgba(232,238,245,0.82)' }}>引力凝聚</span>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{app.density.toFixed(2)}</span>
            </div>
            <input
              type="range"
              className="star-slider"
              min={0.3}
              max={2.0}
              step={0.05}
              value={app.density}
              onChange={(e) => updatePlanetAppearance(targetPlanet.id, { density: Number(e.target.value) })}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
              <span style={{ color: 'rgba(232,238,245,0.82)' }}>外晕弥散</span>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{Math.round(app.dispersion * 100)}%</span>
            </div>
            <input
              type="range"
              className="star-slider"
              min={0.05}
              max={0.95}
              step={0.02}
              value={app.dispersion}
              onChange={(e) => updatePlanetAppearance(targetPlanet.id, { dispersion: Number(e.target.value) })}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
              <span style={{ color: 'rgba(232,238,245,0.82)' }}>星云流动</span>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{app.spin.toFixed(2)}</span>
            </div>
            <input
              type="range"
              className="star-slider"
              min={0.01}
              max={0.28}
              step={0.01}
              value={app.spin}
              onChange={(e) => updatePlanetAppearance(targetPlanet.id, { spin: Number(e.target.value) })}
            />
          </label>
        </div>

        {/* Tier 2: Dynamic Form Toggles */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`liquid-chip ${app.ring ? 'is-active' : ''}`}
            onClick={() => updatePlanetAppearance(targetPlanet.id, { ring: !app.ring })}
          >
            {app.ring ? '行星光环 · 开' : '行星光环 · 关'}
          </button>
          <button
            type="button"
            className={`liquid-chip ${app.shape === 'ellipsoid' ? 'is-active' : ''}`}
            onClick={() =>
              updatePlanetAppearance(targetPlanet.id, {
                shape: app.shape === 'sphere' ? 'ellipsoid' : 'sphere',
              })
            }
          >
            形态 · {app.shape === 'sphere' ? '正球' : '椭球'}
          </button>
        </div>

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.12)' }} />

        {/* Tier 3: Collapsible Advanced Engineering Settings */}
        <div>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            style={{
              background: 'none',
              border: 'none',
              color: '#798594',
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            高级工程参数 {advancedOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>

          {advancedOpen && (
            <div className="liquid-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ color: '#8A96A6' }}>粒子规模</span>
                  <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{app.particleCount}</span>
                </div>
                <input
                  type="range"
                  className="star-slider"
                  min={2500}
                  max={14000}
                  step={500}
                  value={app.particleCount}
                  onChange={(e) => updatePlanetAppearance(targetPlanet.id, { particleCount: Number(e.target.value) })}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ color: '#8A96A6' }}>轴倾角</span>
                  <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>{app.tilt.toFixed(2)} rad</span>
                </div>
                <input
                  type="range"
                  className="star-slider"
                  min={-0.8}
                  max={0.8}
                  step={0.04}
                  value={app.tilt}
                  onChange={(e) => updatePlanetAppearance(targetPlanet.id, { tilt: Number(e.target.value) })}
                />
              </label>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
          <button type="button" className="ghost-btn" onClick={handleRandomize}>
            <Dices size={13} /> 随机生成
          </button>
          <button type="button" className="liquid-chip is-active" onClick={closeSurface}>
            保存天体
          </button>
        </div>
      </div>
    </div>
  );
};
