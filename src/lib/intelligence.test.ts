import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, findDuplicateCandidates, expertCandidatesFor, runAiAnalysis } from '@/data/store'
import { PROBLEMS, USERS } from '@/data/seed'
import { coarsePoint, districtOf } from './geo'
import type { Problem } from '@/data/types'

const rpcMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: rpcMock } }))

const original = useStore.getState()
const admin = USERS.find((u) => u.role === 'admin')!

beforeEach(() => {
  rpcMock.mockReset()
  rpcMock.mockResolvedValue({ data: null, error: null })
})

afterEach(() => {
  useStore.setState({
    currentUser: original.currentUser,
    problems: original.problems,
    matches: original.matches,
    notifications: original.notifications,
    auditLog: original.auditLog,
    toast: original.toast,
  })
})

function fixture(patch: Partial<Problem>): Problem {
  return {
    ...PROBLEMS[0],
    id: 'p_fixture',
    title: 'Post-harvest tomato losses exceed 25 percent — no cold storage nearby',
    description: 'Tomatoes spoil between harvest and market because there is no affordable cold room within thirty kilometres for a farmer group of sixty families.',
    category: 'Post-harvest & Supply Chain',
    location: 'Dhanbad, Jharkhand',
    ...patch,
  }
}

describe('findDuplicateCandidates', () => {
  it('flags a near-identical report with explainable reasons', () => {
    const pool = [
      fixture({ id: 'p_a', reporterId: 'u_farmer2' }),
      fixture({ id: 'p_b', title: 'Unrelated clinic equipment calibration issue', description: 'Nebulizers and BP monitors at six sub-centres stay uncalibrated for weeks.', category: 'Medical Equipment Management', domain: 'health', location: 'Hazaribagh, Jharkhand' }),
    ]
    const hits = findDuplicateCandidates(fixture({}), pool)
    expect(hits[0]?.id).toBe('p_a')
    expect(hits[0]?.similarity).toBeGreaterThanOrEqual(45)
    expect(hits[0]?.reasons?.join(' ')).toMatch(/Same district|Same category|Shared terms/)
    expect(hits.some((h) => h.id === 'p_b')).toBe(false)
  })

  it('ignores candidate reports that were already merged', () => {
    const pool = [fixture({ id: 'p_merged', mergedInto: 'p_primary' })]
    expect(findDuplicateCandidates(fixture({}), pool)).toEqual([])
  })

  it('never removes candidate information from analysis — it is advisory only', () => {
    const draft = {
      title: fixture({}).title,
      description: fixture({}).description,
      domain: 'agri' as const,
      category: 'Post-harvest & Supply Chain',
      location: 'Dhanbad, Jharkhand',
      urgency: 'high' as const,
      peopleAffected: 610,
      existingAttempts: '',
      contact: '',
    }
    const analysis = runAiAnalysis(draft, [fixture({ id: 'p_a' })])
    expect(analysis.duplicates.length).toBeGreaterThan(0)
    expect(analysis.priority).toBeTruthy()
  })
})

describe('expertCandidatesFor', () => {
  it('ranks people with matching expertise and explains why', () => {
    const p = fixture({
      analysis: {
        ...(PROBLEMS[0].analysis ?? {
          domainLabel: 'Agriculture', category: 'Post-harvest & Supply Chain',
          problemType: 'Storage', priority: 'High Priority', priorityReasons: [],
          duplicates: [], knowledgeAreas: ['Post-harvest Technology', 'Cold Chain Design'],
          requiredSkills: ['Post-harvest Technology', 'Cold Chain Design', 'Cost Modeling'],
          disciplines: [], recommendation: '', summary: '', notes: [], at: new Date().toISOString(),
        }),
        requiredSkills: ['Post-harvest Technology', 'Cold Chain Design', 'Cost Modeling'],
        knowledgeAreas: ['Post-harvest Technology', 'Cold Chain Design'],
        category: 'Post-harvest & Supply Chain',
      },
    })
    const candidates = expertCandidatesFor(p, USERS)
    expect(candidates.length).toBeGreaterThan(0)
    const leena = candidates.find((c) => c.user.id === 'u_f5')
    expect(leena).toBeTruthy()
    expect(leena!.reasons.join(' ')).toMatch(/Expertise/)
    expect(candidates[0].score).toBeGreaterThanOrEqual(candidates[candidates.length - 1].score)
  })

  it('excludes the reporter and admins', () => {
    const p = fixture({ reporterId: 'u_f5' })
    const ids = expertCandidatesFor(p, USERS).map((c) => c.user.id)
    expect(ids).not.toContain('u_f5')
    expect(ids).not.toContain('u_admin')
  })
})

describe('coarse geography', () => {
  it('maps a district without precise coordinates', () => {
    const point = coarsePoint('p1', 'Bundu, Ranchi Rural')
    expect(districtOf('Bundu, Ranchi Rural')?.name).toBe('Ranchi')
    expect(point?.district).toBe('Ranchi')
    expect(Math.abs((point?.lat ?? 0) - 23.3441)).toBeLessThanOrEqual(0.031)
    expect(Math.abs((point?.lng ?? 0) - 85.3096)).toBeLessThanOrEqual(0.031)
  })

  it('returns null for locations without a known district', () => {
    expect(districtOf('Somewhere unknown')).toBeNull()
    expect(coarsePoint('p1', 'Somewhere unknown')).toBeNull()
  })
})

describe('mergeProblems (admin only)', () => {
  it('preserves the duplicate tracking ID and reporter identity', async () => {
    useStore.setState({ currentUser: admin, problems: PROBLEMS.map((p) => ({ ...p })) })
    const duplicate = PROBLEMS.find((p) => p.id === 'p8')!
    const result = await useStore.getState().mergeProblems('p2', 'p8')
    expect(result.ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('merge_problem_reports', { p_primary: 'p2', p_duplicate: 'p8', p_note: null })
    const after = useStore.getState().problems
    const primary = after.find((p) => p.id === 'p2')!
    const merged = after.find((p) => p.id === 'p8')!
    expect(merged.mergedInto).toBe('p2')
    expect(primary.trackingId).toBeTruthy()
    expect(primary.mergedReports?.[0]?.reporterId).toBe(duplicate.reporterId)
    expect(primary.mergedReports?.[0]?.problemId).toBe('p8')
  })

  it('refuses non-admin callers', async () => {
    useStore.setState({ currentUser: USERS.find((u) => u.role === 'student')! })
    expect((await useStore.getState().mergeProblems('p2', 'p8')).ok).toBe(false)
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('leaves both reports unchanged when the server rejects a merge', async () => {
    useStore.setState({ currentUser: admin, problems: PROBLEMS.map((p) => ({ ...p })) })
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'only administrators can merge reports' } })
    const result = await useStore.getState().mergeProblems('p2', 'p8')
    expect(result.ok).toBe(false)
    expect(result.message).toBe('only administrators can merge reports')
    const merged = useStore.getState().problems.find((p) => p.id === 'p8')!
    expect(merged.mergedInto).toBeUndefined()
  })
})

describe('expert match review flow', () => {
  it('generates suggestions, requires admin approval, then lets the member express interest', async () => {
    const p2 = PROBLEMS.find((p) => p.id === 'p2')!
    useStore.setState({
      currentUser: admin,
      problems: PROBLEMS.map((p) => (p.id === 'p2' ? { ...p, ai: 'done' as const } : { ...p })),
      matches: [],
    })
    const count = useStore.getState().generateMatches('p2')
    expect(count).toBeGreaterThan(0)
    const suggestion = useStore.getState().matches[0]
    expect(suggestion.status).toBe('suggested')

    // A member cannot express interest before review.
    useStore.setState({ currentUser: USERS.find((u) => u.id === suggestion.userId)! })
    expect((await useStore.getState().expressInterest(suggestion.id)).ok).toBe(false)

    useStore.setState({ currentUser: admin })
    await useStore.getState().approveMatch(suggestion.id)
    expect(useStore.getState().matches.find((m) => m.id === suggestion.id)?.status).toBe('approved')
    expect(rpcMock).toHaveBeenCalledWith('review_expert_match', { p_match: suggestion.id, p_approve: true })

    useStore.setState({ currentUser: USERS.find((u) => u.id === suggestion.userId)! })
    const res = await useStore.getState().expressInterest(suggestion.id, 'I can help with field testing.')
    expect(res.ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('express_match_interest', { p_match: suggestion.id, p_note: 'I can help with field testing.' })
    const final = useStore.getState().matches.find((m) => m.id === suggestion.id)!
    expect(final.status).toBe('interested')
    expect(final.interestNote).toContain('field testing')
    expect(p2.id).toBe('p2')
  })

  it('leaves a suggested match unchanged when the server rejects the review', async () => {
    useStore.setState({
      currentUser: admin,
      problems: PROBLEMS.map((p) => (p.id === 'p2' ? { ...p, ai: 'done' as const } : { ...p })),
      matches: [],
    })
    useStore.getState().generateMatches('p2')
    const suggestion = useStore.getState().matches[0]
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'only administrators can review expert matches' } })
    await useStore.getState().approveMatch(suggestion.id)
    expect(useStore.getState().matches.find((m) => m.id === suggestion.id)?.status).toBe('suggested')
  })
})
