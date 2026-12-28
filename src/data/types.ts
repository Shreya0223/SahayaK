export type Lang = 'en' | 'hi'

export type Role =
  | 'citizen'
  | 'farmer'
  | 'health_worker'
  | 'student'
  | 'faculty'
  | 'industry'
  | 'admin'

export type DomainId = 'agri' | 'health'

export type Urgency = 'low' | 'medium' | 'high' | 'critical'

export type ProblemStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Matched'
  | 'In Progress'
  | 'Expert Review'
  | 'Validating'
  | 'Solved'
  | 'Needs Improvement'

export type AiStatus = 'pending' | 'done'

export type CommunityPostKind = 'Update' | 'Question' | 'Offer Help' | 'Result'

export interface CommunityPost {
  id: string
  communityId: string
  authorId: string
  kind: CommunityPostKind
  text: string
  at: string
  likes: number
  likedBy?: string[]
}

export interface CommunityEvent {
  id: string
  communityId: string
  title: string
  when: string
  place: string
  rsvps: string[]
}

export interface ProblemCommunity {
  id: string
  problemId: string
  domain: DomainId
  name: string
  purpose: string
  memberIds: string[]
  coordinatorId: string
  posts: CommunityPost[]
  events: CommunityEvent[]
  resources: { id: string; title: string; kind: string }[]
  createdAt: string
}

export type TaskStatus = 'To Do' | 'In Progress' | 'Review' | 'Completed'

export type LifecycleStage =
  | 'Problem Definition'
  | 'Planning'
  | 'Development'
  | 'Testing'
  | 'Prototype'
  | 'Deployment'

export type SolutionStatus = 'Solved' | 'Partially Solved' | 'Needs Improvement'

export interface User {
  id: string
  name: string
  role: Role
  avatar: string
  title: string
  institution?: string
  location: string
  verified?: boolean
  // student
  branch?: string
  year?: string
  skills?: string[]
  interests?: string[]
  domains?: DomainId[]
  projects?: string[]
  availability?: string
  projectType?: string
  // expert / faculty
  expertise?: string[]
  experience?: string
  // community
  userType?: string
  joined?: string
  bio?: string
  // onboarding flags
  onboarded?: boolean
  email?: string
  photo?: string
  emailVerified?: boolean
  provider?: 'email' | 'google'
}

export interface AiAnalysis {
  domainLabel: string
  category: string
  problemType: string
  priority: 'Medium Priority' | 'High Priority' | 'Critical Priority'
  priorityReasons: string[]
  duplicates: {
    id: string
    title: string
    similarity: number
    status: ProblemStatus
    /** Why the engine flagged it (shared terms, category, district). */
    reasons?: string[]
    location?: string
    trackingId?: string
  }[]
  knowledgeAreas: string[]
  requiredSkills: string[]
  disciplines: string[]
  recommendation: string
  summary: string
  impactNote?: string
  suggestTeamSize?: number
  notes: string[]
  at: string
}

export interface Problem {
  id: string
  /** Human-readable public tracker, e.g. SK-26-7F3A9C. */
  trackingId?: string
  /** AI/selected category within the domain (e.g. Crop Health). */
  category?: string
  title: string
  description: string
  domain: DomainId
  reporterId: string
  location: string
  urgency: Urgency
  peopleAffected: number
  existingAttempts: string
  contact: string
  imageTags?: string[]
  docs?: string[]
  video?: string
  status: ProblemStatus
  ai: AiStatus
  analysis?: AiAnalysis
  createdAt: string
  projectId?: string
  ratingAvg?: number
  feedbackCount?: number
  sensitive?: boolean
  savedBy?: string[]
  hiddenFromDiscover?: boolean
  /** ISO timestamp used for SLA deadlines (seed rows only have display dates). */
  createdAtISO?: string
  /** Present only on disaster-response reports. */
  emergency?: EmergencyInfo
  /** Set when an admin merged this report into another challenge. */
  mergedInto?: string
  /**
   * Individual reports absorbed by a merge. Citizen identity, original
   * tracking ID and timestamps are preserved here — a merge never discards
   * a report or re-labels its reporter.
   */
  mergedReports?: {
    problemId: string
    trackingId?: string
    reporterId: string
    reporterName: string
    location: string
    createdAt: string
    contact?: string
  }[]
}

export type MatchStatus = 'suggested' | 'approved' | 'rejected' | 'interested'

export type VerificationDecision = 'pending' | 'approved' | 'rejected'

/** The three public accountability states for an implemented solution. */
export type VerificationState = 'Implemented' | 'Awaiting Verification' | 'Community Verified'

export interface VerificationAnswers {
  /** Was the solution actually implemented where you live/work? */
  implemented: 'Yes' | 'Partly' | 'No'
  /** Does it solve the problem it was built for? */
  solvesProblem: 'Yes' | 'Partly' | 'No'
  /** Can people use it without extra help? */
  easyToUse: 'Yes' | 'Partly' | 'No'
}

export interface VerificationEvidence {
  id: string
  name: string
  kind: string
  size: number
  /** Private storage path once uploaded; absent while only kept locally. */
  path?: string
}

export interface SolutionVerification {
  id: string
  projectId: string
  problemId: string
  userId: string
  rating: number
  answers: VerificationAnswers
  comment: string
  evidence: VerificationEvidence[]
  status: VerificationDecision
  at: string
  reviewedBy?: string
  reviewedAt?: string
  reviewNote?: string
}

export interface SlaConfig {
  /** Hours allowed before a first human response is expected. */
  responseHours: number
  /** Days allowed to resolve, by urgency. */
  criticalDays: number
  highDays: number
  mediumDays: number
  lowDays: number
}

export type EscalationStatus = 'open' | 'acknowledged' | 'resolved'

export interface EscalationEvent {
  id: string
  at: string
  actorId: string
  actorName: string
  action: string
  note?: string
}

export interface Escalation {
  id: string
  problemId: string
  reason: string
  level: 1 | 2
  dueAt: string
  createdAt: string
  status: EscalationStatus
  assignedTo?: string
  resolvedAt?: string
  resolutionNote?: string
  history: EscalationEvent[]
}

export type TechnicalReadiness = 'proven' | 'prototype' | 'research'

export interface FeasibilityInput {
  solutionTitle: string
  summary: string
  estimatedCost: number
  teamSize: number
  months: number
  technicalReadiness: TechnicalReadiness
  resources: string[]
  skills: string[]
  expectedReach: number
  risks: string[]
}

export interface FeasibilityScores {
  cost: number
  resources: number
  technical: number
  time: number
  impact: number
  risk: number
}

export type FeasibilityDecision = 'endorsed' | 'concerns' | 'changes'

export interface FeasibilityReview {
  reviewerId: string
  reviewerName: string
  decision: FeasibilityDecision
  note: string
  at: string
}

export interface FeasibilityReport {
  id: string
  projectId: string
  problemId: string
  proposedBy: string
  input: FeasibilityInput
  scores: FeasibilityScores
  overall: number
  verdict: string
  recommendations: string[]
  riskNotes: string[]
  at: string
  reviews: FeasibilityReview[]
}

export type ApplicationKind = 'interest' | 'proposal' | 'collaboration'
export type ApplicationStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn'

export interface MarketplaceApplication {
  id: string
  problemId: string
  userId: string
  orgName: string
  role: Role
  kind: ApplicationKind
  message: string
  proposalTitle?: string
  proposalSummary?: string
  budget?: string
  timeline?: string
  status: ApplicationStatus
  at: string
  adminNote?: string
  decidedBy?: string
  decidedAt?: string
}

export type Hazard = 'flood' | 'storm' | 'landslide' | 'fire' | 'drought' | 'other'
export type EmergencyStatus = 'reported' | 'responding' | 'help-arrived' | 'closed'

export interface EmergencyInfo {
  hazard: Hazard
  severity: 'critical' | 'high' | 'medium'
  peopleAtRisk: number
  needs: string[]
  status: EmergencyStatus
  /** Set by the server/staff once the report has been confirmed. */
  verified?: boolean
  /** Coarse landmark/village only; exact addresses are stripped like any location. */
  safePoint?: string
  updatedAt: string
}

export interface EmergencyOffer {
  id: string
  problemId?: string
  userId: string
  kind: 'volunteer' | 'resources' | 'transport' | 'medical' | 'shelter' | 'coordination'
  details: string
  status: 'open' | 'assigned' | 'fulfilled'
  at: string
}

export interface EmergencyAssignment {
  id: string
  problemId: string
  userId: string
  role: string
  at: string
  assignedBy: string
}

export interface ExpertMatch {
  id: string
  problemId: string
  userId: string
  score: number
  reasons: string[]
  roleFit: string
  status: MatchStatus
  createdAt: string
  reviewedBy?: string
  reviewedAt?: string
  interestNote?: string
  interestedAt?: string
}

export interface Task {
  id: string
  projectId: string
  title: string
  assigneeId: string
  status: TaskStatus
  deadline: string
  priority: 'Low' | 'Medium' | 'High'
  tag?: string
}

export type MilestoneStatus = 'done' | 'active' | 'upcoming'

export interface Milestone {
  id: string
  projectId: string
  title: string
  status: MilestoneStatus
  progress?: number
  note?: string
}

export interface ChatMessage {
  id: string
  projectId: string
  authorId: string
  text: string
  at: string
  kind?: 'message' | 'system'
}

export interface FileItem {
  id: string
  projectId: string
  name: string
  kind: string
  size: string
  uploaderId: string
  at: string
  version?: number
}

export interface MentorNote {
  id: string
  projectId: string
  authorId: string
  text: string
  at: string
  type: 'feedback' | 'flag' | 'approval'
}

export interface Project {
  id: string
  problemId: string
  name: string
  domain: DomainId
  objective: string
  team: string[]
  mentorId?: string
  stage: LifecycleStage
  stageProgress: number
  validationStatus: 'Pending' | 'Requested' | 'Validated'
  solutionStatus?: SolutionStatus
  improvementCount?: number
  createdAt: string
  impact?: {
    peopleReached: number
    timeSaved: string
    costReduction: string
    satisfaction: number
    adoption: string
  }
}

export interface ExpertReview {
  id: string
  projectId: string
  problemId: string
  expertId: string
  status: 'Pending' | 'Approved' | 'Changes Requested'
  comment: string
  recommendations?: string[]
  at: string
}

export interface Feedback {
  id: string
  projectId: string
  problemId: string
  userId: string
  role: Role
  answers: { useful: number; easy: number; addresses: number }
  rating: number
  comment: string
  at: string
}

export interface KgPost {
  id: string
  community: DomainId
  topic: string
  kind: 'Question' | 'Resource' | 'Discussion' | 'Announcement' | 'Expert Insight'
  title: string
  excerpt: string
  authorId: string
  replies: number
  upvotes: number
  at: string
  projectId?: string
  saved?: boolean
  attachment?: string
}

export interface KgReply {
  id: string
  postId: string
  authorId: string
  text: string
  at: string
}

export interface Notification {
  id: string
  userId: string
  type:
    | 'match'
    | 'invite'
    | 'task'
    | 'deadline'
    | 'expert'
    | 'kg'
    | 'milestone'
  | 'validation'
  | 'solution'
  | 'community'
  | 'system'
  text: string
  at: string
  read: boolean
  link?: string
}
