import { describe, expect, it } from 'vitest';
import { validateAndSanitizeSuggestions } from '../../ai/provider';
import { findFreePlanetPosition } from '../../core/physics/LayoutConstraint';
import { validateBackupJson } from '../../data/backup';
import { Planet, Task } from '../../data/types';
import { computeNextOccurrence, evaluatePeriodicActivations } from '../periodicRules';
import { runStationRuleScan } from '../stationScan';

function makePlanet(id: string, name: string, pos: [number, number, number]): Planet {
  const now = '2026-11-26T00:00:00.000Z';
  return {
    id,
    name,
    galaxyId: null,
    position: pos,
    mass: 10,
    captureRadius: 28,
    appearance: {
      seed: 42,
      color: '#9BB9EB',
      radius: 8,
      particleCount: 5000,
      density: 1,
      dispersion: 0.25,
      spin: 0.08,
      tilt: 0.2,
      shape: 'sphere',
      ring: false,
      ringTilt: 0.3,
    },
    createdAt: now,
    updatedAt: now,
  };
}

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'title'>): Task {
  const now = '2026-11-26T00:00:00.000Z';
  return {
    planetId: 'p1',
    kind: 'normal',
    status: 'active',
    placement: 'satellite',
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe('A05 · Periodic Satellite Rules', () => {
  it('reactivates dormant periodic tasks once nextDueAt passes and skips paused tasks', () => {
    const dueTask = makeTask({
      id: 't-due',
      title: '洗袜子',
      kind: 'periodic',
      status: 'dormant',
      repeat: {
        mode: 'fixed',
        interval: 3,
        unit: 'day',
        nextDueAt: '2026-11-25T10:00:00.000Z',
        timezone: 'Asia/Shanghai',
        paused: false,
      },
    });
    const pausedTask = makeTask({
      id: 't-paused',
      title: '换床单',
      kind: 'periodic',
      status: 'dormant',
      repeat: {
        mode: 'fixed',
        interval: 7,
        unit: 'day',
        nextDueAt: '2026-11-20T10:00:00.000Z',
        timezone: 'Asia/Shanghai',
        paused: true,
      },
    });

    const { updatedTasks, reactivatedIds } = evaluatePeriodicActivations(
      [dueTask, pausedTask],
      new Date('2026-11-26T12:00:00.000Z')
    );
    expect(reactivatedIds).toEqual(['t-due']);
    expect(updatedTasks.find((t) => t.id === 't-due')?.status).toBe('active');
    expect(updatedTasks.find((t) => t.id === 't-paused')?.status).toBe('dormant');
  });

  it('coalesces missed fixed cycles strictly into the future', () => {
    const next = computeNextOccurrence(
      {
        mode: 'fixed',
        interval: 3,
        unit: 'day',
        nextDueAt: '2026-11-01T08:00:00.000Z',
        timezone: 'Asia/Shanghai',
        paused: false,
      },
      new Date('2026-11-26T12:00:00.000Z')
    );
    expect(new Date(next).getTime()).toBeGreaterThan(new Date('2026-11-26T12:00:00.000Z').getTime());
  });
});

describe('A08/A09 · AI Suggestion Validation & Deduplication', () => {
  it('filters invalid planet IDs, hallucinated sourceTaskIds, duplicates, and rejected titles', () => {
    const p1 = makePlanet('p1', '宿舍', [0, 0, 0]);
    const t1 = makeTask({ id: 't1', title: '倒垃圾' });

    const clean = validateAndSanitizeSuggestions(
      {
        suggestions: [
          {
            kind: 'new_task',
            title: '买垃圾袋',
            cue: '垃圾袋快用完了吗？',
            reason: '来自倒垃圾',
            sourceTaskIds: ['t1', 'fake-id'],
            targetPlanetId: 'p1',
          },
          {
            kind: 'new_task',
            title: '倒垃圾', // duplicate of existing task
            cue: '重复项',
            reason: '重复',
            sourceTaskIds: [],
            targetPlanetId: 'p1',
          },
          {
            kind: 'cue',
            title: '已拒绝项',
            cue: '曾经拒绝过',
            reason: '拒绝',
            sourceTaskIds: [],
            targetPlanetId: 'p1',
          },
          {
            kind: 'new_task',
            title: '非法行星',
            cue: '目标不存在',
            reason: '非法',
            sourceTaskIds: [],
            targetPlanetId: 'p-nonexistent',
          },
        ],
      },
      {
        planet: p1,
        allPlanets: [p1],
        allTasks: [t1],
        rejectedTitles: ['已拒绝项'],
      }
    );

    expect(clean).toHaveLength(1);
    expect(clean[0].title).toBe('买垃圾袋');
    expect(clean[0].sourceTaskIds).toEqual(['t1']);
  });
});

describe('A11 · Space Station Global Rule Scanner', () => {
  it('detects due tasks, active periodic tasks, and unassigned comets offline', () => {
    const p1 = makePlanet('p1', '学习', [0, 0, 0]);
    const tasks = [
      makeTask({ id: 't1', title: '交作业', dueAt: '2026-11-26T20:00:00.000Z' }),
      makeTask({
        id: 't2',
        title: '背单词',
        kind: 'periodic',
        status: 'active',
        repeat: {
          mode: 'fixed',
          interval: 1,
          unit: 'day',
          nextDueAt: '2026-11-26T00:00:00.000Z',
          timezone: 'Asia/Shanghai',
          paused: false,
        },
      }),
      makeTask({ id: 't3', title: '买咖啡豆', planetId: null, placement: 'comet' }),
    ];

    const findings = runStationRuleScan([p1], tasks, new Date('2026-11-26T12:00:00.000Z'));
    expect(findings.map((f) => f.category)).toEqual(['due', 'periodic', 'comet']);
  });
});

describe('A13 · Backup JSON Strict Validation', () => {
  it('rejects malformed JSON and non-Youniverse files', () => {
    expect(validateBackupJson('{bad json').valid).toBe(false);
    expect(validateBackupJson(JSON.stringify({ app: 'OtherApp', schemaVersion: 2 })).valid).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({
          app: 'Youniverse',
          schemaVersion: 2,
          exportedAt: '2026-11-26T00:00:00.000Z',
          galaxies: [],
          planets: [],
          tasks: [],
          taskEvents: [],
          settings: {
            aiEnabled: true,
            reducedMotion: false,
            showLabels: true,
            showOrbits: false,
            rejectedTitles: [],
          },
        })
      ).valid
    ).toBe(true);
  });
});

describe('A03 · Planet Layout Anti-Overlap Constraint', () => {
  it('places new planets without overlapping existing planets', () => {
    const existing = [
      makePlanet('p1', '宿舍', [0, 0, 0]),
      makePlanet('p2', '学习', [180, 0, 90]),
    ];
    const pos = findFreePlanetPosition(8, existing);
    for (const p of existing) {
      const dist = Math.hypot(pos[0] - p.position[0], pos[1] - p.position[1], pos[2] - p.position[2]);
      expect(dist).toBeGreaterThanOrEqual(8 + p.appearance.radius + 41);
    }
  });
});
