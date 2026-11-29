import type {
  AiStatus, MilestoneStatus, ProblemStatus, SolutionStatus,
  TaskStatus, LifecycleStage,
} from './types'

/* ─────────────────────────────────────────────────────────────────────────────
 * Explicit state machines.
 *
 * Previously these transitions were implicit: scattered `if`/`switch` checks on
 * string unions across store.ts and components. Each machine below declares its
 * states, the events that move between them, and (where useful) guards.
 * Use the `transition()` helper or the per-machine `next*()` functions so all
 * state changes go through one explicit, auditable place.
 * ───────────────────────────────────────────────────────────────────────────── */

/* ── 1. ProblemStatus pipeline ─────────────────────────────────────────────── */
export type ProblemEvent =
  | 'SUBMIT' | 'ADMIN_ROUTE' | 'ANALYZE' | 'MATCH' | 'START_WORK'
  | 'EXPERT_REVIEW' | 'REQUEST_VALIDATION' | 'SOLVE' | 'NEEDS_IMPROVEMENT' | 'REOPEN'

export const PROBLEM_STATES: ProblemStatus[] = [
  'Submitted', 'Under Review', 'Matched', 'In Progress', 'Expert Review',
  'Validating', 'Solved', 'Needs Improvement',
]

export const PROBLEM_TRANSITIONS: Record<ProblemStatus, Partial<Record<ProblemEvent, ProblemStatus>>> = {
  'Submitted':          { ANALYZE: 'Under Review' },
  'Under Review':       { MATCH: 'Matched', ADMIN_ROUTE: 'Matched' },
  'Matched':            { START_WORK: 'In Progress', ADMIN_ROUTE: 'In Progress' },
  'In Progress':        { EXPERT_REVIEW: 'Expert Review', REQUEST_VALIDATION: 'Validating', ADMIN_ROUTE: 'Expert Review' },
  'Expert Review':      { REQUEST_VALIDATION: 'Validating', ADMIN_ROUTE: 'Validating' },
  'Validating':         { SOLVE: 'Solved', NEEDS_IMPROVEMENT: 'Needs Improvement', ADMIN_ROUTE: 'Solved' },
  'Solved':             { REOPEN: 'Needs Improvement' },
  'Needs Improvement':  { REOPEN: 'In Progress', ADMIN_ROUTE: 'In Progress' },
}

export function canTransitionProblem(from: ProblemStatus, to: ProblemStatus): boolean {
  return Object.values(PROBLEM_TRANSITIONS[from] ?? {}).includes(to)
    || from === to
}

export function transitionProblem(from: ProblemStatus, event: ProblemEvent): ProblemStatus {
  return PROBLEM_TRANSITIONS[from]?.[event] ?? from
}

/* ── 2. AiStatus ──────────────────────────────────────────────────────────── */
export const AI_TRANSITIONS: Record<AiStatus, Partial<Record<'ANALYZE', AiStatus>>> = {
  pending: { ANALYZE: 'done' },
  done: {},
}
export function transitionAi(from: AiStatus, event: 'ANALYZE'): AiStatus {
  return AI_TRANSITIONS[from]?.[event] ?? from
}

/* ── 3. Project.stage (LifecycleStage) ────────────────────────────────────── */
export const PROJECT_STAGE_ORDER: LifecycleStage[] = [
  'Problem Definition', 'Planning', 'Development', 'Testing', 'Prototype', 'Deployment',
]
export function nextProjectStage(current: LifecycleStage): LifecycleStage {
  const idx = PROJECT_STAGE_ORDER.indexOf(current)
  if (idx < 0 || idx >= PROJECT_STAGE_ORDER.length - 1) return current
  return PROJECT_STAGE_ORDER[idx + 1]
}
export function canAdvanceStage(current: LifecycleStage): boolean {
  return PROJECT_STAGE_ORDER.indexOf(current) < PROJECT_STAGE_ORDER.length - 1
}

/* ── 4. Task.status ───────────────────────────────────────────────────────── */
export type TaskEvent = 'START' | 'SUBMIT_REVIEW' | 'APPROVE' | 'REOPEN' | 'RESET'
export const TASK_TRANSITIONS: Record<TaskStatus, Partial<Record<TaskEvent, TaskStatus>>> = {
  'To Do':       { START: 'In Progress' },
  'In Progress': { SUBMIT_REVIEW: 'Review' },
  'Review':      { APPROVE: 'Completed', REOPEN: 'In Progress' },
  'Completed':   { REOPEN: 'In Progress' },
}
export function transitionTask(from: TaskStatus, event: TaskEvent): TaskStatus {
  return TASK_TRANSITIONS[from]?.[event] ?? from
}
export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return Object.values(TASK_TRANSITIONS[from] ?? {}).includes(to) || from === to
}

/* ── 5. Project.validationStatus ───────────────────────────────────────────── */
export type ValidationStatus = 'Pending' | 'Requested' | 'Validated'
export type ValidationEvent = 'REQUEST' | 'VALIDATE'
export const VALIDATION_TRANSITIONS: Record<ValidationStatus, Partial<Record<ValidationEvent, ValidationStatus>>> = {
  'Pending':   { REQUEST: 'Requested' },
  'Requested': { VALIDATE: 'Validated' },
  'Validated': {},
}
export function transitionValidation(from: ValidationStatus, event: ValidationEvent): ValidationStatus {
  return VALIDATION_TRANSITIONS[from]?.[event] ?? from
}

/* ── 6. Project.solutionStatus ─────────────────────────────────────────────── */
export type SolutionEvent = 'SOLVE' | 'PARTIAL' | 'NEEDS_IMPROVEMENT' | 'REOPEN'
export const SOLUTION_TRANSITIONS: Record<SolutionStatus | 'none', Partial<Record<SolutionEvent, SolutionStatus>>> = {
  'none':               { SOLVE: 'Solved', PARTIAL: 'Partially Solved', NEEDS_IMPROVEMENT: 'Needs Improvement' },
  'Solved':             { NEEDS_IMPROVEMENT: 'Needs Improvement' },
  'Partially Solved':   { SOLVE: 'Solved', NEEDS_IMPROVEMENT: 'Needs Improvement' },
  'Needs Improvement':  { SOLVE: 'Solved' },
}
export function transitionSolution(from: SolutionStatus | undefined, event: SolutionEvent): SolutionStatus {
  const key = from ?? 'none'
  return SOLUTION_TRANSITIONS[key]?.[event] ?? (from as SolutionStatus)
}

/* ── 7. Milestone.status ───────────────────────────────────────────────────── */
export type MilestoneEvent = 'START' | 'COMPLETE'
export const MILESTONE_TRANSITIONS: Record<MilestoneStatus, Partial<Record<MilestoneEvent, MilestoneStatus>>> = {
  upcoming: { START: 'active' },
  active:   { COMPLETE: 'done' },
  done:     {},
}
export function transitionMilestone(from: MilestoneStatus, event: MilestoneEvent): MilestoneStatus {
  return MILESTONE_TRANSITIONS[from]?.[event] ?? from
}

/* ── 8. ExpertReview.status ────────────────────────────────────────────────── */
export type ExpertReviewStatus = 'Pending' | 'Approved' | 'Changes Requested'
export type ExpertReviewEvent = 'APPROVE' | 'REQUEST_CHANGES'
export const EXPERT_REVIEW_TRANSITIONS: Record<ExpertReviewStatus, Partial<Record<ExpertReviewEvent, ExpertReviewStatus>>> = {
  'Pending':           { APPROVE: 'Approved', REQUEST_CHANGES: 'Changes Requested' },
  'Approved':          {},
  'Changes Requested': {},
}
export function transitionExpertReview(from: ExpertReviewStatus, event: ExpertReviewEvent): ExpertReviewStatus {
  return EXPERT_REVIEW_TRANSITIONS[from]?.[event] ?? from
}

/* ── 9. Grant.status (display-only filter machine) ─────────────────────────── */
export type GrantFilter = 'all' | 'Rolling' | 'Closing soon' | 'Closed'
export function isGrantActive(status: string): boolean {
  return status !== 'Closed'
}

/* ── 10. Auth: Mode + VerifyStep ───────────────────────────────────────────── */
export type AuthMode = 'login' | 'register' | 'forgot'
export type AuthModeEvent = 'TO_LOGIN' | 'TO_REGISTER' | 'TO_FORGOT' | 'BACK'
export const AUTH_MODE_TRANSITIONS: Record<AuthMode, Partial<Record<AuthModeEvent, AuthMode>>> = {
  login:    { TO_REGISTER: 'register', TO_FORGOT: 'forgot' },
  register: { TO_LOGIN: 'login' },
  forgot:   { BACK: 'login', TO_LOGIN: 'login' },
}
export function transitionAuthMode(from: AuthMode, event: AuthModeEvent): AuthMode {
  return AUTH_MODE_TRANSITIONS[from]?.[event] ?? from
}

export type VerifyStepKind = 'none' | 'awaiting' | 'done'
export type VerifyEvent = 'START' | 'VERIFY_SUCCESS' | 'RESET' | 'EXPIRE'
export const VERIFY_TRANSITIONS: Record<VerifyStepKind, Partial<Record<VerifyEvent, VerifyStepKind>>> = {
  none:     { START: 'awaiting' },
  awaiting: { VERIFY_SUCCESS: 'done', EXPIRE: 'none', RESET: 'none' },
  done:     { RESET: 'none' },
}
export function transitionVerify(from: VerifyStepKind, event: VerifyEvent): VerifyStepKind {
  return VERIFY_TRANSITIONS[from]?.[event] ?? from
}

/* ── 11. ReportProblem submission phase ────────────────────────────────────── */
export type ReportPhase = 'form' | 'analyzing' | 'done'
export type ReportPhaseEvent = 'SUBMIT' | 'ANALYSIS_DONE' | 'RESET'
export const REPORT_PHASE_TRANSITIONS: Record<ReportPhase, Partial<Record<ReportPhaseEvent, ReportPhase>>> = {
  form:      { SUBMIT: 'analyzing' },
  analyzing: { ANALYSIS_DONE: 'done', RESET: 'form' },
  done:      { RESET: 'form' },
}
export function transitionReportPhase(from: ReportPhase, event: ReportPhaseEvent): ReportPhase {
  return REPORT_PHASE_TRANSITIONS[from]?.[event] ?? from
}

/* ── 12. Notification read-state ───────────────────────────────────────────── */
export type NotificationReadState = 'unread' | 'read'
export function transitionNotificationRead(from: NotificationReadState, _event: 'MARK_READ'): NotificationReadState {
  return from === 'unread' ? 'read' : from
}

/* ── 13. Toggle machines (boolean state machines) ──────────────────────────── */
export type ToggleEvent = 'TOGGLE' | 'SET_ON' | 'SET_OFF'
export function transitionToggle(from: boolean, event: ToggleEvent, value?: boolean): boolean {
  switch (event) {
    case 'TOGGLE': return !from
    case 'SET_ON': return true
    case 'SET_OFF': return false
    default: return value ?? from
  }
}

/* ── generic helper ────────────────────────────────────────────────────────── */
export function transition<S extends string, E extends string>(
  table: Record<S, Partial<Record<E, S>>>,
  from: S,
  event: E,
): S {
  return table[from]?.[event] ?? from
}
