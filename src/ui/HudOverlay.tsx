import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  FastForward,
  Move,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

interface HudOverlayProps {
  onSkipNav: () => void;
  onResetOverview: () => void;
  onReplayTutorial?: () => void;
}

const NAV_PHASE_LABEL: Record<string, string> = {
  idle: '自由观测',
  aligning: '姿态对准',
  accelerating: '推进加速',
  cruising: '深空巡航',
  braking: '受控制动',
  orbiting: '伴飞环绕',
  landing: '接近着陆',
  traversing: '逐环穿越',
  arrived: '已抵达',
};

const CELESTIAL_METAPHORS = [
  { color: '#7DD3A8', name: '行星', desc: '生活场景（如宿舍、学习）' },
  { color: '#9BB9EB', name: '卫星', desc: '场景里的单次 / 周期 / 分步待办' },
  { color: '#C8B0E5', name: '星尘联想', desc: 'AI 唤醒场景中易忘的小事' },
  { color: '#DEC49C', name: '彗星', desc: '随手发射、稍后归类的闪念' },
  { color: '#DCE4F2', name: '空间站', desc: '全局扫描与串连「今日航线」' },
  { color: '#E8C9A0', name: '黑洞', desc: '暂时搁置、随时恢复的事项' },
] as const;

/**
 * V1.1 Void-First Minimal HUD:
 * - Zero permanent side panels, zero bordered pill rows, zero default debug telemetry
 * - >88% of viewport belongs to deep space
 * - Minimal Liquid Glass Universe Guide capsule tucked quietly at bottom-right
 */
export const HudOverlay: React.FC<HudOverlayProps> = ({ onSkipNav, onReplayTutorial }) => {
  const {
    activeSurface,
    openSurface,
    closeSurface,
    editLayoutMode,
    setEditLayoutMode,
    showDevTelemetry,
    setSearchOpen,
    telemetry,
    lastUndo,
    undoLast,
    toastMessage,
  } = useUniverseStore();

  const [guideOpen, setGuideOpen] = useState(false);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const guidePres = useAnimatedPresence(guideOpen, 280);

  // Close Universe Guide cleanly on outside click or Escape
  useEffect(() => {
    if (!guideOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (guideRef.current && !guideRef.current.contains(e.target as Node)) {
        setGuideOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGuideOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [guideOpen]);

  const isInTransit =
    telemetry.navPhase === 'aligning' ||
    telemetry.navPhase === 'accelerating' ||
    telemetry.navPhase === 'cruising' ||
    telemetry.navPhase === 'braking';

  return (
    <>
      {/* Top Left: Quiet Brand + Context Switcher Popover */}
      <div
        style={{
          position: 'fixed',
          top: 20,
          left: 24,
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <img
            src={`${import.meta.env.BASE_URL}youniverse-c2b.svg`}
            alt="Youniverse"
            style={{
              width: 34,
              height: 34,
              display: 'block',
              transform: 'translateY(-1px)',
              opacity: 0.92,
              filter: 'drop-shadow(0 2px 12px rgba(0,0,0,0.85))',
            }}
          />
          <span
            className="font-serif-title"
            style={{
              fontSize: 28,
              color: 'rgba(225, 230, 239, 0.92)',
              lineHeight: 1,
              letterSpacing: '0.05em',
              textShadow: '0 2px 16px rgba(0,0,0,0.9)',
            }}
          >
            Youniverse
          </span>
        </div>

        {/* Transient contextual controls only when active */}
        {isInTransit && (
          <button className="ghost-btn active" onClick={onSkipNav} title="跳过航行 (Esc)">
            <FastForward size={12} />
            跳过航行
          </button>
        )}

        {editLayoutMode && (
          <button className="ghost-btn active" onClick={() => setEditLayoutMode(false)}>
            <Move size={12} />
            退出布局编辑
          </button>
        )}

        {lastUndo && (
          <button className="ghost-btn" onClick={undoLast}>
            <RotateCcw size={12} />
            {lastUndo.label}
          </button>
        )}
      </div>

      {/* Top Right: Sculpted Liquid Glass Compass & Search Orbs ONLY */}
      <div
        style={{
          position: 'fixed',
          top: 18,
          right: 24,
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <button
          type="button"
          data-tour="compass-btn"
          className="liquid-glass liquid-glass-air liquid-btn"
          onClick={() => (activeSurface === 'compass' ? closeSurface() : openSurface('compass'))}
          title="引力罗盘 (Space / G)"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            padding: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: activeSurface === 'compass' ? '#FFFFFF' : '#DDE7F7',
            borderColor: activeSurface === 'compass' ? 'rgba(155, 185, 235, 0.55)' : 'rgba(255, 255, 255, 0.14)',
            boxShadow:
              activeSurface === 'compass'
                ? '0 0 24px rgba(155, 185, 235, 0.34), inset 0 1px 0 rgba(255,255,255,0.34)'
                : '0 8px 24px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255,255,255,0.22)',
          }}
        >
          <Compass size={19} strokeWidth={1.65} />
        </button>

        <button
          type="button"
          data-tour="search-btn"
          className="liquid-glass liquid-glass-air liquid-btn"
          onClick={() => (activeSurface === 'search' ? closeSurface() : setSearchOpen(true))}
          title="星光搜索 (Ctrl+K)"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            padding: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: activeSurface === 'search' ? '#FFFFFF' : '#DDE7F7',
            borderColor: activeSurface === 'search' ? 'rgba(155, 185, 235, 0.55)' : 'rgba(255, 255, 255, 0.14)',
            boxShadow:
              activeSurface === 'search'
                ? '0 0 24px rgba(155, 185, 235, 0.34), inset 0 1px 0 rgba(255,255,255,0.34)'
                : '0 8px 24px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255,255,255,0.22)',
          }}
        >
          <Search size={18} strokeWidth={1.65} />
        </button>
      </div>

      {/* Dev-only Telemetry (hidden by default per V1.1 §6) */}
      {showDevTelemetry && (
        <div
          className="font-mono-tech"
          style={{
            position: 'fixed',
            bottom: 18,
            left: 22,
            zIndex: 20,
            fontSize: 12,
            color: 'var(--text-muted)',
            display: 'flex',
            gap: 12,
            pointerEvents: 'none',
          }}
        >
          <span>{telemetry.fps} FPS</span>
          <span>{telemetry.particleCount.toLocaleString()} PTS</span>
          <span>{NAV_PHASE_LABEL[telemetry.navPhase] ?? telemetry.navPhase}</span>
          <span>v={telemetry.shipSpeed}</span>
          <span>cam={telemetry.cameraDistance}</span>
        </div>
      )}

      {/* Subtle Toast Notification (Positioned cleanly above Comet Dock, with inline Undo) */}
      {toastMessage && (
        <div
          key={toastMessage}
          className="glass-panel liquid-enter-centered"
          style={{
            position: 'fixed',
            bottom: 72,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 38,
            borderRadius: 999,
            padding: '7px 16px',
            fontSize: 13.5,
            color: 'var(--text-primary)',
            letterSpacing: '0.02em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            maxWidth: '88vw',
          }}
        >
          <span>{toastMessage}</span>
          {lastUndo && (
            <button
              type="button"
              onClick={undoLast}
              style={{
                background: 'none',
                border: 'none',
                color: '#9BB9EB',
                fontSize: 13,
                cursor: 'pointer',
                fontWeight: 500,
                padding: '0 2px',
              }}
            >
              撤销
            </button>
          )}
        </div>
      )}

      {/* Minimal Liquid-Glass Bottom-Right Universe Guide (Celestial Metaphors + Replay Tutorial ONLY) */}
      <div ref={guideRef} style={{ position: 'fixed', bottom: 22, right: 24, zIndex: 22 }}>
        {guidePres.mounted && (
          <div
            role="dialog"
            aria-label="宇宙指南"
            className={`liquid-glass liquid-glass-dense ${guidePres.exiting ? 'liquid-exit' : 'liquid-enter'}`}
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 12px)',
              right: 0,
              width: 288,
              borderRadius: 24,
              padding: '16px 18px 15px',
              display: 'flex',
              flexDirection: 'column',
              gap: 11,
            }}
          >
            <div
              className="font-mono-tech"
              style={{
                fontSize: 11,
                color: '#8C9BA9',
                letterSpacing: '0.16em',
              }}
            >
              UNIVERSE GUIDE · 天体隐喻
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
              {CELESTIAL_METAPHORS.map((item) => (
                <div
                  key={item.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    fontSize: 12.8,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      color: '#EFF5FC',
                      fontWeight: 500,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: item.color,
                        boxShadow: `0 0 8px ${item.color}`,
                      }}
                    />
                    {item.name}
                  </span>
                  <span
                    style={{
                      color: 'rgba(220, 232, 245, 0.68)',
                      fontSize: 12.2,
                      textAlign: 'right',
                    }}
                  >
                    {item.desc}
                  </span>
                </div>
              ))}
            </div>

            {onReplayTutorial && (
              <div
                style={{
                  marginTop: 2,
                  paddingTop: 11,
                  borderTop: '0.5px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <button
                  type="button"
                  className="liquid-row"
                  onClick={() => {
                    setGuideOpen(false);
                    onReplayTutorial();
                  }}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: '#DCEAFF',
                    fontSize: 12.8,
                    letterSpacing: '0.04em',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Sparkles size={13} color="#9BB9EB" />
                    重播新手引导
                  </span>
                  <span className="font-mono-tech" style={{ fontSize: 12, color: '#9BB9EB' }}>
                    →
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          aria-expanded={guideOpen}
          className="liquid-glass liquid-glass-air liquid-btn"
          onClick={() => setGuideOpen((v) => !v)}
          title="宇宙指南"
          style={{
            height: 36,
            borderRadius: 999,
            padding: '0 14px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            cursor: 'pointer',
            fontSize: 12.5,
            letterSpacing: '0.06em',
            color: guideOpen ? '#FFFFFF' : 'rgba(225, 235, 248, 0.86)',
            borderColor: guideOpen ? 'rgba(155, 185, 235, 0.48)' : 'rgba(255, 255, 255, 0.14)',
            boxShadow: guideOpen
              ? '0 0 22px rgba(155, 185, 235, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.34)'
              : '0 8px 22px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
          }}
        >
          <span
            className="font-mono-tech"
            style={{
              fontSize: 12,
              color: '#9BB9EB',
              fontWeight: 500,
            }}
          >
            ?
          </span>
          <span>宇宙指南</span>
        </button>
      </div>
    </>
  );
};
