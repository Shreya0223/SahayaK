import { QueryClient } from '@tanstack/react-query'

/** Root key for every user-scoped cache entry. Never share entries across users. */
export const USER_KEY_ROOT = 'user'

/** Profile data changes rarely; keep it fresh in the background but not on every render. */
export const PROFILE_STALE_MS = 5 * 60_000
export const PROFILE_GC_MS = 15 * 60_000

/** Defaults for list/aggregate data that does not contain personal health details. */
export const DEFAULT_STALE_MS = 30_000
export const DEFAULT_GC_MS = 5 * 60_000

/** Cache key for one user's profile. The user id is always part of the key. */
export function profileQueryKey(userId: string) {
  return [USER_KEY_ROOT, userId, 'profile'] as const
}

/** Build any user-scoped cache key so private data can never be read from another account. */
export function scopedQueryKey(userId: string, ...parts: string[]) {
  return [USER_KEY_ROOT, userId, ...parts] as const
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_MS,
        gcTime: DEFAULT_GC_MS,
        retry: 1,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
      mutations: {
        retry: 0,
        gcTime: 0,
      },
    },
  })
}

/**
 * Drop user-scoped caches on logout or account switch.
 * When `keepUserId` is set, only the active user's entries stay; every other user's entries are removed.
 */
export function clearUserCache(client: QueryClient, keepUserId?: string) {
  client.removeQueries({
    predicate: (query) => {
      const [root, userId] = query.queryKey
      if (root !== USER_KEY_ROOT) return false
      return keepUserId ? userId !== keepUserId : true
    },
  })
}
