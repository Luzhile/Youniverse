import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, MoreHorizontal, Pause, Play, Plus, Trash2, Unlink, X } from 'lucide-react';
import { SatelliteKind } from '../data/types';
import { useUniverseStore } from '../store/useUniverseStore';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import { useAnimatedPresence } from './useAnimatedPresence';

/**
 * Youniverse UI 2.0 — Independent On-Demand Satellite Editor (C-Class Ghost Overlay)
 * Completely separated from daily viewing/execution.
 * - Progressive disclosure based on satellite kind
 * - Hairline dividers, zero nested rectangle boxes
 * - Low-frequency actions (blackhole, comet release, delete) tucked inside a quiet "更多" menu
 */
export const TaskEditorFragment: React.FC = () => {
  const {
    activeSurface,
    editingTaskId,
    tasks,
    planets,
    closeSurface,
    updateTaskMeta,
    convertSatelliteKind,
    updateRepeatRule,
    togglePeriodicPause,
    addCompositeStep,
    moveCompositeStep,
    removeCompositeStep,
    deferTaskToBlackHole,
    releaseSatelliteToComet,
    deleteTask,
  } = useUniverseStore();

  const task = editingTaskId ? tasks.find((t) => t.id === editingTaskId) : undefined;
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [newStep, setNewStep] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [noteFocused, setNoteFocused] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setNote(task.note ?? '');
      setDueAt(task.dueAt ? task.dueAt.slice(0, 10) : '');
      setMoreOpen(false);
      setConfirmDelete(false);
      setNoteFocused(false);
    }
  }, [task?.id]);

  const { mounted, exiting } = useAnimatedPresence(activeSurface === 'task_editor' && Boolean(task), 300);
  if (!mounted || !task) return null;

  const planet = planets.find((p) => p.id === task.planetId);

  const handleSaveAndClose = () => {
    const trimmed = title.trim();
    const nextDue = dueAt ? new Date(`${dueAt}T23:59:59`).toISOString() : undefined;
    if (trimmed) {
      updateTaskMeta(task.id, { title: trimmed, note, dueAt: nextDue });
    }
    closeSurface();
  };

  const handleKindChange = (nextKind: SatelliteKind) => {
    if (nextKind === task.kind) return;
    convertSatelliteKind(task.id, nextKind);
  };

  const setQuickDue = (offsetDays: number | null) => {
    if (offsetDays === null) {
      setDueAt('');
      updateTaskMeta(task.id, { dueAt: undefined });
      return;
    }
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const isoDay = d.toISOString().slice(0, 10);
    setDueAt(isoDay);
    updateTaskMeta(task.id, { dueAt: new Date(`${isoDay}T23:59:59`).toISOString() });
  };

  return (
    <aside
      className={`liquid-glass ${exiting ? 'liquid-exit-right' : 'liquid-enter-right'}`}
      style={{
        position: 'fixed',
        top: 72,
        right: '4vw',
        bottom: 28,
        width: 'min(390px, 90vw)',
        zIndex: 35,
        borderRadius: 28,
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto', paddingRight: 2 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="font-mono-tech" style={{ fontSize: 12, color: '#798594', letterSpacing: '0.18em' }}>
            EDIT SATELLITE · {planet?.name ?? '深空'}
          </span>
          <button type="button" className="ghost-btn" style={{ padding: 5 }} onClick={closeSurface}>
            <X size={14} />
          </button>
        </div>

        {/* Title (Hairline Underline) */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => {
            if (title.trim() && title.trim() !== task.title) {
              updateTaskMeta(task.id, { title: title.trim() });
            }
          }}
          className="font-serif-title"
          placeholder="待办名称…"
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            borderBottom: '0.5px solid rgba(255,255,255,0.16)',
            outline: 'none',
            color: '#F5F8FD',
            fontSize: 26,
            padding: '2px 0 8px',
          }}
        />

        {/* Satellite Kind */}
        <div>
          <LiquidSegmentedControl
            layout="grid"
            value={task.kind}
            onChange={handleKindChange}
            style={{ width: '100%', background: 'rgba(255,255,255,0.035)', border: '0.5px solid rgba(255,255,255,0.08)' }}
            options={[
              { id: 'normal', label: '普通卫星' },
              { id: 'periodic', label: '周期环轨' },
              { id: 'composite', label: '复合星茧' },
            ]}
          />
        </div>

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.08)' }} />

        {/* Progressive Disclosure by Kind */}
        {task.kind === 'normal' && (
          <div style={{ fontSize: 13.5, color: 'rgba(225,232,239,0.5)' }}>
            单一普通卫星，着陆确认完成后将化为星尘消散归档。
          </div>
        )}

        {task.kind === 'periodic' && task.repeat && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 16, fontWeight: 500, color: '#DCE6F4', letterSpacing: '0.05em' }}>重复间隔</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => updateRepeatRule(task.id, { interval: Math.max(1, task.repeat!.interval - 1) })}
                >
                  −
                </button>
                <span className="font-mono-tech" style={{ fontSize: 13, color: '#B8D8C3' }}>
                  每 {task.repeat.interval}{' '}
                  {task.repeat.unit === 'day' ? '天' : task.repeat.unit === 'week' ? '周' : '月'}
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => updateRepeatRule(task.id, { interval: Math.min(365, task.repeat!.interval + 1) })}
                >
                  +
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 16, fontWeight: 500, color: '#DCE6F4', letterSpacing: '0.05em' }}>周期状态</span>
              <button
                type="button"
                className="liquid-chip"
                onClick={() => togglePeriodicPause(task.id)}
              >
                {task.repeat.paused ? <Play size={11} /> : <Pause size={11} />}
                {task.repeat.paused ? '已暂停 · 点击恢复' : '运行中 · 暂停'}
              </button>
            </div>
          </div>
        )}

        {task.kind === 'composite' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 16, fontWeight: 500, color: '#DCE6F4', letterSpacing: '0.05em' }}>
              星茧步骤（{(task.steps ?? []).length} 层）
            </div>
            {(task.steps ?? []).map((s, idx) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '5px 0',
                  borderBottom: '0.5px solid rgba(255,255,255,0.07)',
                  fontSize: 12.5,
                }}
              >
                <span style={{ color: s.status === 'completed' ? '#798594' : '#E8EEF5' }}>
                  0{idx + 1} · {s.title}
                </span>
                <div style={{ display: 'flex', gap: 2 }}>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ padding: 3 }}
                    onClick={() => moveCompositeStep(task.id, s.id, 'up')}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ padding: 3 }}
                    onClick={() => moveCompositeStep(task.id, s.id, 'down')}
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ padding: 3 }}
                    onClick={() => removeCompositeStep(task.id, s.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newStep.trim()) return;
                addCompositeStep(task.id, newStep.trim());
                setNewStep('');
              }}
              style={{ display: 'flex', gap: 8, marginTop: 2 }}
            >
              <input
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                placeholder="新增一层星壳步骤…"
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '0.5px solid rgba(255,255,255,0.16)',
                  outline: 'none',
                  color: '#E8EEF5',
                  fontSize: 13.5,
                  padding: '3px 0',
                }}
              />
              <button type="submit" className="ghost-btn" style={{ padding: '4px 8px' }}>
                <Plus size={12} /> 添加
              </button>
            </form>
          </div>
        )}

        <div style={{ height: 0.5, background: 'rgba(255,255,255,0.08)' }} />

        {/* Due Date (Natural Quick Chips + Date Input) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 16, fontWeight: 500, color: '#DCE6F4', letterSpacing: '0.05em' }}>
              截止时间
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['今天', 0],
                  ['明天', 1],
                  ['三天后', 3],
                ] as const
              ).map(([label, days]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setQuickDue(days)}
                  style={{
                    background: 'none',
                    border: '0.5px solid rgba(255,255,255,0.12)',
                    borderRadius: 999,
                    color: '#9BB9EB',
                    fontSize: 12,
                    padding: '2px 8px',
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
              {dueAt && (
                <button
                  type="button"
                  onClick={() => setQuickDue(null)}
                  style={{ background: 'none', border: 'none', color: '#798594', fontSize: 12, cursor: 'pointer' }}
                >
                  清除
                </button>
              )}
            </div>
          </div>
          <input
            type="date"
            value={dueAt}
            onChange={(e) => {
              setDueAt(e.target.value);
              updateTaskMeta(task.id, {
                dueAt: e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : undefined,
              });
            }}
            style={{
              background: 'transparent',
              border: 'none',
              borderBottom: '0.5px solid rgba(255,255,255,0.14)',
              outline: 'none',
              color: dueAt ? '#E8EEF5' : '#657282',
              fontSize: 13.5,
              padding: '3px 0',
              colorScheme: 'dark',
            }}
          />
        </div>

        {/* Note */}
        <div>
          <div style={{ fontSize: 16, fontWeight: 500, color: '#DCE6F4', letterSpacing: '0.05em', marginBottom: 6 }}>
            情境备注
          </div>
          <textarea
            rows={noteFocused || note.includes('\n') || note.length > 26 ? 3 : 1}
            value={note}
            placeholder="补充情境备注…"
            onFocus={() => setNoteFocused(true)}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              setNoteFocused(false);
              updateTaskMeta(task.id, { note });
            }}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              borderBottom: '0.5px solid rgba(255,255,255,0.12)',
              outline: 'none',
              color: 'rgba(232,238,245,0.84)',
              fontSize: 13,
              lineHeight: 1.55,
              padding: '2px 0',
              resize: 'none',
              fontFamily: 'inherit',
            }}
          />
        </div>
      </div>

      {/* Footer: Low-Frequency Danger Actions tucked inside "更多" + Primary Save */}
      <div
        style={{
          position: 'relative',
          marginTop: 10,
          paddingTop: 12,
          borderTop: '0.5px solid rgba(255,255,255,0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="ghost-btn"
            style={{ fontSize: 13.5 }}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={14} /> 更多
          </button>

          {moreOpen && (
            <div
              className="liquid-glass liquid-enter"
              style={{
                position: 'absolute',
                bottom: 'calc(100% + 8px)',
                left: 0,
                minWidth: 168,
                borderRadius: 16,
                padding: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <button
                type="button"
                className="ghost-btn"
                style={{ width: '100%', justifyContent: 'flex-start', color: '#DEC49C' }}
                onClick={() => {
                  deferTaskToBlackHole(task.id);
                  closeSurface();
                }}
              >
                移入黑洞搁置
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ width: '100%', justifyContent: 'flex-start' }}
                onClick={() => {
                  releaseSatelliteToComet(task.id);
                  closeSurface();
                }}
              >
                <Unlink size={12} /> 释放为游离彗星
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ width: '100%', justifyContent: 'flex-start', color: '#E09B9B' }}
                onClick={() => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  deleteTask(task.id);
                  closeSurface();
                }}
              >
                <Trash2 size={12} /> {confirmDelete ? '再点一次确认删除' : '删除卫星'}
              </button>
            </div>
          )}
        </div>

        <button type="button" className="liquid-chip is-active" onClick={handleSaveAndClose}>
          保存修改
        </button>
      </div>
    </aside>
  );
};
