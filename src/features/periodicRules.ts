import { RepeatRule, Task } from '../data/types';

/**
 * Compute next due ISO timestamp from a base date and RepeatRule (PRD §6.2 & A05)
 */
export function advanceDate(baseIso: string, interval: number, unit: RepeatRule['unit']): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  if (unit === 'day') d.setDate(d.getDate() + interval);
  else if (unit === 'week') d.setDate(d.getDate() + interval * 7);
  else if (unit === 'month') d.setMonth(d.getMonth() + interval);
  return d.toISOString();
}

/**
 * Computes the nextDueAt when completing or skipping a periodic satellite:
 * - after_completion: now + interval
 * - fixed: advance from scheduled nextDueAt until strictly in the future
 *   (coalesces missed fixed occurrences into one upcoming slot, PRD §6.2)
 */
export function computeNextOccurrence(rule: RepeatRule, referenceNow: Date = new Date()): string {
  const nowIso = referenceNow.toISOString();
  if (rule.mode === 'after_completion') {
    return advanceDate(nowIso, rule.interval, rule.unit);
  }
  let candidate = rule.nextDueAt || nowIso;
  let guard = 0;
  while (new Date(candidate).getTime() <= referenceNow.getTime() && guard < 500) {
    candidate = advanceDate(candidate, rule.interval, rule.unit);
    guard++;
  }
  return candidate;
}

/**
 * Checks all dormant periodic tasks against `referenceNow` and returns
 * tasks that should reactivate into `active` (PRD §6.2 & A05).
 * Fixed-cycle missed occurrences coalesce into a single active instance.
 */
export function evaluatePeriodicActivations(
  tasks: Task[],
  referenceNow: Date = new Date()
): { updatedTasks: Task[]; reactivatedIds: string[] } {
  const nowMs = referenceNow.getTime();
  const reactivatedIds: string[] = [];

  const updatedTasks = tasks.map((task) => {
    if (
      task.kind !== 'periodic' ||
      task.placement !== 'satellite' ||
      task.status !== 'dormant' ||
      !task.repeat ||
      task.repeat.paused
    ) {
      return task;
    }

    const dueMs = new Date(task.repeat.nextDueAt).getTime();
    if (!Number.isNaN(dueMs) && nowMs >= dueMs) {
      reactivatedIds.push(task.id);
      return {
        ...task,
        status: 'active' as const,
        updatedAt: referenceNow.toISOString(),
      };
    }
    return task;
  });

  return { updatedTasks, reactivatedIds };
}
