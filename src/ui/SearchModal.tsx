import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { useAnimatedPresence } from './useAnimatedPresence';

export const SearchModal: React.FC = () => {
  const {
    searchOpen,
    setSearchOpen,
    galaxies,
    planets,
    tasks,
    selectEntity,
    setActiveGalaxyFilter,
    setSearchHighlightIds,
  } = useUniverseStore();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setSearchHighlightIds([]);
    }
  }, [searchOpen, setSearchHighlightIds]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items: Array<{
      id: string;
      type: 'galaxy' | 'planet' | 'satellite' | 'comet';
      title: string;
      meta: string;
      color: string;
    }> = [];

    for (const g of galaxies) {
      if (!q || g.name.toLowerCase().includes(q)) {
        items.push({ id: g.id, type: 'galaxy', title: g.name, meta: '星系', color: '#9BB9EB' });
      }
    }
    for (const p of planets) {
      if (!q || p.name.toLowerCase().includes(q)) {
        items.push({ id: p.id, type: 'planet', title: p.name, meta: '行星情境', color: p.appearance.color });
      }
    }
    for (const t of tasks) {
      if (!q || t.title.toLowerCase().includes(q) || (t.note && t.note.toLowerCase().includes(q))) {
        const pName = planets.find((p) => p.id === t.planetId)?.name;
        items.push({
          id: t.id,
          type: t.placement === 'comet' ? 'comet' : 'satellite',
          title: t.title,
          meta: t.placement === 'comet' ? '游离彗星' : `卫星 · ${pName ?? '未知行星'}`,
          color: t.placement === 'comet' ? '#DEC49C' : '#E1E6EF',
        });
      }
    }
    return items.slice(0, 18);
  }, [query, galaxies, planets, tasks]);

  // Sync matching entity IDs to 3D spatial labels so matched celestial bodies glow live
  useEffect(() => {
    if (!searchOpen || !query.trim()) {
      setSearchHighlightIds([]);
      return;
    }
    setSearchHighlightIds(results.map((r) => r.id));
  }, [searchOpen, query, results, setSearchHighlightIds]);

  const { mounted, exiting } = useAnimatedPresence(searchOpen, 300);
  if (!mounted) return null;

  return (
    <div
      className={exiting ? 'liquid-backdrop-exit' : 'liquid-backdrop'}
      onClick={() => setSearchOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(4, 6, 9, 0.56)',
        backdropFilter: 'blur(8px)',
        zIndex: 60,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '12vh',
      }}
    >
      <div
        className={`glass-panel ${exiting ? 'liquid-exit' : 'liquid-enter'}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(520px, 92vw)',
          borderRadius: 24,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '16px 20px 14px',
            borderBottom: '0.5px solid rgba(255,255,255,0.09)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Search size={16} color="var(--text-secondary)" />
            <input
              ref={inputRef}
              className="subtle-input"
              style={{ border: 'none', background: 'transparent', padding: 0, fontSize: 16, letterSpacing: '0.02em' }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchOpen(false);
                if (e.key === 'Enter' && results.length > 0) {
                  const first = results[0];
                  if (first.type === 'galaxy') setActiveGalaxyFilter(first.id);
                  else selectEntity({ type: first.type, id: first.id }, true);
                  setSearchOpen(false);
                }
              }}
              placeholder="你想起了什么？"
            />
            <button className="ghost-btn" style={{ padding: 5 }} onClick={() => setSearchOpen(false)} title="关闭 (Esc)">
              <X size={14} />
            </button>
          </div>
          <div className="font-mono-tech" style={{ fontSize: 12, color: 'var(--accent-sky)' }}>
            {results.length} 个相关信号
          </div>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {results.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
              未找到匹配的天体或待办
            </div>
          ) : (
            results.map((item) => (
              <button
                key={`${item.type}-${item.id}`}
                className="subtle-btn"
                style={{
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '9px 11px',
                  border: 'none',
                  textAlign: 'left',
                }}
                onClick={() => {
                  if (item.type === 'galaxy') {
                    setActiveGalaxyFilter(item.id);
                  } else {
                    selectEntity({ type: item.type, id: item.id }, true);
                  }
                  setSearchOpen(false);
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor: item.color,
                    }}
                  />
                  <span>{item.title}</span>
                </span>
                <span className="font-mono-tech" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {item.meta}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
