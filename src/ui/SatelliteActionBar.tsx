import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, RotateCcw, SkipForward, Sparkles } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';

interface SatelliteActionBarProps {
  onCompleteSatellite: (taskId: string) => void;
  onPulseSatellite: (taskId: string) => void;
}

/**
 * Youniverse UI 2.0 — Floating Satellite Experiences & AI Whispering Dust
 * Strictly mutually exclusive: only renders when activeSurface === 'none'.
 * - Normal Satellite: Frameless exhibition placard + circular Liquid Glass confirm orb
 * - Periodic Satellite: Open astronomical orbital dial (zero enclosing capsule card)
 * - Composite Satellite: Asymmetric right-side vertical depth spine (keeps 3D cocoon unobstructed)
 * - Potential Satellite: Frameless AI Whispering Dust with 3-action loop (凝聚 / 继续联想 / 消散)
 */
export const SatelliteActionBar: React.FC<SatelliteActionBarProps> = ({
  onCompleteSatellite,
  onPulseSatellite,
}) => {
  const {
    activeSurface,
    selection,
    tasks,
    planets,
    suggestions,
    aiLoading,
    telemetry,
    skipPeriodicOnce,
    cycleCompositeStep,
    selectEntity,
    openSurface,
    acceptSuggestion,
    rejectSuggestion,
    triggerAiAssociation,
  } = useUniverseStore();

  const activeTargetKey =
    activeSurface === 'none' &&
    (selection?.type === 'satellite' || selection?.type === 'potential')
      ? `${selection.type}:${selection.id}`
      : null;

  const reducedMotion = useUniverseStore((s) => s.reducedMotion);
  const [settledTargetKey, setSettledTargetKey] = useState<string | null>(null);
  const selectedAtRef = React.useRef<number>(0);

  // Wait until the ship has finished flying AND settled beside ANY satellite (normal / periodic / composite / potential)
  useEffect(() => {
    if (!activeTargetKey) {
      setSettledTargetKey(null);
      return;
    }
    setSettledTargetKey(null);
    selectedAtRef.current = performance.now();
  }, [activeTargetKey]);

  useEffect(() => {
    if (!activeTargetKey || settledTargetKey === activeTargetKey) return;
    if (reducedMotion) {
      setSettledTargetKey(activeTargetKey);
      return;
    }

    const isArrivedPhase =
      telemetry.navPhase === 'landing' ||
      telemetry.navPhase === 'orbiting' ||
      telemetry.navPhase === 'traversing' ||
      telemetry.navPhase === 'arrived';

    if (!isArrivedPhase) return;

    // Ensure at least 320ms has elapsed since selection so we don't match the previous target's phase before telemetry ticks
    const elapsed = performance.now() - selectedAtRef.current;
    const waitMs = elapsed < 320 ? 320 - elapsed + 220 : 220;

    const timer = window.setTimeout(() => {
      setSettledTargetKey(activeTargetKey);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [activeTargetKey, settledTargetKey, telemetry.navPhase, reducedMotion]);

  // Mutual exclusion: never compete with Editor, Atelier, Routes, Observatory, or Compass
  if (activeSurface !== 'none' || !selection || !activeTargetKey || settledTargetKey !== activeTargetKey) {
    return null;
  }

  // =========================================================================
  // AI WHISPERING DUST (Frameless Floating Fragment attached to Potential Satellite)
  // =========================================================================
  if (selection.type === 'potential') {
    const sug = suggestions.find((s) => s.id === selection.id);
    if (!sug) return null;
    const planet = planets.find((p) => p.id === sug.targetPlanetId);

    return (
      <div
        key={`whisper-${sug.id}`}
        className="liquid-enter"
        style={{
          position: 'fixed',
          right: '8vw',
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 24,
          width: 'min(380px, 84vw)',
          textShadow: '0 4px 24px rgba(3, 4, 5, 0.96)',
        }}
      >
        <div
          className="font-mono-tech"
          style={{
            fontSize: 12,
            color: '#C8B0E5',
            letterSpacing: '0.18em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Sparkles size={11} />
          WHISPERING DUST · 潜在联想 · {planet?.name ?? '深空'}
        </div>

        <div className="font-serif-title" style={{ fontSize: 32, lineHeight: 1.32, color: '#F5F8FD', marginTop: 10 }}>
          {sug.cue || sug.title}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 22, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-tour="condense-potential-btn"
            className="liquid-chip is-active"
            onClick={() => acceptSuggestion(sug.id)}
          >
            <Check size={11} />
            凝聚为卫星
          </button>
          {planet && (
            <button
              type="button"
              className="liquid-chip"
              disabled={aiLoading}
              onClick={() => void triggerAiAssociation(planet.id)}
            >
              <Sparkles size={11} />
              {aiLoading ? '凝聚中…' : '继续联想'}
            </button>
          )}
          <button
            type="button"
            onClick={() => rejectSuggestion(sug.id)}
            style={{ background: 'none', border: 'none', color: '#798594', fontSize: 13.5, cursor: 'pointer' }}
          >
            让它消散
          </button>
        </div>
      </div>
    );
  }

  if (selection.type !== 'satellite') return null;
  const task = tasks.find((t) => t.id === selection.id && t.placement === 'satellite');
  if (!task) return null;

  const planet = planets.find((p) => p.id === task.planetId);
  const isDormant = task.status === 'dormant';
  const steps = task.steps ?? [];
  const activeStep = task.kind === 'composite' ? steps.find((s) => s.status === 'pending') : undefined;
  const activeStepIdx = activeStep ? steps.findIndex((s) => s.id === activeStep.id) : -1;
  const isCompositeCoreLit = task.kind === 'composite' && !activeStep;

  // =========================================================================
  // 1. NORMAL SATELLITE · FRAMELESS EXHIBITION LANDING MOMENT
  // =========================================================================
  if (task.kind === 'normal') {
    return (
      <div
        key={`normal-${task.id}`}
        className="liquid-enter-centered"
        style={{
          position: 'fixed',
          bottom: 84,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 24,
          textAlign: 'center',
          textShadow: '0 4px 24px rgba(3, 4, 5, 0.96)',
        }}
      >
        <div className="font-serif-title" style={{ fontSize: 42, color: '#F5F8FD', letterSpacing: '0.06em' }}>
          {task.title}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, marginTop: 18 }}>
          <button
            type="button"
            onClick={() => planet && selectEntity({ type: 'planet', id: planet.id }, false)}
            style={{ background: 'none', border: 'none', color: '#8A96A6', fontSize: 12.5, cursor: 'pointer' }}
          >
            稍后处理
          </button>
          <div style={{ width: 24, height: 0.5, background: 'rgba(255,255,255,0.18)' }} />
          <button
            type="button"
            onClick={() => onCompleteSatellite(task.id)}
            className="liquid-glass liquid-btn"
            style={{
              width: 78,
              height: 78,
              borderRadius: '50%',
              color: '#F4F8FC',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
            }}
          >
            <Check size={17} strokeWidth={1.6} />
            <span style={{ fontSize: 12, letterSpacing: '0.08em' }}>确认完成</span>
          </button>
          <div style={{ width: 24, height: 0.5, background: 'rgba(255,255,255,0.18)' }} />
          <button
            type="button"
            onClick={() => openSurface('task_editor', { taskId: task.id })}
            style={{ background: 'none', border: 'none', color: '#8A96A6', fontSize: 12.5, cursor: 'pointer' }}
          >
            编辑
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. PERIODIC SATELLITE · OPEN ASTRONOMICAL DIAL (Zero Enclosing Capsule)
  // =========================================================================
  if (task.kind === 'periodic') {
    const unitDays = task.repeat?.unit === 'month' ? 30 : task.repeat?.unit === 'week' ? 7 : 1;
    const intervalDays = Math.max(1, (task.repeat?.interval ?? 3) * unitDays);
    const nextAt = task.repeat?.nextDueAt ? new Date(task.repeat.nextDueAt).getTime() : Date.now();
    const msLeft = nextAt - Date.now();
    const daysLeft = msLeft / (1000 * 60 * 60 * 24);
    const progress = isDormant ? Math.max(0.08, Math.min(0.96, 1 - Math.max(0, daysLeft) / intervalDays)) : 1;
    const naturalDueLabel = isDormant
      ? daysLeft <= 1
        ? '明天到期'
        : `还有 ${Math.ceil(daysLeft)} 天`
      : daysLeft < -1
        ? `已过 ${Math.floor(-daysLeft)} 天`
        : '今天到期';
    const radius = 104;
    const circ = 2 * Math.PI * radius;

    return (
      <div
        key={`periodic-${task.id}`}
        className="liquid-enter-centered"
        style={{
          position: 'fixed',
          bottom: 76,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 24,
          width: 240,
          height: 240,
          textShadow: '0 4px 20px rgba(3, 4, 5, 0.96)',
        }}
      >
        <svg width="240" height="240" viewBox="0 0 240 240" style={{ position: 'absolute', inset: 0 }}>
          <circle
            cx="120"
            cy="120"
            r={radius}
            fill="rgba(5, 7, 11, 0.28)"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="0.7"
            strokeDasharray="2 6"
          />
          <circle
            cx="120"
            cy="120"
            r={radius}
            fill="none"
            stroke={isDormant ? 'rgba(184, 216, 195, 0.65)' : '#B8D8C3'}
            strokeWidth="1.6"
            strokeDasharray={`${circ * progress} ${circ}`}
            strokeLinecap="round"
            transform="rotate(-90 120 120)"
            style={{ transition: 'stroke-dasharray 700ms var(--ease-liquid-morph)' }}
          />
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
            padding: '0 22px',
          }}
        >
          <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#B8D8C3', letterSpacing: '0.14em' }}>
            {planet?.name ?? '深空'} · {naturalDueLabel}
          </div>
          <div className="font-serif-title" style={{ fontSize: 24, color: '#F5F8FD', marginTop: 4, lineHeight: 1.2 }}>
            {task.title}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
            {!isDormant ? (
              <button
                type="button"
                className="liquid-chip is-active"
                style={{ padding: '6px 14px', fontSize: 13 }}
                onClick={() => onCompleteSatellite(task.id)}
              >
                <Check size={11} />
                完成本次
              </button>
            ) : (
              <button
                type="button"
                className="liquid-chip"
                style={{ padding: '6px 14px', fontSize: 13 }}
                onClick={() => onCompleteSatellite(task.id)}
              >
                <RotateCcw size={11} />
                唤醒周期
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10, fontSize: 13 }}>
            {!isDormant && (
              <button
                type="button"
                onClick={() => {
                  onPulseSatellite(task.id);
                  skipPeriodicOnce(task.id);
                }}
                style={{ background: 'none', border: 'none', color: '#8A96A6', cursor: 'pointer' }}
              >
                跳过本次
              </button>
            )}
            <button
              type="button"
              onClick={() => openSurface('task_editor', { taskId: task.id })}
              style={{ background: 'none', border: 'none', color: '#8A96A6', cursor: 'pointer' }}
            >
              编辑
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. COMPOSITE SATELLITE · RIGHT-SIDE ASYMMETRIC VERTICAL DEPTH SPINE
  // =========================================================================
  return (
    <div
      key={`composite-${task.id}`}
      className="liquid-slide-from-right"
      style={{
        position: 'fixed',
        right: '7vw',
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 24,
        width: 'min(320px, 82vw)',
        textShadow: '0 4px 20px rgba(3, 4, 5, 0.96)',
      }}
    >
      <div className="font-mono-tech" style={{ fontSize: 12, color: '#9BB9EB', letterSpacing: '0.18em' }}>
        {planet?.name ?? '深空'} · 潮汐星茧
      </div>
      <div className="font-serif-title" style={{ fontSize: 30, color: '#F5F8FD', marginTop: 4 }}>
        {task.title}
      </div>

      {/* Vertical Depth Spine */}
      {steps.length > 0 && (
        <div
          style={{
            position: 'relative',
            marginTop: 22,
            paddingLeft: 20,
            borderLeft: '0.5px solid rgba(255, 255, 255, 0.16)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            maxHeight: '42vh',
            overflowY: 'auto',
          }}
        >
          {steps.map((s, i) => {
            const done = s.status === 'completed';
            const skipped = s.status === 'skipped';
            const isActive = i === activeStepIdx;
            return (
              <div key={s.id} style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: -24,
                    top: 6,
                    width: isActive ? 7.5 : 4.5,
                    height: isActive ? 7.5 : 4.5,
                    borderRadius: '50%',
                    background: done ? '#B8D8C3' : isActive ? '#9BB9EB' : '#586474',
                    boxShadow: isActive ? '0 0 12px #9BB9EB' : 'none',
                  }}
                />
                <div
                  className="font-mono-tech"
                  style={{ fontSize: 11.5, color: done ? '#B8D8C3' : isActive ? '#9BB9EB' : '#6E7A8A' }}
                >
                  SHELL 0{i + 1} {done ? '· 已剥离' : skipped ? '· 已跳过' : isActive ? '· 当前星壳' : ''}
                </div>
                <div
                  style={{
                    fontSize: isActive ? 17.5 : 13.5,
                    color: done || skipped ? 'rgba(225, 232, 239, 0.36)' : isActive ? '#F6F9FF' : 'rgba(225, 232, 239, 0.56)',
                    textDecoration: done || skipped ? 'line-through' : 'none',
                    marginTop: 2,
                  }}
                >
                  {s.title}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 24, flexWrap: 'wrap' }}>
        {activeStep ? (
          <>
            <button
              type="button"
              className="liquid-glass liquid-glass-air liquid-btn"
              style={{
                borderRadius: 999,
                padding: '8px 18px',
                color: '#F4F8FC',
                fontSize: 13.5,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
              onClick={() => {
                onPulseSatellite(task.id);
                cycleCompositeStep(task.id, activeStep.id, 'complete');
              }}
            >
              剥离当前星壳 <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => {
                onPulseSatellite(task.id);
                cycleCompositeStep(task.id, activeStep.id, 'skip');
              }}
              style={{ background: 'none', border: 'none', color: '#8A96A6', fontSize: 13.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <SkipForward size={11} /> 跳过
            </button>
          </>
        ) : isCompositeCoreLit ? (
          <button
            type="button"
            className="liquid-chip is-active"
            style={{ padding: '8px 18px', fontSize: 13.5 }}
            onClick={() => onCompleteSatellite(task.id)}
          >
            <Check size={12} /> 星核已显现 · 消散归档
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => openSurface('task_editor', { taskId: task.id })}
          style={{ background: 'none', border: 'none', color: '#798594', fontSize: 13.5, cursor: 'pointer' }}
        >
          编辑
        </button>
      </div>
    </div>
  );
};
