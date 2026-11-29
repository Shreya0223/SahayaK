import type { FeasibilityInput, FeasibilityScores, TechnicalReadiness } from '@/data/types'

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, Math.round(n)))
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export interface FeasibilityAssessment {
  scores: FeasibilityScores
  overall: number
  verdict: string
  recommendations: string[]
  riskNotes: string[]
}

const READINESS: Record<TechnicalReadiness, number> = { proven: 90, prototype: 72, research: 48 }

const SEVERE_RISK = /safety|regulat|privacy|consent|flood|monsoon|clinical|patient|legal|security|corrupt/i

/**
 * Deterministic, explainable feasibility assessment. This is decision support,
 * never an approval: the UI requires an expert/admin review and shows the
 * recommendations as advice.
 */
export function assessFeasibility(input: FeasibilityInput): FeasibilityAssessment {
  const cost = input.estimatedCost
  const costScore =
    cost <= 25_000 ? 95
      : cost <= 100_000 ? 84
        : cost <= 500_000 ? 70
          : cost <= 2_000_000 ? 55
            : cost <= 10_000_000 ? 38
              : 22

  const months = input.months
  const timeScore =
    months <= 2 ? 92
      : months <= 4 ? 82
        : months <= 8 ? 68
          : months <= 12 ? 55
            : months <= 24 ? 38
              : 24

  const resourceScore = clamp(
    32 + Math.min(8, Math.max(0, input.teamSize)) * 5
    + Math.min(6, input.resources.length) * 4
    + Math.min(6, input.skills.length) * 3,
  )

  const technical = clamp(READINESS[input.technicalReadiness] ?? 50)

  const reach = Math.max(0, input.expectedReach)
  const impact = clamp(
    reach >= 10_000 ? 92
      : reach >= 5_000 ? 84
        : reach >= 1_000 ? 74
          : reach >= 300 ? 62
            : reach > 0 ? 48
              : 30,
  )

  const severe = input.risks.filter((r) => SEVERE_RISK.test(r)).length
  const risk = clamp(90 - input.risks.length * 11 - severe * 8, 20, 95)

  const overall = clamp(
    costScore * 0.2 + resourceScore * 0.2 + technical * 0.2
    + timeScore * 0.15 + impact * 0.15 + risk * 0.1,
  )

  const verdict = overall >= 76
    ? 'Strong candidate — proceed to a scoped pilot'
    : overall >= 60
      ? 'Promising with conditions — address the flagged gaps first'
      : overall >= 45
        ? 'Needs redesign before investing'
        : 'High-risk — validate the problem and approach again'

  const recommendations: string[] = []
  if (costScore <= 55) {
    recommendations.push(
      `Phase the budget: start with a pilot under ${inr.format(Math.max(25_000, Math.round(cost * 0.25)))} instead of committing ${inr.format(cost)} upfront.`,
    )
  }
  if (timeScore <= 55) {
    recommendations.push('Split the build into milestones of 8–12 weeks with a field checkpoint after each one.')
  }
  if (resourceScore <= 55) {
    recommendations.push('Close capability gaps by partnering with a university lab, FPO or NGO rather than hiring a full team.')
  }
  if (technical <= 60) {
    recommendations.push('Run a time-boxed technical spike with real field data before committing to the architecture.')
  }
  if (impact <= 60) {
    recommendations.push('Validate demand with at least 15 affected users and define the reach you will measure.')
  }
  if (input.risks.length > 0) {
    recommendations.push('Turn the top risks into explicit mitigations with an owner and a review date.')
  }
  recommendations.push('Treat this AI assessment as advisory: an expert/admin review is required before any funding or deployment decision.')

  const riskNotes = input.risks.map((r) =>
    SEVERE_RISK.test(r)
      ? `${r} — high-impact risk; needs expert sign-off, written consent/regulatory check and an escalation plan.`
      : `${r} — track in the project risk register and review at each milestone.`,
  )

  return {
    scores: { cost: costScore, resources: resourceScore, technical, time: timeScore, impact, risk },
    overall,
    verdict,
    recommendations,
    riskNotes,
  }
}
