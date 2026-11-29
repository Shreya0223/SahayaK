export type Rule = (value: unknown) => string | null

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v))

export const required = (label = 'This field'): Rule => (v) =>
  str(v).length === 0 ? `${label} is required` : null

export const minLen = (n: number, label = 'This field'): Rule => (v) =>
  str(v).length > 0 && str(v).length < n ? `${label} needs at least ${n} characters` : null

export const maxLen = (n: number, label = 'This field'): Rule => (v) =>
  str(v).length > n ? `${label} must be ${n} characters or fewer` : null

export const email = (): Rule => (v) => {
  const s = str(v)
  if (!s) return null
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? null : 'Enter a valid email address'
}

export const phone = (): Rule => (v) => {
  const s = str(v)
  if (!s) return null
  return /^(\+?\d{1,3}[\s-]?)?\d{6,12}$/.test(s.replace(/[()]/g, ''))
    ? null
    : 'Enter a valid phone number'
}

export const range = (min: number, max: number, label = 'Value'): Rule => (v) => {
  const n = typeof v === 'number' ? v : Number(str(v))
  if (Number.isNaN(n)) return `${label} must be a number`
  if (n < min || n > max) return `${label} must be between ${min} and ${max}`
  return null
}

export const atLeastOne = (label = 'Select at least one option'): Rule => (v) =>
  Array.isArray(v) && v.length === 0 ? label : null

export const mustBeTrue = (message: string): Rule => (v) => (v === true ? null : message)

/**
 * Runs each field's rules in order and returns the first error per field.
 * Empty rules record means the field is valid.
 */
export function validateFields(
  values: Record<string, unknown>,
  rules: Record<string, Rule[]>,
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const field of Object.keys(rules)) {
    for (const rule of rules[field]) {
      const msg = rule(values[field])
      if (msg) { errors[field] = msg; break }
    }
  }
  return errors
}

export function hasErrors(errors: Record<string, string>) {
  return Object.keys(errors).length > 0
}

/** Small helper for inline error text under an input. */
export function firstError(errors: Record<string, string>, field: string) {
  return errors[field]
}
