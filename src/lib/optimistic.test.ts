import { describe, expect, it } from 'vitest'
import { withOptimistic } from './optimistic'

describe('withOptimistic', () => {
  it('applies immediately and keeps the change on success', async () => {
    let state = 'pending'
    const outcome = await withOptimistic({
      apply: () => { state = 'interested' },
      rollback: () => { state = 'pending' },
      request: async () => ({ data: 'ok', error: null }),
    })
    expect(state).toBe('interested')
    expect(outcome).toEqual({ data: 'ok', error: null, rolledBack: false })
  })

  it('rolls back when the server returns an error', async () => {
    let state = 'pending'
    const outcome = await withOptimistic({
      apply: () => { state = 'interested' },
      rollback: () => { state = 'pending' },
      request: async () => ({ data: null, error: 'not allowed' }),
    })
    expect(state).toBe('pending')
    expect(outcome).toEqual({ data: null, error: 'not allowed', rolledBack: true })
  })
})
