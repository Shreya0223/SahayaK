import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SLA, deadlinesFor, useStore, verificationStateFor,
} from '@/data/store'
import { PROBLEMS, PROJECTS, USERS } from '@/data/seed'
import { speechErrorMessage, speechSupported } from './speech'
import type { Problem } from '@/data/types'

const rpcMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: rpcMock } }))

const original = useStore.getState()
const admin = USERS.find((u) => u.role === 'admin')!
const citizen = USERS.find((u) => u.id === 'u_farmer3')!

beforeEach(() => {
  rpcMock.mockReset()
  rpcMock.mockResolvedValue({ data: null, error: null })
})

afterEach(() => {
  useStore.setState({
    currentUser: original.currentUser,
    problems: original.problems,
    projects: original.projects,
    matches: original.matches,
    verifications: original.verifications,
    escalations: original.escalations,
    sla: original.sla,
    notifications: original.notifications,
    auditLog: original.auditLog,
    toast: original.toast,
  })
})

const solvedProject = PROJECTS.find((p) => p.id === 'prj4')!

function staleProblem(patch: Partial<Problem> = {}): Problem {
  const base = PROBLEMS[0]
  const twentyDaysAgo = new Date(Date.now() - 20 * 86400000).toISOString()
  return {
    ...base,
    id: 'p_stale',
    title: 'Drinking water pump outage unresolved in village',
    description: 'The community water pump has been broken for weeks and no repair has been scheduled.',
    status: 'Under Review',
    urgency: 'critical',
    createdAtISO: twentyDaysAgo,
    ...patch,
  }
}

describe('community verification', () => {
  it('requires evidence before an admin can approve', async () => {
    useStore.setState({ currentUser: citizen, verifications: [] })
    const submitted = useStore.getState().submitVerification({
      projectId: solvedProject.id,
      rating: 5,
      answers: { implemented: 'Yes', solvesProblem: 'Yes', easyToUse: 'Yes' },
      comment: 'We used the weekly alerts for two months and spoilage dropped sharply.',
      evidence: [],
    })
    expect(submitted.ok).toBe(true)
    const id = submitted.id!
    expect(useStore.getState().verifications[0].status).toBe('pending')
    expect(verificationStateFor(solvedProject.problemId, useStore.getState().verifications, true)).toBe('Awaiting Verification')

    useStore.setState({ currentUser: admin })
    const denied = await useStore.getState().reviewVerification(id, 'approved')
    expect(denied.ok).toBe(false)
    expect(denied.message).toMatch(/evidence/i)
    expect(useStore.getState().verifications[0].status).toBe('pending')
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('approves with evidence and records a transparent history entry', async () => {
    useStore.setState({ currentUser: citizen, verifications: [] })
    const submitted = useStore.getState().submitVerification({
      projectId: solvedProject.id,
      rating: 4,
      answers: { implemented: 'Yes', solvesProblem: 'Partly', easyToUse: 'Yes' },
      comment: 'Works well for our orchard group; the Hindi message needs simpler wording.',
      evidence: [{ id: 'ev1', name: 'field-photo.jpg', kind: 'image', size: 120000 }],
    })
    expect(submitted.ok).toBe(true)
    useStore.setState({ currentUser: admin })
    const approved = await useStore.getState().reviewVerification(submitted.id!, 'approved', 'Checked the field photo and cross-checked with the reporter.')
    expect(approved.ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('review_solution_verification', {
      p_verification: submitted.id, p_approve: true, p_note: 'Checked the field photo and cross-checked with the reporter.',
    })
    const row = useStore.getState().verifications[0]
    expect(row.status).toBe('approved')
    expect(row.reviewedBy).toBe(admin.name)
    expect(verificationStateFor(solvedProject.problemId, useStore.getState().verifications, true)).toBe('Community Verified')
  })

  it('rejects duplicate verification by the same citizen', () => {
    useStore.setState({ currentUser: citizen, verifications: [] })
    const input = {
      projectId: solvedProject.id, rating: 4,
      answers: { implemented: 'Yes' as const, solvesProblem: 'Yes' as const, easyToUse: 'Yes' as const },
      comment: 'Used it in the field for three weeks with the farmer group.',
      evidence: [{ id: 'ev1', name: 'photo.jpg', kind: 'image', size: 1000 }],
    }
    expect(useStore.getState().submitVerification(input).ok).toBe(true)
    expect(useStore.getState().submitVerification(input).ok).toBe(false)
  })

  it('cannot approve a solution the citizen says is not implemented', async () => {
    useStore.setState({ currentUser: citizen, verifications: [] })
    const submitted = useStore.getState().submitVerification({
      projectId: solvedProject.id, rating: 3,
      answers: { implemented: 'No', solvesProblem: 'Partly', easyToUse: 'Partly' },
      comment: 'The team has not yet installed the unit in our village, so we could not use it.',
      evidence: [{ id: 'ev1', name: 'note.pdf', kind: 'doc', size: 1000 }],
    })
    useStore.setState({ currentUser: admin })
    const res = await useStore.getState().reviewVerification(submitted.id!, 'approved')
    expect(res.ok).toBe(false)
    expect(res.message).toMatch(/not implemented/i)
  })
})

describe('escalation deadlines', () => {
  it('computes response and resolution deadlines from the configured policy', () => {
    const p = staleProblem({ createdAtISO: '2026-11-01T00:00:00.000Z', urgency: 'high' })
    const d = deadlinesFor(p, DEFAULT_SLA)
    expect(d.responseDue.toISOString()).toBe('2026-11-03T00:00:00.000Z')
    expect(d.resolutionDue.toISOString()).toBe('2026-11-06T00:00:00.000Z')
  })

  it('raises an overdue escalation once, then supports reassignment and resolution', async () => {
    useStore.setState({
      currentUser: admin,
      problems: [staleProblem()],
      escalations: [],
      notifications: [],
    })
    const created = await useStore.getState().refreshEscalations()
    expect(created).toBe(1)
    expect(rpcMock).toHaveBeenCalledWith('refresh_escalations', {})
    const esc = useStore.getState().escalations[0]
    expect(esc.status).toBe('open')
    expect(esc.level).toBe(2)
    expect(esc.history[0].action).toMatch(/raised/i)
    expect(useStore.getState().escalations.length).toBe(1)
    // A second scan must not duplicate the open escalation.
    expect(await useStore.getState().refreshEscalations()).toBe(0)

    await useStore.getState().acknowledgeEscalation(esc.id)
    expect(useStore.getState().escalations[0].status).toBe('acknowledged')
    expect(rpcMock).toHaveBeenCalledWith('acknowledge_escalation', { p_escalation: esc.id })

    const faculty = USERS.find((u) => u.role === 'faculty')!
    await useStore.getState().reassignEscalation(esc.id, faculty.id, 'District engineer to inspect the pump.')
    const reassigned = useStore.getState().escalations[0]
    expect(reassigned.assignedTo).toBe(faculty.id)
    expect(reassigned.history.some((h) => /Reassigned/i.test(h.action))).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('reassign_escalation', {
      p_escalation: esc.id, p_user: faculty.id, p_note: 'District engineer to inspect the pump.',
    })

    await useStore.getState().resolveEscalation(esc.id, 'Pump repaired and water supply restored.')
    const resolved = useStore.getState().escalations[0]
    expect(rpcMock).toHaveBeenCalledWith('resolve_escalation', {
      p_escalation: esc.id, p_note: 'Pump repaired and water supply restored.',
    })
    expect(resolved.status).toBe('resolved')
    expect(resolved.resolutionNote).toMatch(/repaired/i)
    expect(resolved.history.some((h) => /resolved/i.test(h.action))).toBe(true)
  })

  it('refuses escalation scans for non-admins', async () => {
    useStore.setState({ currentUser: citizen, problems: [staleProblem()], escalations: [] })
    expect(await useStore.getState().refreshEscalations()).toBe(0)
    expect(useStore.getState().escalations).toEqual([])
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('keeps an escalation open when the server rejects an acknowledgement', async () => {
    useStore.setState({ currentUser: admin, problems: [staleProblem()], escalations: [], notifications: [] })
    await useStore.getState().refreshEscalations()
    const esc = useStore.getState().escalations[0]
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } })
    await useStore.getState().acknowledgeEscalation(esc.id)
    const after = useStore.getState().escalations[0]
    expect(after.status).toBe('open')
    expect(after.history).toHaveLength(esc.history.length)
  })
})

describe('voice input helpers', () => {
  it('explains permission, microphone and language failures with a text fallback', () => {
    expect(speechErrorMessage('not-allowed')).toMatch(/permission/i)
    expect(speechErrorMessage('not-allowed')).toMatch(/type/i)
    expect(speechErrorMessage('audio-capture')).toMatch(/microphone/i)
    expect(speechErrorMessage('language-not-supported')).toMatch(/English/i)
    expect(speechErrorMessage('no-speech')).toMatch(/try again|type/i)
  })

  it('reports unsupported browsers instead of throwing', () => {
    expect(typeof speechSupported()).toBe('boolean')
    expect(speechSupported()).toBe(false) // jsdom has no SpeechRecognition
  })
})
