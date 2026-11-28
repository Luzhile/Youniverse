import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { fuiAudio } from '../core/audio/fuiAudio';

export const STATION_ONBOARDING_KEY = 'youniverse_station_onboarding_v1_done';

interface StationOnboardingCalloutProps {
  mode: 'observatory' | 'route';
}

type StepId = 'observatory' | 'route';

const STEPS: Record<
  StepId,
  { code: string; tag: string; title: string; line: string; accent: string; selector: string }
> = {
  observatory: {
    code: 'STATION // 01',
    tag: 'OBSERVATORY',
    title: '观测',
    line: '遍览你的宇宙',
    accent: '#9BB9EB',
    selector: '[data-station-tour="observatory-btn"]',
  },
  route: {
    code: 'STATION // 02',
    tag: 'ROUTE',
    title: '航线',
    line: '于行星之间规划一条航线',
    accent: '#B8D8C3',
    selector: '[data-station-tour="route-btn"]',
  },
};

export const StationOnboardingCallout: React.FC<StationOnboardingCalloutProps> = ({ mode }) => {
  const [open, setOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STATION_ONBOARDING_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [stepId, setStepId] = useState<StepId>('observatory');
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [rect, setRect] = useState<{ x: number; y: number; hw: number; hh: number } | null>(null);

  const dismiss = useCallback(() => {
    if (closing) return;
    setClosing(true);
    fuiAudio.playWhoosh();
    try {
      localStorage.setItem(STATION_ONBOARDING_KEY, '1');
    } catch {
      // ignore storage errors
    }
    window.setTimeout(() => {
      setOpen(false);
    }, 220);
  }, [closing]);

  // Step 2 completes automatically as soon as user clicks "航线" (mode switches to 'route')
  useEffect(() => {
    if (!open || stepId !== 'route') return;
    if (mode === 'route') {
      fuiAudio.playLock();
      const t = window.setTimeout(() => dismiss(), 240);
      return () => window.clearTimeout(t);
    }
  }, [open, stepId, mode, dismiss]);

  // Measure target button rect & reveal smoothly
  useEffect(() => {
    if (!open) return;
    setVisible(false);

    const measure = () => {
      const el = document.querySelector<HTMLElement>(STEPS[stepId].selector);
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setRect({
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          hw: r.width / 2 + 6,
          hh: r.height / 2 + 5,
        });
      }
    };

    const delayMs = stepId === 'observatory' ? 920 : 220;
    const t0 = window.setTimeout(() => {
      measure();
      fuiAudio.playPing();
      setVisible(true);
    }, delayMs);

    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t0);
      window.removeEventListener('resize', measure);
    };
  }, [open, stepId]);

  const layout = useMemo(() => {
    if (!rect) return null;
    const panelW = 264;
    const panelX = Math.max(24, rect.x - rect.hw - 56 - panelW);
    const panelY = rect.y + rect.hh + 34;

    const startX = rect.x - rect.hw * 0.45;
    const startY = rect.y + rect.hh + 4;
    const endX = panelX + panelW;
    const endY = panelY + 28;
    const diag = Math.min(Math.abs(endY - startY), 28);
    const elbowX = startX - diag;
    const elbowY = endY;
    const points = `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`;
    const totalLen = Math.hypot(elbowX - startX, elbowY - startY) + Math.hypot(endX - elbowX, endY - elbowY);

    return { panelW, panelX, panelY, startX, startY, endX, endY, points, totalLen };
  }, [rect]);

  if (!open || !rect || !layout) return null;

  const step = STEPS[stepId];
  const cornerLen = 8;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflow: 'visible',
          pointerEvents: 'none',
        }}
      >
        <g style={{ opacity: visible && !closing ? 1 : 0, transition: 'opacity 260ms ease' }}>
          <g stroke="rgba(214, 232, 255, 0.88)" strokeWidth="1" fill="none">
            <path
              d={`M ${rect.x - rect.hw} ${rect.y - rect.hh + cornerLen} L ${rect.x - rect.hw} ${rect.y - rect.hh} L ${rect.x - rect.hw + cornerLen} ${rect.y - rect.hh}`}
            />
            <path
              d={`M ${rect.x + rect.hw - cornerLen} ${rect.y - rect.hh} L ${rect.x + rect.hw} ${rect.y - rect.hh} L ${rect.x + rect.hw} ${rect.y - rect.hh + cornerLen}`}
            />
            <path
              d={`M ${rect.x + rect.hw} ${rect.y + rect.hh - cornerLen} L ${rect.x + rect.hw} ${rect.y + rect.hh} L ${rect.x + rect.hw - cornerLen} ${rect.y + rect.hh}`}
            />
            <path
              d={`M ${rect.x - rect.hw + cornerLen} ${rect.y + rect.hh} L ${rect.x - rect.hw} ${rect.y + rect.hh} L ${rect.x - rect.hw} ${rect.y + rect.hh - cornerLen}`}
            />
          </g>
          <polyline
            points={layout.points}
            fill="none"
            stroke="rgba(222, 238, 255, 0.78)"
            strokeWidth="0.95"
            strokeDasharray={layout.totalLen}
            strokeDashoffset={visible && !closing ? 0 : layout.totalLen}
            style={{ transition: 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
          <circle cx={layout.startX} cy={layout.startY} r="2" fill="#E2EEFF" />
          <circle cx={layout.endX} cy={layout.endY} r="2.3" fill="#DCEBFF" />
        </g>
      </svg>

      <div
        className={`fui-callout-panel ${visible ? 'is-open' : ''} ${closing ? 'is-closing' : ''}`}
        style={{
          position: 'fixed',
          left: layout.panelX,
          top: layout.panelY,
          width: layout.panelW,
          pointerEvents: visible && !closing ? 'auto' : 'none',
        }}
      >
        <div style={{ padding: '13px 16px 12px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 9,
              paddingBottom: 7,
              borderBottom: '0.5px solid rgba(188, 214, 250, 0.14)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: step.accent,
                  boxShadow: `0 0 8px ${step.accent}`,
                }}
              />
              <span
                className="font-mono-tech"
                style={{ fontSize: 11, letterSpacing: '0.14em', color: 'rgba(196, 220, 252, 0.84)' }}
              >
                {step.code} · {step.tag}
              </span>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="font-mono-tech"
              style={{
                background: 'none',
                border: 'none',
                color: 'rgba(186, 212, 248, 0.65)',
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              跳过
            </button>
          </div>

          <div style={{ fontSize: 16, fontWeight: 500, color: '#F6FAFF', marginBottom: 6 }}>
            {step.title}
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'rgba(235, 244, 255, 0.88)' }}>
            {step.line}
          </div>

          <div
            style={{
              marginTop: 12,
              paddingTop: 9,
              borderTop: '0.5px solid rgba(188, 214, 250, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', gap: 5 }}>
              <span
                style={{
                  width: stepId === 'observatory' ? 18 : 7,
                  height: 2.5,
                  background: stepId === 'observatory' ? '#9BB9EB' : 'rgba(125, 211, 168, 0.6)',
                  transition: 'width 240ms ease',
                }}
              />
              <span
                style={{
                  width: stepId === 'route' ? 18 : 7,
                  height: 2.5,
                  background: stepId === 'route' ? '#B8D8C3' : 'rgba(176, 206, 246, 0.18)',
                  transition: 'width 240ms ease',
                }}
              />
            </div>

            {stepId === 'observatory' ? (
              <button
                type="button"
                className="fui-next-btn"
                onClick={() => {
                  fuiAudio.unlock();
                  fuiAudio.playWhoosh();
                  setStepId('route');
                }}
                style={{ padding: '5px 13px', fontSize: 12.5 }}
              >
                下一步 →
              </button>
            ) : (
              <span
                className="font-mono-tech"
                style={{ fontSize: 11.5, color: 'rgba(184, 216, 195, 0.78)' }}
              >
                请点击右上角「航线」
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
