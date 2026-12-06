// @vitest-environment node
/**
 * Tests for automatic OAuth token refresh:
 *   - refreshAccessToken() against the provider token endpoint (mocked fetch)
 *   - accessTokenStore.getValidAccessToken() refreshing an expired token
 *
 * Runs in-memory (DATABASE_URL unset) and mocks global fetch.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { refreshAccessToken } from '../../server/utils/tokenRefresh'
import { accessTokenStore } from '../../server/models/accessTokenStore'

const USER = 'user-1'

function jsonRes(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as unknown as Response
}

let fetchMock: ReturnType<typeof vi.fn>
const savedEnv: Record<string, string | undefined> = {}

beforeEach(() => {
  accessTokenStore._clear()
  for (const k of ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET']) {
    savedEnv[k] = process.env[k]
  }
  process.env.LINKEDIN_CLIENT_ID = 'lid'
  process.env.LINKEDIN_CLIENT_SECRET = 'lsecret'
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  accessTokenStore._clear()
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

describe('refreshAccessToken()', () => {
  it('returns null for an unsupported platform', async () => {
    expect(await refreshAccessToken('facebook', 'rt')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns the new token on a successful LinkedIn refresh', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(200, { access_token: 'fresh', expires_in: 3600 }))
    const result = await refreshAccessToken('linkedin', 'rt')
    expect(result?.accessToken).toBe('fresh')
    expect(result?.expiresAt).toBeTruthy()
    // LinkedIn takes the client credentials in the form body.
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://www.linkedin.com/oauth/v2/accessToken')
    const body = new URLSearchParams(String(init.body))
    expect(body.get('grant_type')).toBe('refresh_token')
    expect(body.get('refresh_token')).toBe('rt')
    expect(body.get('client_id')).toBe('lid')
    expect(body.get('client_secret')).toBe('lsecret')
  })

  it('returns null when the provider rejects the refresh', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(400, { error: 'invalid_grant' }))
    expect(await refreshAccessToken('linkedin', 'bad')).toBeNull()
  })
})

describe('accessTokenStore.getValidAccessToken()', () => {
  it('returns an unexpired token without refreshing', async () => {
    await accessTokenStore.setAccessToken(USER, 'linkedin', 'good', {
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      refreshToken: 'rt',
    })
    expect(await accessTokenStore.getValidAccessToken(USER, 'linkedin')).toBe('good')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refreshes an expired token and stores the new one', async () => {
    await accessTokenStore.setAccessToken(USER, 'linkedin', 'stale', {
      expiresAt: '2000-01-01T00:00:00.000Z',
      refreshToken: 'rt',
    })
    fetchMock.mockResolvedValueOnce(jsonRes(200, { access_token: 'renewed', expires_in: 3600 }))

    const token = await accessTokenStore.getValidAccessToken(USER, 'linkedin')
    expect(token).toBe('renewed')
    // The store now holds the renewed, unexpired token.
    expect(accessTokenStore.getAccessToken(USER, 'linkedin')).toBe('renewed')
    expect(accessTokenStore.listConnectedPlatforms(USER)).toContain('linkedin')
  })

  it('persists a rotated refresh token so the next refresh uses the new one', async () => {
    await accessTokenStore.setAccessToken(USER, 'linkedin', 'stale', {
      expiresAt: '2000-01-01T00:00:00.000Z',
      refreshToken: 'old-rt',
    })
    fetchMock.mockResolvedValueOnce(jsonRes(200, { access_token: 'a2', expires_in: 1, refresh_token: 'new-rt' }))
    await accessTokenStore.getValidAccessToken(USER, 'linkedin')

    // a2 expires in ~1s, so the next call refreshes again — using the rotated token.
    fetchMock.mockResolvedValueOnce(jsonRes(200, { access_token: 'a3', expires_in: 3600 }))
    await accessTokenStore.getValidAccessToken(USER, 'linkedin')

    const secondBody = String(fetchMock.mock.calls[1][1].body)
    expect(secondBody).toContain('refresh_token=new-rt')
  })

  it('returns null when expired with no refresh token', async () => {
    await accessTokenStore.setAccessToken(USER, 'linkedin', 'stale', {
      expiresAt: '2000-01-01T00:00:00.000Z',
    })
    expect(await accessTokenStore.getValidAccessToken(USER, 'linkedin')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
