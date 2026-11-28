import React, { useState } from 'react';
import { Compass, RotateCcw, Trash2, X } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

/**
 * Youniverse UI 2.0 — Black Hole Gravitational Well (Independent Surface, A12)
 * - Appears when navigating to the Black Hole or opening it directly
 * - Gentle, non-punitive resting well for deferred tasks
 * - Zero <select> dropdowns: one-click "回归原轨" + colored planet pills to re-orbit anywhere
 */
export const BlackHoleFragment: React.FC = () => {
  const {
    activeSurface,
    planets,
    tasks,
    closeSurface,
    selectEntity,
    restoreTaskFromBlackHole,
    deleteTask,
  } = useUniverseStore();

  const [reorbitId, setReorbitId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { mounted, exiting } = useAnimatedPresence(activeSurface === 'blackhole', 340);

  if (!mounted) return null;

  const deferredTasks = tasks.filter((t) => t.placement === 'blackhole' || t.status === 'deferred');

  const daysResting = (iso: string) => {
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000)));
    return diff === 0 ? '今日安放' : `已休眠 ${diff} 天`;
  };

  return (
    <div
      className={exiting ? 'liquid-exit-right' : 'liquid-slide-from-right'}
      style={{
        position: 'fixed',
        top: 64,
        right: 0,
        bottom: 0,
        width: 'min(440px, 90vw)',
        zIndex: 28,
        background:
          'linear-gradient(90deg, transparent 0%, rgba(5, 6, 10, 0.78) 20%, rgba(5, 6, 10, 0.92) 100%)',
        padding: '28px 38px 60px 54px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        textShadow: '0 2px 14px rgba(3, 4, 5, 0.94)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="font-mono-tech" style={{ fontSize: 12, color: '#E8C9A0', letterSpacing: '0.2em' }}>
              EVENT HORIZON · 引力搁置深井
            </div>
            <div className="font-serif-title" style={{ fontSize: 40, color: '#F5F8FD', lineHeight: 1.08, marginTop: 6 }}>
              黑洞深井
            </div>
            <div style={{ fontSize: 13.5, color: '#798594', marginTop: 6 }}>
              暂时无力处理的念头安静休眠于此，随时可完好拉回任意行星轨道。
            </div>
          </div>
          <button type="button" className="ghost-btn" style={{ padding: 6 }} onClick={closeSurface}>
            <X size={15} />
          </button>
        </div>

        <div style={{ height: 0.5, background: 'rgba(232, 201, 160, 0.22)', margin: '20px 0 8px' }} />

        {/* Deferred List — Hairline Separated, Zero Nested Cards */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          {deferredTasks.length === 0 ? (
            <div style={{ fontSize: 13, color: '#798594', padding: '34px 4px', lineHeight: 1.7 }}>
              视界之内一片宁静，当前没有搁置中的任务。
              <br />
              在任意卫星编辑器的「更多」或观测馆「长期未访」中，都可以把暂不着急的事轻放进这里。
            </div>
          ) : (
            deferredTasks.map((t, idx) => {
              const origPlanet = planets.find((p) => p.id === t.planetId);
              const isPicking = reorbitId === t.id;
              return (
                <div
                  key={t.id}
                  style={{
                    padding: '16px 2px',
                    borderBottom: '0.5px solid rgba(255,255,255,0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>
                        0{idx + 1}
                      </span>
                      <span style={{ fontSize: 15.5, color: '#F4F8FC' }}>{t.title}</span>
                    </div>
                    <span className="font-mono-tech" style={{ fontSize: 12, color: '#E8C9A0', flexShrink: 0 }}>
                      {daysResting(t.updatedAt)}
                    </span>
                  </div>

                  <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', paddingLeft: 22 }}>
                    原归属：{origPlanet?.name ?? '游离彗星'}
                    {t.note ? ` · ${t.note.slice(0, 28)}` : ''}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingLeft: 22, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="liquid-chip is-active"
                      style={{ padding: '4px 12px', fontSize: 13 }}
                      onClick={() => restoreTaskFromBlackHole(t.id)}
                    >
                      <RotateCcw size={11} />
                      回归{origPlanet ? `「${origPlanet.name}」` : '深空'}
                    </button>

                    <button
                      type="button"
                      className="ghost-btn"
                      style={{ fontSize: 13, padding: '4px 8px' }}
                      onClick={() => setReorbitId(isPicking ? null : t.id)}
                    >
                      入轨至其他行星
                    </button>

                    <button
                      type="button"
                      className="ghost-btn"
                      style={{
                        fontSize: 13,
                        padding: '4px 8px',
                        color: confirmDeleteId === t.id ? '#E09B9B' : '#798594',
                      }}
                      onClick={() => {
                        if (confirmDeleteId !== t.id) {
                          setConfirmDeleteId(t.id);
                          return;
                        }
                        deleteTask(t.id);
                        setConfirmDeleteId(null);
                      }}
                    >
                      <Trash2 size={11} />
                      {confirmDeleteId === t.id ? '确认彻底消散' : '消散'}
                    </button>
                  </div>

                  {isPicking && (
                    <div
                      className="liquid-enter"
                      style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 22, paddingTop: 4 }}
                    >
                      {planets.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="liquid-chip"
                          style={{ padding: '3px 10px', fontSize: 13 }}
                          onClick={() => {
                            restoreTaskFromBlackHole(t.id, p.id);
                            setReorbitId(null);
                          }}
                        >
                          <span
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: '50%',
                              background: p.appearance.color,
                            }}
                          />
                          {p.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          paddingTop: 14,
          borderTop: '0.5px solid rgba(255,255,255,0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span className="font-mono-tech" style={{ fontSize: 12, color: '#657282' }}>
          共 {deferredTasks.length} 项休眠中
        </span>
        <button
          type="button"
          className="ghost-btn"
          style={{ fontSize: 13 }}
          onClick={() => selectEntity({ type: 'blackhole', id: 'black-hole' }, true)}
        >
          <Compass size={12} /> 抵近黑洞视界
        </button>
      </div>
    </div>
  );
};
