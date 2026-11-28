import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LiquidSegmentOption<T extends string> {
  id: T;
  label: React.ReactNode;
}

interface LiquidSegmentedControlProps<T extends string> {
  options: ReadonlyArray<LiquidSegmentOption<T>>;
  value: T;
  onChange: (next: T) => void;
  /** 'grid' makes equal-width tabs (drawers); 'pill' sizes each tab to its content (floating navs) */
  layout?: 'grid' | 'pill';
  /** Extra right-side slot (e.g. "主宇宙" link in UI Lab) */
  trailing?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  itemStyle?: React.CSSProperties;
}

interface DropletRect {
  left: number;
  right: number;
  ready: boolean;
}

/**
 * Liquid Q-Elastic Segmented Control (前后缓动液态滑动胶囊)
 *
 * Uses asymmetric lead-lag Bezier transitions on `left` vs `right`:
 * - Leading edge surges forward quickly with elastic overshoot
 * - Trailing edge follows with a 55ms viscous liquid lag & deeper spring rebound
 * - Triggers a subtle gelatinous vertical/horizontal squish on arrival
 * - Supports horizontal pointer scrubbing across options
 */
export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layout = 'pill',
  trailing,
  className = '',
  style,
  itemStyle,
}: LiquidSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prevIndexRef = useRef<number>(
    Math.max(
      0,
      options.findIndex((o) => o.id === value)
    )
  );
  const draggingRef = useRef(false);

  const [direction, setDirection] = useState<'left' | 'right'>('right');
  const [pulseKey, setPulseKey] = useState(0);
  const [rect, setRect] = useState<DropletRect>({ left: 4, right: 4, ready: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const btn = btnRefs.current[value];
    if (!track || !btn) return;
    const trackWidth = track.clientWidth;
    if (trackWidth <= 0) return;
    const left = btn.offsetLeft;
    const right = Math.max(0, trackWidth - (btn.offsetLeft + btn.offsetWidth));
    setRect({ left, right, ready: true });
  }, [value]);

  useLayoutEffect(() => {
    const nextIdx = options.findIndex((o) => o.id === value);
    if (nextIdx !== -1 && nextIdx !== prevIndexRef.current) {
      setDirection(nextIdx > prevIndexRef.current ? 'right' : 'left');
      setPulseKey((k) => k + 1);
      prevIndexRef.current = nextIdx;
    }
    measure();
  }, [value, options, measure]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    return () => ro.disconnect();
  }, [measure]);

  const pickOptionAtClientX = useCallback(
    (clientX: number) => {
      let bestId: T | null = null;
      let bestDist = Infinity;
      for (const opt of options) {
        const el = btnRefs.current[opt.id];
        if (!el) continue;
        const box = el.getBoundingClientRect();
        const cx = box.left + box.width * 0.5;
        const d = Math.abs(clientX - cx);
        if (d < bestDist) {
          bestDist = d;
          bestId = opt.id;
        }
      }
      if (bestId && bestId !== value) {
        onChange(bestId);
      }
    },
    [options, value, onChange]
  );

  // Viscous lead-lag Bezier curves (sticky stretch with crisper trailing catch-up)
  const leadCurve = '380ms cubic-bezier(0.22, 1.14, 0.36, 1) 0ms';
  const trailCurve = '540ms cubic-bezier(0.24, 1.16, 0.44, 1) 75ms';

  const dropletTransition = rect.ready
    ? direction === 'right'
      ? `right ${leadCurve}, left ${trailCurve}`
      : `left ${leadCurve}, right ${trailCurve}`
    : 'none';

  return (
    <div
      ref={trackRef}
      className={className}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('a')) return;
        draggingRef.current = true;
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || e.buttons === 0) {
          draggingRef.current = false;
          return;
        }
        pickOptionAtClientX(e.clientX);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      style={{
        position: 'relative',
        display: layout === 'grid' ? 'grid' : 'inline-flex',
        gridTemplateColumns: layout === 'grid' ? `repeat(${options.length}, minmax(0, 1fr))` : undefined,
        alignItems: 'center',
        gap: layout === 'grid' ? 2 : 2,
        padding: 4,
        borderRadius: 999,
        touchAction: 'pan-y',
        ...style,
      }}
    >
      {/* Liquid Q-Elastic Sliding Droplet */}
      {rect.ready && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            left: rect.left,
            right: rect.right,
            pointerEvents: 'none',
            zIndex: 0,
            transition: dropletTransition,
          }}
        >
          <div
            key={pulseKey}
            className={pulseKey > 0 ? 'liquid-droplet-jelly' : undefined}
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 999,
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.19) 0%, rgba(185, 212, 248, 0.11) 55%, rgba(255, 255, 255, 0.08) 100%)',
              border: '0.5px solid rgba(255, 255, 255, 0.2)',
              boxShadow:
                '0 4px 16px rgba(0, 0, 0, 0.26), inset 0 0.5px 0 rgba(255, 255, 255, 0.32), inset 0 -0.5px 1px rgba(155, 185, 235, 0.12)',
            }}
          />
        </div>
      )}

      {/* Interactive Option Labels */}
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[opt.id] = el;
            }}
            type="button"
            onClick={() => onChange(opt.id)}
            style={{
              position: 'relative',
              zIndex: 1,
              background: 'transparent',
              border: 'none',
              borderRadius: 999,
              padding: layout === 'grid' ? '6px 4px' : '6px 13px',
              fontSize: 13,
              fontWeight: active ? 500 : 400,
              color: active ? '#F6F9FF' : 'rgba(225, 232, 239, 0.58)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'color 260ms var(--ease-liquid), transform 320ms var(--ease-liquid-spring)',
              ...itemStyle,
            }}
          >
            {opt.label}
          </button>
        );
      })}

      {trailing}
    </div>
  );
}
