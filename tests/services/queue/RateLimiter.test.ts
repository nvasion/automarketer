import { describe, it, expect } from 'vitest'
import { RateLimiter } from '../../../src/services/queue/RateLimiter'

describe('RateLimiter', () => {
  it('allows requests up to the configured maximum', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 3, windowMs: 60_000 },
    })
    const now = 1_000_000
    expect(limiter.canSend('linkedin', now)).toBe(true)
    limiter.recordSend('linkedin', now)
    limiter.recordSend('linkedin', now)
    limiter.recordSend('linkedin', now)
    expect(limiter.canSend('linkedin', now)).toBe(false)
  })

  it('reports next-available time when saturated', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 2, windowMs: 60_000 },
    })
    const now = 1_000_000
    limiter.recordSend('linkedin', now)
    limiter.recordSend('linkedin', now + 1_000)
    expect(limiter.canSend('linkedin', now + 1_000)).toBe(false)
    // First hit was at `now`; next available = now + 60_000
    expect(limiter.nextAvailable('linkedin', now + 1_000)).toBe(now + 60_000)
  })

  it('prunes hits older than the window so capacity is restored', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 1, windowMs: 1_000 },
    })
    const now = 1_000_000
    limiter.recordSend('linkedin', now)
    expect(limiter.canSend('linkedin', now)).toBe(false)
    // After window elapses, hit is pruned
    expect(limiter.canSend('linkedin', now + 1_001)).toBe(true)
  })

  it('tracks distinct counters per platform', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 1, windowMs: 60_000 },
      facebook: { maxRequests: 1, windowMs: 60_000 },
    })
    const now = 1_000_000
    limiter.recordSend('linkedin', now)
    expect(limiter.canSend('linkedin', now)).toBe(false)
    expect(limiter.canSend('facebook', now)).toBe(true)
  })

  it('nextAvailable returns now when not saturated', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 5, windowMs: 60_000 },
    })
    const now = 1_000_000
    expect(limiter.nextAvailable('linkedin', now)).toBe(now)
  })

  it('reset() clears every counter', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 1, windowMs: 60_000 },
    })
    const now = 1_000_000
    limiter.recordSend('linkedin', now)
    expect(limiter.canSend('linkedin', now)).toBe(false)
    limiter.reset()
    expect(limiter.canSend('linkedin', now)).toBe(true)
  })

  it('currentUsage reflects active hits within the window', () => {
    const limiter = new RateLimiter({
      linkedin: { maxRequests: 5, windowMs: 1_000 },
    })
    const now = 1_000_000
    limiter.recordSend('linkedin', now)
    limiter.recordSend('linkedin', now + 100)
    expect(limiter.currentUsage('linkedin', now + 100)).toBe(2)
    // After the window, both pruned
    expect(limiter.currentUsage('linkedin', now + 2_000)).toBe(0)
  })

  it('uses default rate-limit config for platforms when no override given', () => {
    const limiter = new RateLimiter()
    // instagram default is 25 / 24h — accepts 25 requests, then saturates
    const now = 1_000_000
    for (let i = 0; i < 25; i++) {
      expect(limiter.canSend('instagram', now)).toBe(true)
      limiter.recordSend('instagram', now)
    }
    expect(limiter.canSend('instagram', now)).toBe(false)
    expect(limiter.nextAvailable('instagram', now)).toBe(now + 24 * 60 * 60 * 1_000)
  })
})
