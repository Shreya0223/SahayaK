export interface OptimisticRequestResult<T> {
  data: T | null
  error: string | null
}

/**
 * Applies an optimistic UI change before a server request runs.
 * When the request fails, `rollback` restores the previous state.
 * Callers must keep `rollback` narrow (one record, matched by a token) so a concurrent change to
 * another record is never overwritten.
 */
export async function withOptimistic<T>(options: {
  apply: () => void
  rollback: () => void
  request: () => Promise<OptimisticRequestResult<T>>
}): Promise<{ data: T | null; error: string | null; rolledBack: boolean }> {
  options.apply()
  const outcome = await options.request()
  if (outcome.error) {
    options.rollback()
    return { data: null, error: outcome.error, rolledBack: true }
  }
  return { data: outcome.data, error: null, rolledBack: false }
}
