import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '@/data/store'
import { PROBLEMS, PROJECTS, USERS } from '@/data/seed'
import { assessFeasibility } from './feasibility'
import type { FeasibilityInput } from '@/data/types'

const rpcMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: rpcMock } }))

const original = useStore.getState()
const admin = USERS.find((u) => u.role === 'admin')!
const faculty = USERS.find((u) => u.role === 'faculty')!
const industry = USERS.find((u) => u.role === 'industry')!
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
    communities: original.communities,
    applications: [],
    emergencyOffers: [],
    emergencyAssignments: [],
    feasibilityReports: original.feasibilityReports,
    notifications: original.notifications,
    auditLog: original.auditLog,
    toast: original.toast,
  })
})

const baseInput: FeasibilityInput = {
  solutionTitle: 'Solar-powered cold storage for tomato farmers',
  summary: 'A shared 5-tonne cold room run on solar power, booked by farmers through a simple WhatsApp flow and maintained by the FPO.',
  estimatedCost: 450_000,
  teamSize: 4,
  months: 6,
  technicalReadiness: 'prototype',
  resources: ['FPO warehouse', 'Field sites'],
  skills: ['Solar installation', 'Agronomy'],
  expectedReach: 900,
  risks: ['Monsoon flooding at the site'],
}

describe('feasibility assessment', () => {
  it('produces an explainable, deterministic score with advisory recommendations', () => {
    const a = assessFeasibility(baseInput)
    const b = assessFeasibility(baseInput)
    expect(a).toEqual(b)
    expect(a.overall).toBeGreaterThan(0)
    expect(a.overall).toBeLessThanOrEqual(100)
    expect(Object.values(a.scores).every((v) => v >= 0 && v <= 100)).toBe(true)
    expect(a.recommendations.join(' ')).toMatch(/advisory/i)
    expect(a.riskNotes[0]).toMatch(/Monsoon/i)
  })

  it('scores an expensive, risky, research-stage proposal lower', () => {
    const lean = assessFeasibility(baseInput)
    const heavy = assessFeasibility({
      ...baseInput,
      estimatedCost: 50_000_000,
      months: 36,
      technicalReadiness: 'research',
      teamSize: 1,
      resources: [],
      skills: [],
      risks: ['Unproven sensor accuracy', 'Patient privacy compliance', 'Monsoon damage'],
      expectedReach: 50,
    })
    expect(heavy.overall).toBeLessThan(lean.overall)
    expect(heavy.scores.cost).toBeLessThan(lean.scores.cost)
    expect(heavy.scores.risk).toBeLessThan(lean.scores.risk)
    expect(heavy.recommendations.join(' ')).toMatch(/technical spike|Phase the budget/i)
  })

  it('lets the team generate a report but blocks self-review', async () => {
    const project = PROJECTS[0]
    const member = USERS.find((u) => u.id === project.team[0])!
    useStore.setState({ currentUser: member, feasibilityReports: [] })
    const saved = useStore.getState().saveFeasibility(project.id, baseInput)
    expect(saved.ok).toBe(true)
    const report = useStore.getState().feasibilityReports[0]
    expect(report.overall).toBeGreaterThan(0)
    expect(report.reviews).toHaveLength(0)

    expect((await useStore.getState().reviewFeasibility(report.id, 'endorsed', 'Looks reasonable.')).ok).toBe(false)

    useStore.setState({ currentUser: faculty })
    expect((await useStore.getState().reviewFeasibility(report.id, 'endorsed', '')).ok).toBe(false)
    expect(rpcMock).not.toHaveBeenCalled()
    const reviewed = await useStore.getState().reviewFeasibility(report.id, 'concerns', 'Confirm the cold-room maintenance contract before funding.')
    expect(reviewed.ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('review_feasibility', {
      p_report: report.id, p_decision: 'concerns', p_note: 'Confirm the cold-room maintenance contract before funding.',
    })
    expect(useStore.getState().feasibilityReports[0].reviews[0].decision).toBe('concerns')
  })

  it('rejects assessments from people outside the project', () => {
    useStore.setState({ currentUser: citizen })
    const res = useStore.getState().saveFeasibility(PROJECTS[0].id, baseInput)
    expect(res.ok).toBe(false)
    expect(res.message).toMatch(/only the project team/i)
  })
})

describe('innovation marketplace applications', () => {
  const challenge = PROBLEMS.find((p) => p.status === 'Matched' && !p.hiddenFromDiscover && !p.emergency)!

  it('validates, submits and prevents duplicate active applications', () => {
    useStore.setState({ currentUser: industry, applications: [] })
    expect(useStore.getState().applyToChallenge({
      problemId: challenge.id, kind: 'interest', message: 'too short',
    }).ok).toBe(false)

    const ok = useStore.getState().applyToChallenge({
      problemId: challenge.id, kind: 'proposal', orgName: 'Bharat Labs',
      message: 'We can build and field-test the storage controller with two local partners.',
      proposalTitle: 'Solar controller pilot', proposalSummary: 'A pilot controller with remote monitoring, built with the FPO and tested for one season.', budget: '₹4 lakh', timeline: '6 months',
    })
    expect(ok.ok).toBe(true)
    expect(useStore.getState().applications[0].status).toBe('pending')
    expect(useStore.getState().applications[0].orgName).toBe('Bharat Labs')

    expect(useStore.getState().applyToChallenge({
      problemId: challenge.id, kind: 'interest', message: 'Another application that should be rejected as a duplicate.',
    }).ok).toBe(false)
  })

  it('restricts decisions to admins and notifies the applicant', async () => {
    useStore.setState({ currentUser: industry, applications: [] })
    const id = useStore.getState().applyToChallenge({
      problemId: challenge.id, kind: 'collaboration', message: 'We would like to co-design the distribution with a local NGO.',
    }).id!

    expect((await useStore.getState().decideApplication(id, 'accepted')).ok).toBe(false)
    useStore.setState({ currentUser: admin })
    expect((await useStore.getState().decideApplication(id, 'declined')).ok).toBe(false)
    expect((await useStore.getState().decideApplication(id, 'declined', 'Out of scope for this district.')).ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('decide_marketplace_application', {
      p_application: id, p_decision: 'declined', p_note: 'Out of scope for this district.',
    })
    const app = useStore.getState().applications[0]
    expect(app.status).toBe('declined')
    expect(app.adminNote).toMatch(/Out of scope/)
    expect(useStore.getState().notifications.some((n) => n.userId === industry.id)).toBe(true)
  })

  it('lets only the applicant withdraw a pending request', () => {
    useStore.setState({ currentUser: industry, applications: [] })
    const id = useStore.getState().applyToChallenge({
      problemId: challenge.id, kind: 'interest', message: 'Our students can map the supply chain as a capstone project.',
    }).id!
    useStore.setState({ currentUser: citizen })
    useStore.getState().withdrawApplication(id)
    expect(useStore.getState().applications[0].status).toBe('pending')
    useStore.setState({ currentUser: industry })
    useStore.getState().withdrawApplication(id)
    expect(useStore.getState().applications[0].status).toBe('withdrawn')
  })
})

describe('disaster response mode', () => {
  function reportEmergency() {
    useStore.setState({ currentUser: citizen })
    return useStore.getState().addProblem({
      title: 'Flood water entered homes in Bundu, families need shelter',
      description: 'Thirty families are stranded near the school after the river crossed the road; drinking water and dry food are needed tonight.',
      domain: 'health',
      location: 'Bundu, Ranchi',
      urgency: 'critical',
      peopleAffected: 120,
      existingAttempts: 'Neighbours moved people to the panchayat school.',
      contact: '9876543210',
      emergency: {
        hazard: 'flood', severity: 'critical', peopleAtRisk: 120,
        needs: ['Shelter', 'Drinking water'], status: 'reported',
        safePoint: 'Panchayat school, Bundu', updatedAt: new Date().toISOString(),
      },
    })
  }

  it('stores a high-priority emergency with a coarse district location', () => {
    const p = reportEmergency()
    expect(p.emergency?.hazard).toBe('flood')
    expect(p.emergency?.status).toBe('reported')
    expect(p.category).toBe('Disaster response')
    expect(p.urgency).toBe('critical')
    expect(p.location).not.toMatch(/\d{6}/)
  })

  it('restricts status changes to the reporter, an assigned responder or an admin', async () => {
    const p = reportEmergency()
    useStore.setState({ currentUser: industry })
    expect((await useStore.getState().updateEmergencyStatus(p.id, 'responding')).ok).toBe(false)

    useStore.setState({ currentUser: admin })
    expect((await useStore.getState().assignResponder(p.id, industry.id, 'Logistics partner')).ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('assign_emergency_responder', {
      p_problem: p.id, p_user: industry.id, p_role: 'Logistics partner',
    })
    expect((await useStore.getState().assignResponder(p.id, industry.id)).ok).toBe(false)
    expect(useStore.getState().notifications.some((n) => n.userId === industry.id)).toBe(true)

    useStore.setState({ currentUser: industry })
    expect((await useStore.getState().updateEmergencyStatus(p.id, 'responding')).ok).toBe(true)
    expect(rpcMock).toHaveBeenCalledWith('update_emergency_status', { p_problem: p.id, p_status: 'responding' })
    expect(useStore.getState().problems.find((x) => x.id === p.id)?.emergency?.status).toBe('responding')
  })

  it('does not apply an emergency status locally when the server rejects it', async () => {
    const p = reportEmergency()
    useStore.setState({ currentUser: citizen })
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'invalid emergency status' } })
    const res = await useStore.getState().updateEmergencyStatus(p.id, 'responding')
    expect(res.ok).toBe(false)
    expect(res.message).toBe('invalid emergency status')
    expect(useStore.getState().problems.find((x) => x.id === p.id)?.emergency?.status).toBe('reported')
  })

  it('records validated help offers attached to an incident', () => {
    const p = reportEmergency()
    useStore.setState({ currentUser: citizen })
    expect(useStore.getState().offerEmergencyHelp({ problemId: p.id, kind: 'transport', details: 'short' }).ok).toBe(false)
    const res = useStore.getState().offerEmergencyHelp({
      problemId: p.id, kind: 'transport', details: 'Two tractors available to move families to the school.',
    })
    expect(res.ok).toBe(true)
    expect(useStore.getState().emergencyOffers[0].kind).toBe('transport')
    expect(useStore.getState().emergencyOffers[0].problemId).toBe(p.id)
  })
})
