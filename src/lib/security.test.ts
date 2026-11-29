import { describe, expect, it } from 'vitest'
import {
  clientRateLimit, containsPersonalData, makeTrackingId, sanitizeMultiline,
  sanitizeText, stripPreciseLocation,
} from './security'
import { TransientError, withRetry } from './net'

describe('sanitizeText', () => {
  it('removes markup and control characters', () => {
    expect(sanitizeText('<script>alert(1)</script> Drip nozzles clog')).toBe('alert(1) Drip nozzles clog')
    expect(sanitizeText('line\u0000break')).toBe('line break')
  })
  it('enforces the maximum length', () => {
    expect(sanitizeText('x'.repeat(200), 20)).toHaveLength(20)
  })
})

describe('sanitizeMultiline', () => {
  it('keeps paragraph breaks but strips tags', () => {
    expect(sanitizeMultiline('First <b>bold</b> line\n\n\n\nSecond')).toBe('First bold line\n\nSecond')
  })
})

describe('stripPreciseLocation', () => {
  it('removes coordinates, house numbers and PIN codes', () => {
    const result = stripPreciseLocation('House No 12, Bundu, Ranchi 834001, 23.3441, 85.3096')
    expect(result.removed).toBe(true)
    expect(result.text).not.toMatch(/834001|23\.3441|House No 12/)
    expect(result.text).toContain('Bundu')
  })
  it('leaves a coarse location untouched', () => {
    const result = stripPreciseLocation('Bundu, Ranchi Rural')
    expect(result.removed).toBe(false)
    expect(result.text).toBe('Bundu, Ranchi Rural')
  })
})

describe('containsPersonalData', () => {
  it('flags emails, phone numbers and Aadhaar-like ids', () => {
    const findings = containsPersonalData('call 9876543210 or mail a@b.com, id 1234 5678 9012')
    expect(findings).toEqual(expect.arrayContaining(['email address', 'phone number', 'Aadhaar-like ID']))
  })
  it('does not flag ordinary prose', () => {
    expect(containsPersonalData('Our borewell pump fails every week')).toEqual([])
  })
})

describe('makeTrackingId', () => {
  it('matches the public format and is unique', () => {
    const a = makeTrackingId()
    const b = makeTrackingId()
    expect(a).toMatch(/^SK-\d{2}-[0-9A-F]{6}$/)
    expect(a).not.toBe(b)
  })
})

describe('clientRateLimit', () => {
  it('blocks after the configured limit within the window', () => {
    localStorage.clear()
    const results = Array.from({ length: 4 }, () => clientRateLimit('problem_submit').allowed)
    expect(results.slice(0, 3)).toEqual([true, true, true])
    expect(results[3]).toBe(false)
  })
})

describe('withRetry', () => {
  it('retries transient errors and then succeeds', async () => {
    let attempts = 0
    const value = await withRetry(async () => {
      attempts += 1
      if (attempts < 3) throw new TransientError('Failed to fetch')
      return 'ok'
    }, { retries: 2, baseMs: 1 })
    expect(value).toBe('ok')
    expect(attempts).toBe(3)
  })

  it('does not retry non-transient errors', async () => {
    let attempts = 0
    await expect(withRetry(async () => {
      attempts += 1
      const error = new Error('invalid input') as Error & { status: number }
      error.status = 422
      throw error
    }, { retries: 3, baseMs: 1 })).rejects.toThrow('invalid input')
    expect(attempts).toBe(1)
  })
})
