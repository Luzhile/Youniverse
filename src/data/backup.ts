import { CURRENT_SCHEMA_VERSION, db } from './db';
import { Galaxy, Planet, Task, TaskEvent, UniverseBackupPayload } from './types';

const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10MB guard (PRD §16)

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: UniverseBackupPayload;
  summary?: {
    galaxies: number;
    planets: number;
    tasks: number;
    taskEvents: number;
    exportedAt: string;
  };
}

/**
 * Exports full local universe to JSON (PRD §16 & A13).
 * Explicitly excludes API keys and ephemeral animation/particle state.
 */
export async function exportUniverseBackup(): Promise<UniverseBackupPayload> {
  const [galaxies, planets, tasks, taskEvents, wormholes, routes, attentionRefs, settingRows] = await Promise.all([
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

  return {
    app: 'Youniverse',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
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
    },
  };
}

/**
 * Strictly validates backup JSON before touching IndexedDB (PRD §16 & A13).
 */
export function validateBackupJson(rawText: string): BackupValidationResult {
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { valid: false, error: '备份文件超过 10MB 限制，已拒绝导入。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'JSON 语法无效，无法解析备份文件。' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: '备份根结构无效。' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'Youniverse') {
    return { valid: false, error: '非 Youniverse 备份文件（缺少 app="Youniverse" 标识）。' };
  }
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > CURRENT_SCHEMA_VERSION) {
    return { valid: false, error: `不支持的 schemaVersion: ${String(obj.schemaVersion)}` };
  }
  if (
    !Array.isArray(obj.galaxies) ||
    !Array.isArray(obj.planets) ||
    !Array.isArray(obj.tasks) ||
    !Array.isArray(obj.taskEvents)
  ) {
    return { valid: false, error: '缺少 galaxies / planets / tasks / taskEvents 数组。' };
  }

  const galaxies = obj.galaxies as Galaxy[];
  const planets = obj.planets as Planet[];
  const tasks = obj.tasks as Task[];
  const taskEvents = obj.taskEvents as TaskEvent[];

  const galaxyIds = new Set<string>();
  for (const g of galaxies) {
    if (!g || typeof g.id !== 'string' || typeof g.name !== 'string') {
      return { valid: false, error: '存在无效的星系记录（缺少 id 或 name）。' };
    }
    galaxyIds.add(g.id);
  }

  const planetIds = new Set<string>();
  for (const p of planets) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      typeof p.name !== 'string' ||
      !Array.isArray(p.position) ||
      p.position.length !== 3 ||
      !p.appearance ||
      typeof p.appearance.seed !== 'number'
    ) {
      return { valid: false, error: `存在无效的行星记录：${String(p?.id ?? 'unknown')}` };
    }
    if (p.galaxyId !== null && !galaxyIds.has(p.galaxyId)) {
      return { valid: false, error: `行星「${p.name}」引用了不存在的星系 ID：${p.galaxyId}` };
    }
    planetIds.add(p.id);
  }

  for (const t of tasks) {
    if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') {
      return { valid: false, error: '存在无效的任务记录（缺少 id 或 title）。' };
    }
    if (t.planetId !== null && !planetIds.has(t.planetId)) {
      return { valid: false, error: `任务「${t.title}」引用了不存在的行星 ID：${t.planetId}` };
    }
  }

  const payload = obj as unknown as UniverseBackupPayload;
  return {
    valid: true,
    payload,
    summary: {
      galaxies: galaxies.length,
      planets: planets.length,
      tasks: tasks.length,
      taskEvents: taskEvents.length,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '未知时间',
    },
  };
}

/**
 * Atomically replaces IndexedDB tables with validated backup payload (A13)
 */
export async function applyUniverseBackup(payload: UniverseBackupPayload): Promise<void> {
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

      if (payload.galaxies.length > 0) await db.galaxies.bulkPut(payload.galaxies);
      if (payload.planets.length > 0) await db.planets.bulkPut(payload.planets);
      if (payload.tasks.length > 0) await db.tasks.bulkPut(payload.tasks);
      if (payload.taskEvents.length > 0) await db.taskEvents.bulkPut(payload.taskEvents);
      if (payload.wormholes && payload.wormholes.length > 0) await db.wormholes.bulkPut(payload.wormholes);
      if (payload.routes && payload.routes.length > 0) await db.routes.bulkPut(payload.routes);
      if (payload.attentionRefs && payload.attentionRefs.length > 0)
        await db.attentionRefs.bulkPut(payload.attentionRefs);

      await db.settings.bulkPut([
        { key: 'initialized', value: true },
        { key: 'schema_version', value: CURRENT_SCHEMA_VERSION },
        { key: 'aiEnabled', value: payload.settings?.aiEnabled ?? true },
        { key: 'reducedMotion', value: payload.settings?.reducedMotion ?? false },
        { key: 'showLabels', value: payload.settings?.showLabels ?? true },
        { key: 'showOrbits', value: payload.settings?.showOrbits ?? false },
        { key: 'rejectedTitles', value: payload.settings?.rejectedTitles ?? [] },
        {
          key: 'lastSelection',
          value: payload.planets[0] ? { type: 'planet', id: payload.planets[0].id } : null,
        },
      ]);
    }
  );
}
