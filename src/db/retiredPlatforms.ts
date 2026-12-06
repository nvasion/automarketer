// ── Retired platforms ────────────────────────────────────────────────────────
// X (Twitter) and Reddit were removed from AutoMarketer: X's API now costs
// money per app and Reddit blocks automated posting. They may come back later
// as paid, opt-in platform plugins (see docs/platform-plugins.md).
//
// Campaigns are stored as JSON documents, so records saved before the removal
// can still list these platforms, carry their posts, and hold a `subreddits`
// array. Every read path passes records through `withoutRetiredPlatforms` so
// the rest of the app only ever sees platforms it supports. The stored
// document is rewritten without them the next time the campaign is saved.

export const RETIRED_PLATFORMS: ReadonlySet<string> = new Set(['twitter', 'reddit'])

interface PlatformScoped {
  platforms?: unknown
  posts?: unknown
}

/**
 * Return a copy of `record` without retired platforms, their posts, or the
 * Reddit-only `subreddits` field. Records with nothing to drop are returned
 * unchanged (same reference).
 */
export function withoutRetiredPlatforms<T extends PlatformScoped>(record: T): T {
  const platforms = Array.isArray(record.platforms) ? (record.platforms as unknown[]) : null
  const posts = Array.isArray(record.posts) ? (record.posts as unknown[]) : null

  const isRetired = (p: unknown) => typeof p === 'string' && RETIRED_PLATFORMS.has(p)
  const postIsRetired = (post: unknown) =>
    typeof post === 'object' && post !== null && isRetired((post as { platform?: unknown }).platform)

  const hasRetired =
    'subreddits' in record ||
    (platforms?.some(isRetired) ?? false) ||
    (posts?.some(postIsRetired) ?? false)
  if (!hasRetired) return record

  const copy = { ...record } as T & { subreddits?: unknown }
  delete copy.subreddits
  if (platforms) copy.platforms = platforms.filter((p) => !isRetired(p))
  if (posts) copy.posts = posts.filter((post) => !postIsRetired(post))
  return copy
}
