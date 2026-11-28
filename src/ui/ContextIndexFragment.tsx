import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

/**
 * Youniverse UI 2.0 — Optional Frameless Planet Context Index (B-Class Info Island)
 * - No outer heavy rectangle or nested cards: pure exhibition typography + 0.5px hairlines
 * - Only shows satellites belonging to the focused planet
 * - Hovering a satellite row softly reveals "编辑" (opens independent TaskEditorFragment)
 */
export const ContextIndexFragment: React.FC = () => {
  const {
    activeSurface,
    selection,
    planets,
    tasks,
    selectEntity,
    openSurface,
    closeSurface,
    toggleTaskComplete,
  } = useUniverseStore();

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showAllArchived, setShowAllArchived] = useState(false);

  const { mounted, exiting } = useAnimatedPresence(activeSurface === 'context_index', 340);
  if (!mounted) return null;

  const focusedPlanet =
    selection?.type === 'planet'
      ? planets.find((p) => p.id === selection.id)
      : selection?.type === 'satellite'
        ? planets.find((p) => p.id === tasks.find((t) => t.id === selection.id)?.planetId)
        : planets[0];

  if (!focusedPlanet) return null;

  const planetIdx = Math.max(1, planets.findIndex((p) => p.id === focusedPlanet.id) + 1);
  const activeSats = tasks.filter((t) => t.planetId === focusedPlanet.id && t.placement === 'satellite');
  const archivedSats = tasks.filter((t) => t.planetId === focusedPlanet.id && t.placement === 'archive');

  return (
    <div
      className={exiting ? 'liquid-exit-right' : 'liquid-slide-from-right'}
      style={{
        position: 'fixed',
        top: 64,
        right: 0,
        bottom: 0,
        width: 'min(420px, 88vw)',
        zIndex: 22,
        background:
          'linear-gradient(90deg, transparent 0%, rgba(5, 7, 11, 0.72) 22%, rgba(5, 7, 11, 0.88) 100%)',
        padding: '28px 40px 44px 56px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        textShadow: '0 2px 14px rgba(3, 4, 5, 0.9)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
        {/* Exhibition Placard Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', letterSpacing: '0.2em' }}>
              CONTEXT / 0{planetIdx}
            </div>
            <div className="font-serif-title" style={{ fontSize: 44, color: '#F5F8FD', lineHeight: 1.05, marginTop: 6 }}>
              {focusedPlanet.name}
            </div>
            <div className="font-mono-tech" style={{ fontSize: 12, color: focusedPlanet.appearance.color, marginTop: 8 }}>
              {activeSats.length} 颗在轨卫星 · {archivedSats.length} 项已归档
            </div>
          </div>
          <button type="button" className="ghost-btn" style={{ padding: 6 }} onClick={closeSurface}>
            <X size={15} />
          </button>
        </div>

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.14)', margin: '20px 0 10px' }} />

        {/* Frameless Hairline-Separated Satellite List */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          {activeSats.length === 0 ? (
            <div style={{ fontSize: 13, color: '#798594', padding: '24px 0' }}>
              此行星轨道当前清朗，点击下方「新建卫星」凝聚待办。
            </div>
          ) : (
            activeSats.map((t, i) => {
              const isHov = hoveredId === t.id;
              const kindLabel =
                t.kind === 'normal'
                  ? '普通卫星'
                  : t.kind === 'periodic'
                    ? t.status === 'dormant'
                      ? '周期卫星 · 休眠中'
                      : '周期卫星 · 已到期'
                    : `复合星茧 · ${(t.steps ?? []).filter((s) => s.status === 'completed').length}/${(t.steps ?? []).length}`;
              return (
                <div
                  key={t.id}
                  onMouseEnter={() => setHoveredId(t.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => selectEntity({ type: 'satellite', id: t.id }, true)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 4px',
                    borderBottom: '0.5px solid rgba(255,255,255,0.08)',
                    cursor: 'pointer',
                    paddingLeft: isHov ? 10 : 4,
                    transition: 'padding-left 360ms var(--ease-liquid-spring)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span className="font-mono-tech" style={{ fontSize: 12, color: '#657282' }}>
                        0{i + 1}
                      </span>
                      <span style={{ fontSize: 15, color: isHov ? '#FFFFFF' : '#E8EEF5', letterSpacing: '0.02em' }}>
                        {t.title}
                      </span>
                    </div>
                    <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', marginTop: 3, paddingLeft: 22 }}>
                      {kindLabel}
                    </div>
                  </div>

                  {isHov && (
                    <button
                      type="button"
                      className="liquid-chip"
                      style={{ padding: '4px 10px', fontSize: 13 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openSurface('task_editor', { taskId: t.id });
                      }}
                    >
                      编辑
                    </button>
                  )}
                </div>
              );
            })
          )}

          {/* Subtle Archived Section (Reopenable, expandable) */}
          {archivedSats.length > 0 && (
            <div style={{ marginTop: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className="font-mono-tech" style={{ fontSize: 11.5, color: '#657282', letterSpacing: '0.16em' }}>
                  ARCHIVED · 已消散星尘 ({archivedSats.length})
                </span>
                {archivedSats.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllArchived((v) => !v)}
                    style={{ background: 'none', border: 'none', color: '#8A96A6', fontSize: 12, cursor: 'pointer' }}
                  >
                    {showAllArchived ? '收起' : '查看全部'}
                  </button>
                )}
              </div>
              {(showAllArchived ? archivedSats : archivedSats.slice(0, 5)).map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '7px 4px',
                    fontSize: 12.5,
                    color: 'rgba(225,232,239,0.38)',
                  }}
                >
                  <span style={{ textDecoration: 'line-through' }}>{t.title}</span>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ fontSize: 13, padding: '2px 7px' }}
                    onClick={() => toggleTaskComplete(t.id)}
                  >
                    <RotateCcw size={10} /> 重启
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Bare Spatial Trigger: Keep ONLY 天体工作室 */}
      <div style={{ paddingTop: 16, borderTop: '0.5px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={() => openSurface('atelier', { planetId: focusedPlanet.id })}
          style={{ background: 'none', border: 'none', color: '#E8EEF5', fontSize: 12.5, cursor: 'pointer', letterSpacing: '0.04em' }}
        >
          天体工作室 →
        </button>
      </div>
    </div>
  );
};
