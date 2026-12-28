import { describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { clearUserCache, createQueryClient, profileQueryKey, scopedQueryKey } from './queryClient'

describe('query keys', () => {
  it('scopes every key by user id', () => {
    expect(profileQueryKey('u1')).toEqual(['user', 'u1', 'profile'])
    expect(scopedQueryKey('u1', 'notifications', 'page', '2')).toEqual(['user', 'u1', 'notifications', 'page', '2'])
    expect(profileQueryKey('u1')).not.toEqual(profileQueryKey('u2'))
  })
})

describe('clearUserCache', () => {
  it('removes all user entries on logout but keeps non-user entries', () => {
    const client: QueryClient = createQueryClient()
    client.setQueryData(profileQueryKey('u1'), { name: 'A' })
    client.setQueryData(scopedQueryKey('u2', 'problems'), [1, 2])
    client.setQueryData(['public', 'stats'], { total: 3 })

    clearUserCache(client)

    expect(client.getQueryData(profileQueryKey('u1'))).toBeUndefined()
    expect(client.getQueryData(scopedQueryKey('u2', 'problems'))).toBeUndefined()
    expect(client.getQueryData(['public', 'stats'])).toEqual({ total: 3 })
  })

  it('keeps only the active user on account switch', () => {
    const client = createQueryClient()
    client.setQueryData(profileQueryKey('u1'), { name: 'A' })
    client.setQueryData(profileQueryKey('u2'), { name: 'B' })

    clearUserCache(client, 'u2')

    expect(client.getQueryData(profileQueryKey('u1'))).toBeUndefined()
    expect(client.getQueryData(profileQueryKey('u2'))).toEqual({ name: 'B' })
  })

  it('cancels nothing and does not throw on an empty cache', () => {
    const client = createQueryClient()
    expect(() => clearUserCache(client)).not.toThrow()
    vi.restoreAllMocks()
  })
})
