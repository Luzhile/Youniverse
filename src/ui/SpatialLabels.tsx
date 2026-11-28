import React, { useEffect, useRef, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { SpatialLabelData } from '../data/types';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

interface SpatialLabelsProps {
  labels: SpatialLabelData[];
  hideEmptySatellite?: boolean;
}

/**
 * Living Typography + Starlight Leader Lines + Empty Satellite (空白卫星)
 * - Distance/focus-tiered borderless spatial typography over the live 3D universe
 * - Astronomical hairline Starlight Leaders anchoring satellite labels
 * - Uncondensed dashed-orb "Empty Satellite" floating on the focused planet's outer orbit
 *   so creating a task becomes condensing a new celestial body in space
 */
export const SpatialLabels: React.FC<SpatialLabelsProps> = ({ labels, hideEmptySatellite = false }) => {
  const {
    selection,
    planets,
    selectEntity,
    addSatelliteTask,
    triggerAiAssociation,
    aiLoading,
    searchHighlightIds,
    scanEchoIds,
  } = useUniverseStore();

  const [emptySatOpen, setEmptySatOpen] = useState(false);
  const [satHelpOpen, setSatHelpOpen] = useState(false);
  const [lockedEmptySatPos, setLockedEmptySatPos] = useState<{ x: number; y: number } | null>(null);
  const [emptySatTitle, setEmptySatTitle] = useState('');
  const [emptySatKind, setEmptySatKind] = useState<'normal' | 'periodic' | 'composite'>('normal');
  const emptySatRef = useRef<HTMLDivElement | null>(null);
  const emptyFormPres = useAnimatedPresence(emptySatOpen, 260);

  // Close Empty Satellite input cleanly when clicking anywhere outside it
  useEffect(() => {
    if (!emptySatOpen) {
      setSatHelpOpen(false);
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (emptySatRef.current && !emptySatRef.current.contains(e.target as Node)) {
        setEmptySatOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [emptySatOpen]);

  const focusedPlanetId =
    selection?.type === 'planet' ? selection.id : null;
  const focusedPlanet = focusedPlanetId
    ? planets.find((p) => p.id === focusedPlanetId)
    : undefined;
  const focusedPlanetLabel = focusedPlanetId
    ? labels.find((l) => l.type === 'planet' && l.id === focusedPlanetId)
    : undefined;

  // Position the uncondensed Empty Satellite cleanly off the focused planet's outer orbit (flips left near right edge so it never overlaps planet title or 启动联想!)
  const emptySatPos = focusedPlanetLabel
    ? (() => {
        const canPlaceRight = focusedPlanetLabel.x + 220 < window.innerWidth - 110;
        const targetX = canPlaceRight ? focusedPlanetLabel.x + 195 : focusedPlanetLabel.x - 195;
        const baseSafeY = Math.max(
          focusedPlanetLabel.x < 340 || focusedPlanetLabel.x > window.innerWidth - 280 ? 142 : 104,
          focusedPlanetLabel.y
        );
        return {
          x: Math.min(window.innerWidth - 150, Math.max(150, targetX)),
          y: Math.min(window.innerHeight - 150, Math.max(130, baseSafeY + 56)),
        };
      })()
    : null;

  const openEmptySat = () => {
    if (emptySatPos) {
      setLockedEmptySatPos({
        x: Math.min(window.innerWidth - 220, Math.max(180, emptySatPos.x)),
        y: Math.min(window.innerHeight - 130, Math.max(110, emptySatPos.y)),
      });
    }
    setEmptySatOpen(true);
  };

  const activeEmptySatPos = emptyFormPres.mounted && lockedEmptySatPos ? lockedEmptySatPos : emptySatPos;

  const handleCondense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedPlanet || !emptySatTitle.trim()) return;
    addSatelliteTask(focusedPlanet.id, emptySatTitle.trim(), emptySatKind);
    setEmptySatTitle('');
    setEmptySatKind('normal');
    setEmptySatOpen(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 10,
      }}
    >
      {/* Astronomical Starlight Leader Lines for visible satellites & potentials */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      >
        {labels
          .filter((l) => (l.type === 'satellite' || l.type === 'potential') && l.opacity > 0.25)
          .map((l) => {
            const safeY = Math.max(76, l.y);
            const x0 = l.x;
            const y0 = safeY + 10;
            const elbowX = l.x + 10;
            const elbowY = safeY - 4;
            const endX = l.x + 22;
            return (
              <g key={`leader-${l.type}-${l.id}`} opacity={l.opacity * 0.65}>
                <circle cx={x0} cy={y0} r={l.isSelected ? 2.4 : 1.8} fill={l.color} />
                <polyline
                  points={`${x0},${y0} ${elbowX},${elbowY} ${endX},${elbowY}`}
                  fill="none"
                  stroke={l.color}
                  strokeWidth={l.isSelected ? '0.85' : '0.6'}
                  strokeDasharray={l.type === 'potential' ? '2 3' : undefined}
                />
              </g>
            );
          })}
      </svg>

      {/* Living Typography Labels */}
      {labels.map((label) => {
        const isFocusedPlanet = label.type === 'planet' && label.isSelected;
        const isSatOrPot = label.type === 'satellite' || label.type === 'potential';
        const isSearchMatch = searchHighlightIds.includes(label.id) || scanEchoIds.includes(label.id);
        // Smart safe-zone avoidance: never collide with top-left brand or top-right Compass/Search orbs
        const nearTopLeftBrand = label.x < 340 && label.y < 138;
        const nearTopRightToolbar = label.x > window.innerWidth - 280 && label.y < 138;
        const minTopY = nearTopLeftBrand || nearTopRightToolbar ? (isFocusedPlanet ? 142 : 114) : isFocusedPlanet ? 104 : 80;
        const safeY = Math.max(minTopY, label.y);

        return (
          <div
            key={`${label.type}-${label.id}`}
            style={{
              position: 'absolute',
              left: isSatOrPot ? label.x + 26 : label.x,
              top: isSatOrPot ? safeY - 4 : safeY,
              transform: isSatOrPot ? 'translate(0, -50%)' : 'translate(-50%, -100%)',
              opacity: isSearchMatch ? 1 : label.opacity,
              pointerEvents: label.opacity > 0.2 ? 'auto' : 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: isSatOrPot ? 'flex-start' : 'center',
              gap: 4,
              whiteSpace: 'nowrap',
              textShadow: isSearchMatch
                ? `0 0 18px ${label.color}, 0 0 32px ${label.color}`
                : '0 1px 4px rgba(5, 6, 9, 0.98), 0 0 14px rgba(5, 6, 9, 0.96), 0 0 26px rgba(5, 6, 9, 0.85)',
              transition: 'opacity 0.22s var(--ease-liquid), text-shadow 0.3s var(--ease-liquid)',
            }}
          >
            <div
              onClick={() => selectEntity({ type: label.type, id: label.id }, true)}
              style={{
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'baseline',
                gap: 7,
                padding: isSatOrPot ? '7px 12px' : '4px 6px',
                margin: isSatOrPot ? '-7px -12px' : '-4px -6px',
              }}
            >
              {!isSatOrPot && (
                <span
                  style={{
                    width: isFocusedPlanet ? 6 : label.type === 'planet' ? 4.5 : 3.5,
                    height: isFocusedPlanet ? 6 : label.type === 'planet' ? 4.5 : 3.5,
                    borderRadius: '50%',
                    backgroundColor: label.color,
                    opacity: label.isSelected || label.isCaptureCandidate ? 1 : 0.82,
                    alignSelf: 'center',
                    boxShadow:
                      isFocusedPlanet || label.isCaptureCandidate ? `0 0 10px ${label.color}` : 'none',
                  }}
                />
              )}
              <span
                className={isFocusedPlanet ? 'font-serif-title' : undefined}
                style={{
                  fontSize: isFocusedPlanet ? 24 : label.type === 'planet' ? 14 : 13,
                  fontWeight: label.isSelected ? 500 : 400,
                  color: label.isCaptureCandidate ? label.color : '#F0F4FA',
                  letterSpacing: isFocusedPlanet ? '0.08em' : label.type === 'planet' ? '0.11em' : '0.03em',
                  transition: 'font-size 360ms var(--ease-liquid-morph)',
                }}
              >
                {label.title}
              </span>
              {label.subtitle && (
                <span
                  className="font-mono-tech"
                  style={{
                    fontSize: 12,
                    color: label.isCaptureCandidate ? label.color : 'rgba(232, 238, 248, 0.54)',
                    letterSpacing: '0.03em',
                  }}
                >
                  {label.subtitle}
                </span>
              )}
            </div>

            {/* Context Orbit micro-action: keep ONLY 启动联想 beneath the focused planet */}
            {isFocusedPlanet && focusedPlanet && (
              <div
                className="liquid-enter"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  marginTop: 2,
                  fontSize: 13,
                  color: 'rgba(225, 232, 239, 0.62)',
                }}
              >
                <button
                  type="button"
                  data-tour="ai-associate-btn"
                  onClick={() => void triggerAiAssociation(focusedPlanet.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    borderBottom: '0.5px solid rgba(240, 244, 250, 0.35)',
                    color: aiLoading ? '#C8B0E5' : '#F0F4FA',
                    padding: '1px 0',
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sparkles size={10} />
                  {aiLoading ? '联想凝聚中…' : '启动联想'}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* 6. Empty Satellite (空白卫星 — hidden during tutorial Task 01/02 to prevent misclicks) */}
      {!hideEmptySatellite && focusedPlanet && activeEmptySatPos && (
        <div
          ref={emptySatRef}
          key={`empty-sat-${focusedPlanet.id}`}
          style={{
            position: 'absolute',
            left: activeEmptySatPos.x,
            top: activeEmptySatPos.y,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <button
            type="button"
            data-tour="empty-satellite"
            onClick={() => (emptySatOpen ? setEmptySatOpen(false) : openEmptySat())}
            title={`在「${focusedPlanet.name}」外围轨道凝聚一颗新卫星`}
            className="liquid-btn"
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: emptySatOpen ? 'rgba(155, 185, 235, 0.16)' : 'rgba(16, 21, 28, 0.34)',
              backdropFilter: 'blur(12px)',
              border: '0.8px dashed rgba(225, 232, 239, 0.42)',
              boxShadow: emptySatOpen ? '0 0 24px rgba(155, 185, 235, 0.3)' : 'none',
              color: '#E1E8EF',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Plus size={16} strokeWidth={1.5} />
          </button>

          {!emptyFormPres.mounted ? (
            <div
              onClick={openEmptySat}
              style={{
                cursor: 'pointer',
                textShadow: '0 2px 12px rgba(3,4,5,0.95)',
              }}
            >
              <div style={{ fontSize: 12.5, color: 'rgba(225, 232, 239, 0.78)', letterSpacing: '0.06em' }}>
                新建卫星
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleCondense}
              className={`liquid-glass liquid-glass-air ${emptyFormPres.exiting ? 'liquid-exit' : 'liquid-enter'}`}
              style={{
                borderRadius: 22,
                padding: '8px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  autoFocus
                  value={emptySatTitle}
                  onChange={(e) => setEmptySatTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEmptySatOpen(false);
                  }}
                  placeholder={`在「${focusedPlanet.name}」凝聚新卫星…`}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: '#F2F6FC',
                    fontSize: 12.5,
                    width: 196,
                  }}
                />
                <button
                  type="submit"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#9BB9EB',
                    fontSize: 13.5,
                    cursor: 'pointer',
                    fontWeight: 500,
                  }}
                >
                  凝聚
                </button>
              </div>
              <div
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderTop: '0.5px solid rgba(255,255,255,0.08)',
                  paddingTop: 6,
                }}
              >
                {(
                  [
                    ['normal', '普通'],
                    ['periodic', '周期'],
                    ['composite', '星茧'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEmptySatKind(k)}
                    style={{
                      background: emptySatKind === k ? 'rgba(155, 185, 235, 0.2)' : 'transparent',
                      border: '0.5px solid',
                      borderColor: emptySatKind === k ? 'rgba(155, 185, 235, 0.45)' : 'rgba(255,255,255,0.08)',
                      color: emptySatKind === k ? '#F4F8FC' : '#798594',
                      borderRadius: 999,
                      padding: '2px 9px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setSatHelpOpen((v) => !v)}
                  title="了解三种卫星的区别"
                  style={{
                    marginLeft: 'auto',
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: satHelpOpen ? 'rgba(155, 185, 235, 0.22)' : 'rgba(255, 255, 255, 0.06)',
                    border: '0.5px solid rgba(206, 228, 255, 0.28)',
                    color: satHelpOpen ? '#FFFFFF' : '#9BB9EB',
                    fontSize: 11.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  ?
                </button>

                {satHelpOpen && (
                  <div
                    className="liquid-glass liquid-glass-dense liquid-enter"
                    style={{
                      position: 'absolute',
                      right: 0,
                      bottom: 'calc(100% + 14px)',
                      width: 268,
                      borderRadius: 20,
                      padding: '14px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 9,
                      zIndex: 30,
                    }}
                  >
                    {[
                      { color: '#9BB9EB', name: '普通', desc: '单次待办，完成后消散归档' },
                      { color: '#7DD3A8', name: '周期', desc: '固定或完成后循环，到期自动亮起' },
                      { color: '#DEC49C', name: '星茧', desc: '分步复合任务，逐层剥离至核心' },
                    ].map((t) => (
                      <div key={t.name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#F2F6FC', fontWeight: 500 }}>
                          <span
                            style={{
                              width: 5.5,
                              height: 5.5,
                              borderRadius: '50%',
                              background: t.color,
                              boxShadow: `0 0 8px ${t.color}`,
                            }}
                          />
                          {t.name}
                        </div>
                        <div style={{ paddingLeft: 12, fontSize: 12, color: 'rgba(220, 232, 245, 0.72)', lineHeight: 1.45 }}>
                          {t.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
