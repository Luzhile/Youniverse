import React, { useEffect } from 'react';
import { SpatialLabelData } from '../data/types';
import { useUniverseStore } from '../store/useUniverseStore';

interface RemoteWaypointsOverlayProps {
  open: boolean;
  labels: SpatialLabelData[];
  onClose: () => void;
}

/**
 * Minimalist chamfered FUI waypoint tags (top-left & bottom-right chamfered corners)
 * pointing to distant planets and the Space Station after completing onboarding.
 * Non-permanent: clicking any tag flies directly there and dismisses the overlay.
 */
export const RemoteWaypointsOverlay: React.FC<RemoteWaypointsOverlayProps> = ({
  open,
  labels,
  onClose,
}) => {
  const activeSurface = useUniverseStore((s) => s.activeSurface);
  const selection = useUniverseStore((s) => s.selection);
  const selectEntity = useUniverseStore((s) => s.selectEntity);
  const initialSelectionRef = React.useRef(selection);

  useEffect(() => {
    if (open) {
      initialSelectionRef.current = useUniverseStore.getState().selection;
    }
  }, [open]);

  // Auto-dismiss if user navigates/selects any entity elsewhere (e.g. via Compass or direct click)
  useEffect(() => {
    if (!open) return;
    if (
      selection?.type !== initialSelectionRef.current?.type ||
      selection?.id !== initialSelectionRef.current?.id
    ) {
      onClose();
    }
  }, [open, selection, onClose]);

  // Dismiss cleanly on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || activeSurface !== 'none') return null;

  const targets = labels.filter(
    (l) => (l.type === 'planet' && !l.isSelected) || l.type === 'station'
  );

  if (targets.length === 0) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 28,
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
          pointerEvents: 'none',
        }}
      >
        {targets.map((t) => {
          const anchorX = t.x;
          const anchorY = t.y + 18;
          const goLeft = anchorX > vw * 0.62;
          const cardX = goLeft
            ? Math.max(28, anchorX - 38)
            : Math.min(vw - 28, anchorX + 38);
          const cardY = Math.max(88, Math.min(vh - 96, anchorY - 22));

          return (
            <g key={`wp-line-${t.type}-${t.id}`} opacity={0.68}>
              <circle cx={anchorX} cy={anchorY} r={2.2} fill={t.color} />
              <polyline
                points={`${anchorX},${anchorY} ${anchorX},${cardY} ${cardX},${cardY}`}
                fill="none"
                stroke="rgba(210, 230, 255, 0.44)"
                strokeWidth="0.9"
              />
            </g>
          );
        })}
      </svg>

      {targets.map((t) => {
        const anchorX = t.x;
        const anchorY = t.y + 18;
        const goLeft = anchorX > vw * 0.62;
        const cardX = goLeft
          ? Math.max(28, anchorX - 38)
          : Math.min(vw - 28, anchorX + 38);
        const cardY = Math.max(88, Math.min(vh - 96, anchorY - 22));
        const actionText = t.type === 'station' ? '前往空间站' : '前往其他行星';

        return (
          <button
            key={`wp-card-${t.type}-${t.id}`}
            type="button"
            title={t.title}
            onClick={() => {
              selectEntity({ type: t.type, id: t.id }, true);
              onClose();
            }}
            className="liquid-enter"
            style={{
              position: 'absolute',
              left: cardX,
              top: cardY,
              transform: goLeft ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
              pointerEvents: 'auto',
              cursor: 'pointer',
              background: 'linear-gradient(155deg, rgba(16, 26, 42, 0.56) 0%, rgba(9, 15, 26, 0.64) 100%)',
              WebkitBackdropFilter: 'blur(16px) saturate(140%)',
              backdropFilter: 'blur(16px) saturate(140%)',
              border: 'none',
              clipPath:
                'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
              boxShadow:
                '0 10px 28px rgba(0, 0, 0, 0.36), inset 0 0 0 1px rgba(206, 228, 255, 0.24)',
              padding: '7px 14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              color: '#F2F7FF',
              whiteSpace: 'nowrap',
              transition: 'transform 220ms var(--ease-liquid-spring), box-shadow 220ms ease',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: t.color,
                boxShadow: `0 0 9px ${t.color}`,
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 500, letterSpacing: '0.05em' }}>
              {actionText}
            </span>
          </button>
        );
      })}
    </div>
  );
};
