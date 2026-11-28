import React, { useRef, useState } from 'react';
import { Clock, Download, Trash2, Upload, X } from 'lucide-react';
import { BackupValidationResult, exportUniverseBackup, validateBackupJson } from '../data/backup';
import { useUniverseStore } from '../store/useUniverseStore';

export const BackupModal: React.FC = () => {
  const {
    backupOpen,
    setBackupOpen,
    restoreFromBackup,
    clearAllUniverse,
    checkPeriodicActivations,
    galaxies,
    planets,
    tasks,
    taskEvents,
    showToast,
  } = useUniverseStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!backupOpen) return null;

  const handleExport = async () => {
    const data = await exportUniverseBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `youniverse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出 JSON 备份（不含 API 密钥）');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = validateBackupJson(text);
    setValidation(res);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!validation?.valid || !validation.payload) return;
    await restoreFromBackup(validation.payload);
    setValidation(null);
    setBackupOpen(false);
  };

  const handleSimulateDays = (days: number) => {
    const future = new Date();
    future.setDate(future.getDate() + days);
    checkPeriodicActivations(future);
  };

  return (
    <div
      className="liquid-backdrop"
      onClick={() => setBackupOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(4, 6, 9, 0.56)',
        backdropFilter: 'blur(8px)',
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="glass-panel liquid-enter"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(480px, 92vw)',
          borderRadius: 24,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 500 }}>本地数据、备份与周期测试</div>
          <button className="subtle-btn" style={{ padding: '4px 6px' }} onClick={() => setBackupOpen(false)}>
            <X size={13} />
          </button>
        </div>

        <div className="font-mono-tech" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          IndexedDB 当前记录：{galaxies.length} 星系 · {planets.length} 行星 · {tasks.length} 任务 · {taskEvents.length} 历史事件
        </div>

        {/* Export & Import */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="subtle-btn active" style={{ flex: 1, justifyContent: 'center' }} onClick={handleExport}>
            <Download size={13} />
            导出 JSON 备份
          </button>
          <button
            className="subtle-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            导入 JSON 校验
          </button>
          <input ref={fileInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleFileChange} />
        </div>

        {/* Validation Preview / Error */}
        {validation && (
          <div
            style={{
              padding: 11,
              borderRadius: 9,
              background: validation.valid ? 'rgba(184, 216, 195, 0.08)' : 'rgba(224, 180, 180, 0.1)',
              border: `1px solid ${validation.valid ? 'rgba(184, 216, 195, 0.35)' : 'rgba(224, 180, 180, 0.4)'}`,
              fontSize: 13.5,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {validation.valid && validation.summary ? (
              <>
                <div style={{ color: 'var(--accent-sage)', fontWeight: 500 }}>校验通过 · 导入预览（将替换当前宇宙）</div>
                <div className="font-mono-tech" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  {validation.summary.galaxies} 星系 · {validation.summary.planets} 行星 · {validation.summary.tasks} 任务 ·{' '}
                  {validation.summary.taskEvents} 历史记录
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="subtle-btn active" onClick={handleConfirmImport}>
                    确认替换导入
                  </button>
                  <button className="subtle-btn" onClick={() => setValidation(null)}>
                    取消
                  </button>
                </div>
              </>
            ) : (
              <div style={{ color: '#E0B4B4' }}>校验失败（未修改现有数据）：{validation.error}</div>
            )}
          </div>
        )}

        {/* Periodic Cross-Day Test Helper (A05) */}
        <div
          style={{
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={12} />
            周期卫星跨日激活验证（模拟现实时间推进，A05）
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="subtle-btn" onClick={() => handleSimulateDays(3)}>
              模拟 +3 天检查
            </button>
            <button className="subtle-btn" onClick={() => handleSimulateDays(7)}>
              模拟 +7 天检查
            </button>
            <button className="subtle-btn" onClick={() => handleSimulateDays(30)}>
              模拟 +30 天检查
            </button>
          </div>
        </div>

        {/* Destructive Clear All Universe (A01) */}
        <div
          style={{
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>清空后刷新不会重建示例数据（A01）</span>
          {!confirmClear ? (
            <button
              className="subtle-btn"
              style={{ borderColor: 'rgba(224, 180, 180, 0.35)', color: '#E0B4B4' }}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={12} />
              清空全部宇宙
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="subtle-btn"
                style={{ background: 'rgba(224, 180, 180, 0.2)', borderColor: '#E0B4B4', color: '#FFEFEF' }}
                onClick={async () => {
                  await clearAllUniverse();
                  setConfirmClear(false);
                  setBackupOpen(false);
                }}
              >
                二次确认清空
              </button>
              <button className="subtle-btn" onClick={() => setConfirmClear(false)}>
                取消
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
