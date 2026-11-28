import React, { useState } from 'react';
import { CornerDownLeft, Sparkles } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';

interface CometDockProps {
  onCaptureComet: (taskId: string, planetId: string) => void;
}

/**
 * V1.1 Whisper-quiet bottom-center comet capture line:
 * Near-invisible hairline in the void; illuminates gently on focus.
 * Unassigned comets collapse to a tiny expandable indicator.
 */
export const CometDock: React.FC<CometDockProps> = ({ onCaptureComet }) => {
  const [input, setInput] = useState('');
  const [focused, setFocused] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const { tasks, planets, launchComet, selectEntity } = useUniverseStore();

  const comets = tasks.filter((t) => t.placement === 'comet');

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    launchComet(input);
    setInput('');
  };

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 22,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        width: 'min(360px, 84vw)',
      }}
    >
      {/* Expandable unassigned comet popover with instant Mini-Compass planet pills */}
      {inboxOpen && comets.length > 0 && (
        <div
          className="glass-panel liquid-enter"
          style={{
            width: '100%',
            borderRadius: 20,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="font-mono-tech" style={{ fontSize: 11.5, color: '#798594', letterSpacing: '0.16em' }}>
            UNASSIGNED COMETS · 点选行星直接入轨
          </div>
          {comets.map((c) => (
            <div
              key={c.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingBottom: 8,
                borderBottom: '0.5px solid rgba(255,255,255,0.08)',
              }}
            >
              <span
                style={{ cursor: 'pointer', color: '#E8DCC6', fontSize: 12.5 }}
                onClick={() => selectEntity({ type: 'comet', id: c.id }, true)}
              >
                {c.title}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {planets.slice(0, 5).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="liquid-chip"
                    style={{ padding: '3px 9px', fontSize: 12 }}
                    onClick={() => onCaptureComet(c.id, p.id)}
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
            </div>
          ))}
        </div>
      )}

      {/* Liquid-Glass capture capsule */}
      <form
        data-tour="comet-dock"
        onSubmit={handleLaunch}
        className="liquid-glass liquid-glass-air"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: focused ? '8px 15px' : '7px 14px',
          borderRadius: 999,
          transform: focused ? 'scale(1.028) translateY(-1px)' : 'scale(1)',
          borderColor: focused ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.14)',
          boxShadow: focused
            ? '0 18px 46px rgba(0,0,0,0.52), 0 0 24px rgba(155,185,235,0.12), inset 0 1px 0 rgba(255,255,255,0.34)'
            : '0 10px 28px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.2)',
          transition:
            'transform 460ms var(--ease-liquid-spring), padding 420ms var(--ease-liquid-morph), border-color 360ms var(--ease-liquid), box-shadow 420ms var(--ease-liquid)',
        }}
      >
        <input
          style={{
            flex: 1,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: 'var(--text-primary)',
            fontSize: 12.5,
            letterSpacing: '0.02em',
          }}
          value={input}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => setInput(e.target.value)}
          placeholder="输入一个闪念，发射为自由的彗星"
        />
        {input.trim() ? (
          <button type="submit" className="ghost-btn" style={{ padding: '3px 6px', color: 'var(--accent-sand)' }}>
            <CornerDownLeft size={13} />
          </button>
        ) : comets.length > 0 ? (
          <button
            type="button"
            className="ghost-btn"
            style={{ padding: '2px 6px', fontSize: 13, color: 'var(--accent-sand)' }}
            onClick={() => setInboxOpen(!inboxOpen)}
            title="查看游离彗星"
          >
            <Sparkles size={11} />
            {comets.length}
          </button>
        ) : null}
      </form>
    </div>
  );
};
