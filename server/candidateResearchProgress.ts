/** Evidence retrieval health is separate from the status of the underlying diligence check. */
export type ResearchReadState = 'ready' | 'waiting_for_retry' | 'not_queued' | 'manual' | 'unknown';
export function researchTaskState(taskKey: string, work: {eligible?: boolean|null; worker?: string|null} | null | undefined, sectionAvailable = true): ResearchReadState {
  if (taskKey === 'financial_inputs') return 'manual';
  if (!sectionAvailable) return 'unknown';
  if (!work?.worker) return 'not_queued';
  if (work.eligible === true) return 'ready';
  if (work.eligible === false) return 'waiting_for_retry';
  return 'unknown';
}

/** Preserve usable sections while distinguishing failed reads from empty data. */
export async function readCandidateSections<T extends Record<string, () => Promise<any[]>>>(reads: T) {
  const entries = await Promise.all(Object.entries(reads).map(async ([key, read]) => {
    try { return {key, rows: await read(), failed: false}; }
    catch { return {key, rows: [], failed: true}; }
  }));
  return {
    rows: Object.fromEntries(entries.map(({key, rows}) => [key, rows])) as Record<keyof T, any[]>,
    unavailableSections: entries.filter(e => e.failed).map(e => e.key),
  };
}
