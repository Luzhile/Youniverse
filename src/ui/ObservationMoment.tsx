import React, { useMemo } from 'react';
import { Sparkles, X } from 'lucide-react';
import { runStationRuleScan } from '../features/stationScan';
import { useUniverseStore } from '../store/useUniverseStore';

/**
 * Startup "Observation Moment" (首屏观测时刻)
 * Gently surfaces 1–3 due/forgotten signals at the bottom-left void when returning to the universe,
 * without popping any modal or blocking the 3D scene. Clicking any signal flies directly to it.
 */
export const ObservationMoment: React.FC = () => {
  const {
    hydrated,
    activeSurface,
    selection,
    planets,
    tasks,
    observationMomentDismissed,
    dismissObservationMoment,
    selectEntity,
  } = useUniverseStore();

  const signals = useMemo(() => {
    if (!hydrated) return [];
    return runStationRuleScan(planets, tasks, new Date()).slice(0, 3);
  }, [hydrated, planets, tasks]);

  if (
    !hydrated ||
    observationMomentDismissed ||
    activeSurface !== 'none' ||
    selection?.type === 'satellite' ||
    selection?.type === 'potential' ||
    signals.length === 0
  ) {
    return null;
  }

  return (
    <div
      className="liquid-enter"
      style={{
        position: 'fixed',
        left: 26,
        bottom: 80,
        zIndex: 18,
        maxWidth: 310,
        textShadow: '0 2px 14px rgba(3, 4, 5, 0.96)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span
          className="font-mono-tech"
          style={{
            fontSize: 11.5,
            color: '#9BB9EB',
            letterSpacing: '0.18em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <Sparkles size={10} /> OBSERVATION · 近期信号
        </span>
        <button
          type="button"
          onClick={dismissObservationMoment}
          style={{ background: 'none', border: 'none', color: '#657282', cursor: 'pointer', padding: 2 }}
          title="暂不提醒"
        >
          <X size={11} />
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {signals.map((sig) => (
          <button
            key={sig.id}
            type="button"
            onClick={() => {
              dismissObservationMoment();
              selectEntity({ type: 'satellite', id: sig.taskId }, true);
            }}
            style={{
              background: 'none',
              border: 'none',
              borderTop: '0.5px solid rgba(255,255,255,0.09)',
              padding: '7px 0',
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 12,
              color: '#E8EEF5',
              fontSize: 12.5,
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {sig.taskTitle}
            </span>
            <span className="font-mono-tech" style={{ fontSize: 11.5, color: '#8A96A6', flexShrink: 0 }}>
              {sig.planetName} · {sig.reason}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
