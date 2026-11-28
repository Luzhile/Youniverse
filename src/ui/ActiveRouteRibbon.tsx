import React from 'react';
import { ArrowRight, Check, Route as RouteIcon, SkipForward, X } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';

/**
 * Youniverse UI 2.0 — Active Route Cruise Ribbon (A12)
 * Whisper-quiet top-center floating Liquid Glass ribbon during active route cruise:
 * - Shows ordered waypoints (visited / current / upcoming)
 * - Lets user advance to next stop, skip, click any waypoint directly, or stop cruise at any time
 * - Never traps navigation (freely interruptible by clicking any celestial body)
 */
export const ActiveRouteRibbon: React.FC = () => {
  const {
    activeRouteId,
    activeSurface,
    routes,
    planets,
    tasks,
    setRouteIndex,
    advanceRoute,
    skipRouteNode,
    stopRoute,
  } = useUniverseStore();

  if (!activeRouteId || activeSurface === 'atelier' || activeSurface === 'routes' || activeSurface === 'observatory') {
    return null;
  }

  const route = routes.find((r) => r.id === activeRouteId);
  if (!route || route.nodes.length === 0) return null;

  const labelFor = (node: { type: 'planet' | 'task'; id: string }) => {
    if (node.type === 'planet') return planets.find((p) => p.id === node.id)?.name ?? '已删除行星';
    return tasks.find((t) => t.id === node.id)?.title ?? '已删除卫星';
  };

  const isLast = route.currentIndex >= route.nodes.length - 1;

  return (
    <div
      className="liquid-glass liquid-glass-air liquid-enter-centered"
      style={{
        position: 'fixed',
        top: 18,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 26,
        borderRadius: 999,
        padding: '6px 12px 6px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        maxWidth: 'min(640px, 56vw)',
      }}
    >
      <span
        className="font-mono-tech"
        style={{
          fontSize: 12,
          color: '#9BB9EB',
          letterSpacing: '0.1em',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          flexShrink: 0,
        }}
      >
        <RouteIcon size={11} />
        {route.name}
      </span>

      <div style={{ width: 0.5, height: 14, background: 'rgba(255,255,255,0.14)', flexShrink: 0 }} />

      {/* Scrollable Waypoint Sequence */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          minWidth: 0,
        }}
      >
        {route.nodes.map((node, idx) => {
          const visited = idx < route.currentIndex;
          const current = idx === route.currentIndex;
          return (
            <React.Fragment key={`${node.type}-${node.id}-${idx}`}>
              {idx > 0 && <span style={{ color: 'rgba(255,255,255,0.18)', fontSize: 12 }}>→</span>}
              <button
                type="button"
                onClick={() => setRouteIndex(route.id, idx)}
                style={{
                  background: current ? 'rgba(155, 185, 235, 0.18)' : 'transparent',
                  border: current ? '0.5px solid rgba(155, 185, 235, 0.36)' : '0.5px solid transparent',
                  borderRadius: 999,
                  padding: current ? '2px 9px' : '2px 5px',
                  fontSize: 13,
                  color: current ? '#F5F8FD' : visited ? '#6E7A8A' : 'rgba(225,232,239,0.66)',
                  textDecoration: visited ? 'line-through' : 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {visited && <Check size={9} color="#B8D8C3" />}
                {labelFor(node)}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <div style={{ width: 0.5, height: 14, background: 'rgba(255,255,255,0.14)', flexShrink: 0 }} />

      {/* Cruise Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <button
          type="button"
          className="liquid-chip is-active"
          style={{ padding: '3px 10px', fontSize: 12 }}
          onClick={advanceRoute}
        >
          {isLast ? '完成巡航' : '下一站'}
          {!isLast && <ArrowRight size={10} />}
        </button>
        {!isLast && (
          <button
            type="button"
            className="ghost-btn"
            style={{ padding: '3px 6px', fontSize: 12 }}
            onClick={skipRouteNode}
            title="跳过本站"
          >
            <SkipForward size={11} />
          </button>
        )}
        <button
          type="button"
          className="ghost-btn"
          style={{ padding: 4 }}
          onClick={stopRoute}
          title="结束巡航"
        >
          <X size={11} />
        </button>
      </div>
    </div>
  );
};
