import { CURRENT_SCHEMA_VERSION, db } from './db';
import { PRESET_GALAXIES, PRESET_PLANETS, PRESET_TASKS } from './presets';
import { AttentionRef, Galaxy, ID, Planet, Route, Task, TaskEvent, Wormhole } from './types';

export interface BootstrappedData {
  galaxies: Galaxy[];
  planets: Planet[];
  tasks: Task[];
  taskEvents: TaskEvent[];
  wormholes: Wormhole[];
  routes: Route[];
  attentionRefs: AttentionRef[];
  settings: {
    aiEnabled: boolean;
    reducedMotion: boolean;
    showLabels: boolean;
    showOrbits: boolean;
    rejectedTitles: string[];
    lastSelection: { type: 'planet' | 'satellite' | 'comet' | 'potential'; id: ID } | null;
  };
}

export type PersistResult = { ok: true } | { ok: false; error: string };

async function runPersist(fn: () => Promise<void>): Promise<PersistResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'IndexedDB 写入失败';
    return { ok: false, error: msg };
  }
}

/**
 * Bootstrap universe from IndexedDB (PRD §4, §16, A01):
 * - First launch seeds example galaxies/planets/tasks ONCE and marks `initialized = true`.
 * - Subsequent launches (even after user clears all data) never recreate examples.
 */
export async function bootstrapUniverse(): Promise<BootstrappedData> {
  const initRec = await db.settings.get('initialized');
  if (!initRec || initRec.value !== true) {
    await db.transaction(
      'rw',
      [db.galaxies, db.planets, db.tasks, db.settings],
      async () => {
        await db.galaxies.bulkPut(PRESET_GALAXIES);
        await db.planets.bulkPut(PRESET_PLANETS);
        await db.tasks.bulkPut(PRESET_TASKS);
        await db.settings.bulkPut([
          { key: 'initialized', value: true },
          { key: 'schema_version', value: CURRENT_SCHEMA_VERSION },
          { key: 'aiEnabled', value: true },
          { key: 'reducedMotion', value: false },
          { key: 'showLabels', value: true },
          { key: 'showOrbits', value: false },
          { key: 'rejectedTitles', value: [] },
          { key: 'lastSelection', value: { type: 'planet', id: 'planet-dorm' } },
        ]);
      }
    );
  }

  let [galaxies, planets, tasks, taskEvents, wormholes, routes, attentionRefs, settingRows] = await Promise.all([
    db.galaxies.toArray(),
    db.planets.toArray(),
    db.tasks.toArray(),
    db.taskEvents.toArray(),
    db.wormholes.toArray(),
    db.routes.toArray(),
    db.attentionRefs.toArray(),
    db.settings.toArray(),
  ]);

  const map = new Map(settingRows.map((r) => [r.key, r.value]));

  // Non-destructive V1.1 spatial scale migration:
  // Preserves all existing planets, tasks, and custom affiliations while expanding cramped V1.0 scale into vast 3D space.
  if (map.get('v1_1_scale_migrated') !== true && planets.length > 0) {
    const avgRadius = planets.reduce((sum, p) => sum + p.appearance.radius, 0) / planets.length;
    if (avgRadius < 8.5) {
      const scaledPlanets: Planet[] = planets.map((p, idx) => {
        // Keep first planet near origin for immediate monumental presence; expand others into vast 3D quadrants
        const pos: [number, number, number] =
          idx === 0
            ? [-16, 4, -12]
            : [
                Number((p.position[0] * 7.2 + (idx % 2 === 0 ? -45 : 55)).toFixed(2)),
                Number((p.position[1] * 7.5 + (idx % 3 === 1 ? 45 : -42)).toFixed(2)),
                Number((p.position[2] * 7.2 + (idx % 2 === 0 ? 50 : -55)).toFixed(2)),
              ];
        const newR = Number(Math.min(18, Math.max(10.5, p.appearance.radius * 2.75)).toFixed(2));
        return {
          ...p,
          position: pos,
          mass: Math.max(100, p.mass * 2.8),
          captureRadius: Number((newR * 2.65).toFixed(1)),
          appearance: {
            ...p.appearance,
            radius: newR,
            particleCount: Math.max(4200, Math.round(p.appearance.particleCount * 1.45)),
          },
        };
      });

      const scaledTasks: Task[] = tasks.map((t) =>
        t.orbit
          ? {
              ...t,
              orbit: {
                ...t.orbit,
                radius: Number((t.orbit.radius * 2.55).toFixed(2)),
                speed: Number((t.orbit.speed * 0.42).toFixed(3)),
              },
            }
          : t
      );

      await db.transaction('rw', [db.planets, db.tasks, db.settings], async () => {
        await db.planets.bulkPut(scaledPlanets);
        await db.tasks.bulkPut(scaledTasks);
        await db.settings.put({ key: 'v1_1_scale_migrated', value: true });
      });

      planets = scaledPlanets;
      tasks = scaledTasks;
    } else {
      await db.settings.put({ key: 'v1_1_scale_migrated', value: true });
    }
  }
  return {
    galaxies,
    planets,
    tasks,
    taskEvents,
    wormholes,
    routes,
    attentionRefs,
    settings: {
      aiEnabled: typeof map.get('aiEnabled') === 'boolean' ? (map.get('aiEnabled') as boolean) : true,
      reducedMotion: typeof map.get('reducedMotion') === 'boolean' ? (map.get('reducedMotion') as boolean) : false,
      showLabels: typeof map.get('showLabels') === 'boolean' ? (map.get('showLabels') as boolean) : true,
      showOrbits: typeof map.get('showOrbits') === 'boolean' ? (map.get('showOrbits') as boolean) : false,
      rejectedTitles: Array.isArray(map.get('rejectedTitles')) ? (map.get('rejectedTitles') as string[]) : [],
      lastSelection:
        (map.get('lastSelection') as BootstrappedData['settings']['lastSelection']) ??
        (planets[0] ? { type: 'planet', id: planets[0].id } : null),
    },
  };
}

export const universeRepo = {
  saveGalaxy: (galaxy: Galaxy) => runPersist(async () => { await db.galaxies.put(galaxy); }),

  deleteGalaxy: (galaxyId: ID, affectedPlanets: Planet[]) =>
    runPersist(async () => {
      await db.transaction('rw', [db.galaxies, db.planets], async () => {
        await db.galaxies.delete(galaxyId);
        if (affectedPlanets.length > 0) await db.planets.bulkPut(affectedPlanets);
      });
    }),

  savePlanet: (planet: Planet) => runPersist(async () => { await db.planets.put(planet); }),

  deletePlanetWithTasks: (planetId: ID, updatedTasks: Task[], deletedTaskIds: ID[]) =>
    runPersist(async () => {
      await db.transaction('rw', [db.planets, db.tasks], async () => {
        await db.planets.delete(planetId);
        if (updatedTasks.length > 0) await db.tasks.bulkPut(updatedTasks);
        if (deletedTaskIds.length > 0) await db.tasks.bulkDelete(deletedTaskIds);
      });
    }),

  saveTask: (task: Task, event?: TaskEvent) =>
    runPersist(async () => {
      await db.transaction('rw', [db.tasks, db.taskEvents], async () => {
        await db.tasks.put(task);
        if (event) await db.taskEvents.put(event);
      });
    }),

  saveTasksBulk: (tasks: Task[]) =>
    runPersist(async () => {
      await db.tasks.bulkPut(tasks);
    }),

  deleteTask: (taskId: ID) =>
    runPersist(async () => {
      await db.tasks.delete(taskId);
    }),

  saveWormhole: (w: Wormhole) => runPersist(async () => { await db.wormholes.put(w); }),
  deleteWormhole: (id: ID) => runPersist(async () => { await db.wormholes.delete(id); }),

  saveRoute: (r: Route) => runPersist(async () => { await db.routes.put(r); }),
  deleteRoute: (id: ID) => runPersist(async () => { await db.routes.delete(id); }),

  saveAttentionRef: (ref: AttentionRef) => runPersist(async () => { await db.attentionRefs.put(ref); }),
  deleteAttentionRef: (id: ID) => runPersist(async () => { await db.attentionRefs.delete(id); }),
  clearAttentionRefs: () => runPersist(async () => { await db.attentionRefs.clear(); }),

  saveSetting: (key: string, value: unknown) =>
    runPersist(async () => {
      await db.settings.put({ key, value });
    }),

  /**
   * Clears all user data while preserving `initialized = true` so examples NEVER respawn (A01)
   */
  clearAllUniverse: () =>
    runPersist(async () => {
      await db.transaction(
        'rw',
        [db.galaxies, db.planets, db.tasks, db.taskEvents, db.wormholes, db.routes, db.attentionRefs, db.settings],
        async () => {
          await db.galaxies.clear();
          await db.planets.clear();
          await db.tasks.clear();
          await db.taskEvents.clear();
          await db.wormholes.clear();
          await db.routes.clear();
          await db.attentionRefs.clear();
          await db.settings.put({ key: 'initialized', value: true });
          await db.settings.put({ key: 'rejectedTitles', value: [] });
          await db.settings.put({ key: 'lastSelection', value: null });
        }
      );
    }),
};
