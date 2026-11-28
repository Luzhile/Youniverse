import { ID, Planet, SuggestionKind, Task } from '../data/types';

/**
 * PRD §7 structured AI suggestion output schema
 */
export interface RawAISuggestion {
  kind: SuggestionKind;
  title: string;
  cue: string;
  reason: string;
  sourceTaskIds: ID[];
  targetPlanetId: ID;
}

export interface AIResponsePayload {
  suggestions: RawAISuggestion[];
}

export interface AIRequestContext {
  planet: Planet;
  focusTask?: Task;
  allPlanets: Planet[];
  allTasks: Task[];
  rejectedTitles: string[];
  maxCount?: number;
}

export interface AIProviderConfig {
  mode: 'heuristic' | 'custom_endpoint';
  endpointUrl: string;
  modelName: string;
  /** Stored only in memory/session by user choice; never hardcoded (PRD §7 & §16) */
  apiKey: string;
}

/**
 * Replaceable AIProvider interface (PRD §7)
 */
export interface AIProvider {
  readonly id: string;
  readonly label: string;
  generateSuggestions(ctx: AIRequestContext, signal?: AbortSignal): Promise<AIResponsePayload>;
}

const VALID_KINDS: SuggestionKind[] = ['cue', 'new_task', 'existing_task', 'link'];

/**
 * Strict validation & deduplication of AI output (PRD §7 & A09):
 * - Rejects malformed kinds, empty titles, invalid planet/task IDs
 * - Deduplicates against existing task titles and previously rejected cues
 */
export function validateAndSanitizeSuggestions(
  raw: AIResponsePayload,
  ctx: AIRequestContext
): RawAISuggestion[] {
  if (!raw || !Array.isArray(raw.suggestions)) return [];

  const validPlanetIds = new Set(ctx.allPlanets.map((p) => p.id));
  const validTaskIds = new Set(ctx.allTasks.map((t) => t.id));
  const existingTitles = new Set(ctx.allTasks.map((t) => t.title.trim().toLowerCase()));
  const rejectedSet = new Set(ctx.rejectedTitles.map((t) => t.trim().toLowerCase()));
  const seen = new Set<string>();

  const out: RawAISuggestion[] = [];
  for (const item of raw.suggestions) {
    if (!item || typeof item !== 'object') continue;
    if (!VALID_KINDS.includes(item.kind)) continue;

    const title = String(item.title ?? '').trim().slice(0, 64);
    const cue = String(item.cue ?? '').trim().slice(0, 120);
    const reason = String(item.reason ?? '').trim().slice(0, 140);
    if (!title || !cue) continue;

    if (!validPlanetIds.has(item.targetPlanetId)) continue;

    const normTitle = title.toLowerCase();
    if (seen.has(normTitle) || rejectedSet.has(normTitle)) continue;
    if (item.kind !== 'existing_task' && item.kind !== 'link' && existingTitles.has(normTitle)) continue;

    // Filter out hallucinated task IDs
    const cleanSourceIds = Array.isArray(item.sourceTaskIds)
      ? item.sourceTaskIds.filter((id) => validTaskIds.has(id))
      : [];

    seen.add(normTitle);
    out.push({
      kind: item.kind,
      title,
      cue,
      reason: reason || '情境联想线索',
      sourceTaskIds: cleanSourceIds,
      targetPlanetId: item.targetPlanetId,
    });

    if (out.length >= (ctx.maxCount ?? 4)) break;
  }

  return out;
}
