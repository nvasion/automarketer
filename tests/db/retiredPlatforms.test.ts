import { describe, it, expect } from 'vitest'
import { withoutRetiredPlatforms, RETIRED_PLATFORMS } from '../../src/db/retiredPlatforms'

// Campaigns saved before X and Reddit were removed are JSON documents that can
// still name those platforms; these tests pin how such records are read back.
describe('withoutRetiredPlatforms', () => {
  it('lists X and Reddit as retired', () => {
    expect([...RETIRED_PLATFORMS].sort()).toEqual(['reddit', 'twitter'])
  })

  it('returns the same object when nothing is retired', () => {
    const record = {
      id: 'c1',
      platforms: ['linkedin', 'bluesky'],
      posts: [{ id: 'p1', platform: 'linkedin' }],
    }
    expect(withoutRetiredPlatforms(record)).toBe(record)
  })

  it('drops retired platforms, their posts and the subreddits field', () => {
    const record = {
      id: 'c1',
      name: 'Launch',
      platforms: ['linkedin', 'twitter', 'reddit'],
      subreddits: ['startups'],
      posts: [
        { id: 'p1', platform: 'linkedin', content: 'keep' },
        { id: 'p2', platform: 'twitter', content: 'drop' },
        { id: 'p3', platform: 'reddit', content: 'drop' },
      ],
    }

    const result = withoutRetiredPlatforms(record)

    expect(result).toEqual({
      id: 'c1',
      name: 'Launch',
      platforms: ['linkedin'],
      posts: [{ id: 'p1', platform: 'linkedin', content: 'keep' }],
    })
    expect('subreddits' in result).toBe(false)
  })

  it('does not mutate the stored record', () => {
    const record = {
      platforms: ['twitter', 'facebook'],
      subreddits: ['SaaS'],
      posts: [{ platform: 'twitter' }],
    }
    const snapshot = JSON.parse(JSON.stringify(record))

    withoutRetiredPlatforms(record)

    expect(record).toEqual(snapshot)
  })

  it('strips a leftover empty subreddits field on its own', () => {
    const record = { platforms: ['instagram'], posts: [], subreddits: [] }
    expect(withoutRetiredPlatforms(record)).toEqual({ platforms: ['instagram'], posts: [] })
  })

  it('tolerates records with missing or malformed platform data', () => {
    expect(withoutRetiredPlatforms({ id: 'x' })).toEqual({ id: 'x' })
    const odd = { platforms: 'twitter', posts: [null, 'reddit', { platform: 'reddit' }] }
    expect(withoutRetiredPlatforms(odd)).toEqual({ platforms: 'twitter', posts: [null, 'reddit'] })
  })
})
