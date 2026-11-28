import React, { useState } from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import { useUniverseStore } from '../store/useUniverseStore';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';

/**
 * Low-frequency AI Association Configuration Fragment (C-Class Ghost Overlay)
 * Restores AI endpoint/model/API key & rejected memory controls retired from InspectorPanel.
 */
export const AiSettingsFragment: React.FC = () => {
  const {
    activeSurface,
    aiEnabled,
    setAiEnabled,
    aiConfig,
    updateAiConfig,
    rejectedTitles,
    clearRejectedMemory,
    closeSurface,
  } = useUniverseStore();

  const [confirmClear, setConfirmClear] = useState(false);

  if (activeSurface !== 'ai_settings') return null;

  return (
    <div
      className="liquid-backdrop"
      onClick={closeSurface}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        background: 'rgba(3, 4, 7, 0.54)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="liquid-glass liquid-enter"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(440px, 90vw)',
          borderRadius: 28,
          padding: '26px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            className="font-mono-tech"
            style={{ fontSize: 12, color: '#C8B0E5', letterSpacing: '0.18em', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Sparkles size={11} /> AI WHISPERING ENGINE
          </span>
          <button type="button" className="ghost-btn" style={{ padding: 5 }} onClick={closeSurface}>
            <X size={14} />
          </button>
        </div>

        <div className="font-serif-title" style={{ fontSize: 28, color: '#F5F8FD', marginTop: -6 }}>
          AI 联想引擎设置
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'rgba(232,238,245,0.82)' }}>启用空间星尘联想</span>
          <button
            type="button"
            className={`liquid-chip ${aiEnabled ? 'is-active' : ''}`}
            onClick={() => setAiEnabled(!aiEnabled)}
          >
            {aiEnabled ? '已开启' : '已关闭'}
          </button>
        </div>

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.08)' }} />

        <div>
          <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', letterSpacing: '0.14em', marginBottom: 10 }}>
            推理引擎模式
          </div>
          <LiquidSegmentedControl
            layout="grid"
            value={aiConfig.mode}
            onChange={(mode) => updateAiConfig({ mode })}
            style={{ width: '100%', background: 'rgba(255,255,255,0.035)', border: '0.5px solid rgba(255,255,255,0.08)' }}
            options={[
              { id: 'heuristic', label: '本地启发式（离线）' },
              { id: 'custom_endpoint', label: '自定义 API 端点' },
            ]}
          />
        </div>

        {aiConfig.mode === 'custom_endpoint' && (
          <div className="liquid-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>ENDPOINT URL</span>
              <input
                className="subtle-input"
                value={aiConfig.endpointUrl}
                onChange={(e) => updateAiConfig({ endpointUrl: e.target.value })}
                placeholder="https://api.openai.com/v1/chat/completions"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>MODEL NAME</span>
              <input
                className="subtle-input"
                value={aiConfig.modelName}
                onChange={(e) => updateAiConfig({ modelName: e.target.value })}
                placeholder="gpt-4o-mini / qwen2.5"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594' }}>API KEY（仅存本地）</span>
              <input
                type="password"
                className="subtle-input"
                value={aiConfig.apiKey}
                onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                placeholder="sk-..."
              />
            </label>
          </div>
        )}

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.08)' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 12.5, color: 'rgba(232,238,245,0.8)' }}>已忽略联想记忆</div>
            <div className="font-mono-tech" style={{ fontSize: 12, color: '#798594', marginTop: 2 }}>
              已屏蔽 {rejectedTitles.length} 条重复线索
            </div>
          </div>
          {rejectedTitles.length > 0 && (
            <button
              type="button"
              className="ghost-btn"
              style={{ color: confirmClear ? '#E09B9B' : '#8A96A6', fontSize: 13 }}
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                clearRejectedMemory();
                setConfirmClear(false);
              }}
            >
              <Trash2 size={12} /> {confirmClear ? '再点一次清空' : '清空记忆'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
