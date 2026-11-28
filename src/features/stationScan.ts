import { Planet, Task } from '../data/types';

export interface ScanFinding {
  id: string;
  taskId: string;
  taskTitle: string;
  planetName: string;
  category: 'due' | 'periodic' | 'untouched' | 'comet' | 'deferred';
  reason: string;
  priority: number;
}

/**
 * Space Station Global Memory Rule Scanner (PRD §9 & A11):
 * Pure deterministic local computation (works 100% offline and when AI is OFF).
 * Labels every finding with source & reason; never claims long-untouched equals forgotten.
 */
export function runStationRuleScan(planets: Planet[], tasks: Task[], now: Date = new Date()): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const planetMap = new Map(planets.map((p) => [p.id, p.name]));
  const nowMs = now.getTime();
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  for (const t of tasks) {
    if (t.placement === 'archive' || t.status === 'completed') continue;
    const pName = t.planetId ? planetMap.get(t.planetId) ?? '未知行星' : '游离深空';

    // 1. Due date approaching or overdue
    if (t.dueAt) {
      const dueMs = new Date(t.dueAt).getTime();
      if (!Number.isNaN(dueMs)) {
        const diffDays = Math.ceil((dueMs - nowMs) / (24 * 60 * 60 * 1000));
        if (diffDays <= 2) {
          findings.push({
            id: `scan-due-${t.id}`,
            taskId: t.id,
            taskTitle: t.title,
            planetName: pName,
            category: 'due',
            reason: diffDays < 0 ? `已过截止日 ${Math.abs(diffDays)} 天` : diffDays === 0 ? '今日截止' : `${diffDays} 天内截止`,
            priority: 100,
          });
          continue;
        }
      }
    }

    // 2. Active periodic satellites ready for current cycle
    if (t.kind === 'periodic' && t.status === 'active' && t.placement === 'satellite' && !t.repeat?.paused) {
      findings.push({
        id: `scan-per-${t.id}`,
        taskId: t.id,
        taskTitle: t.title,
        planetName: pName,
        category: 'periodic',
        reason: '周期已激活，处于当前待处理窗口',
        priority: 80,
      });
      continue;
    }

    // 3. Unassigned comets waiting for gravity capture
    if (t.placement === 'comet') {
      findings.push({
        id: `scan-comet-${t.id}`,
        taskId: t.id,
        taskTitle: t.title,
        planetName: '游离彗星',
        category: 'comet',
        reason: '尚未归属任何行星情境',
        priority: 65,
      });
      continue;
    }

    // 4. Black Hole deferred tasks
    if (t.placement === 'blackhole' || t.status === 'deferred') {
      findings.push({
        id: `scan-bh-${t.id}`,
        taskId: t.id,
        taskTitle: t.title,
        planetName: pName,
        category: 'deferred',
        reason: '当前搁置在黑洞中，可随时恢复',
        priority: 40,
      });
      continue;
    }

    // 5. Long-untouched active tasks (explicitly framed as unvisited, NOT forgotten)
    const updatedMs = new Date(t.updatedAt).getTime();
    if (!Number.isNaN(updatedMs) && nowMs - updatedMs > threeDaysMs) {
      const days = Math.floor((nowMs - updatedMs) / (24 * 60 * 60 * 1000));
      findings.push({
        id: `scan-stale-${t.id}`,
        taskId: t.id,
        taskTitle: t.title,
        planetName: pName,
        category: 'untouched',
        reason: `已 ${days} 天未访问（来自「${pName}」）`,
        priority: 55,
      });
    }
  }

  findings.sort((a, b) => b.priority - a.priority);
  return findings;
}
