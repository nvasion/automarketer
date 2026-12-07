# Paid platform plugins (future): X and Reddit

Status: idea, not scheduled. Written 2026-12-06, when X and Reddit were removed from AutoMarketer.

## Why they were removed

AutoMarketer ships LinkedIn, Facebook, Instagram and Bluesky. X and Reddit were in the product too, but neither could be offered as a free built-in:

- **X costs money.** Posting through the X API needs a paid API tier for the operator's app, and the free tier's posting limit (17 posts a day for the whole app) is too low to share across users. Someone has to pay for it.
- **Reddit blocks bots.** Reddit restricts automated posting: API access for commercial use needs Reddit's approval, subreddits ban promotional and automated posts, and accounts that post the same thing to several subreddits get flagged. This can be solved, but not now.

## The idea: platforms as plugins

Make some platforms plugins that a workspace turns on, and charge for the ones that cost us money or need extra work to run safely. X and Reddit would be the first two.

Questions to settle before building it:

1. **Plugin boundary.** Each platform already sits behind clear seams: a `SocialConnector` (`src/services/social/`), an entry in `PLATFORM_CONFIGS` and `PLATFORM_OAUTH_CONFIG`, a token exchange in `server/routes/oauthCallback.ts`, a refresh case in `server/utils/tokenRefresh.ts`, a case in `server/routes/publish.ts`, an AI prompt in `ContentGenerationService`, and a rate limit in `DEFAULT_RATE_LIMITS`. A plugin would register all of these from one place instead of editing each file. The `Platform` type would become a core set plus registered plugins.
2. **Who pays for the X API.** Either the operator's app on a paid tier, priced into the plugin, or each customer brings their own X developer app and keys (lower cost to us, more setup for them).
3. **Reddit approach.** Apply for Reddit API approval, then post only where a subreddit allows it: per-subreddit rules, one subreddit per post, a human approves each post, and no cross-posting the same text.
4. **Billing.** How a workspace buys a plugin (per platform, per month) and what happens to scheduled posts when a subscription lapses.
5. **Old data.** Campaigns saved before the removal may still name `twitter` or `reddit`. `src/db/retiredPlatforms.ts` drops them on read; the plugin should take those names back so old drafts can return.

## Where the removed code is

Commit `b3d783e` on `main` (before the removal branch `chore/remove-reddit-x`) has the full working version:

- `src/services/social/platforms/TwitterConnector.ts` and `RedditConnector.ts`, with tests
- X (PKCE) and Reddit token exchange in `server/routes/oauthCallback.ts`, and their refresh in `server/utils/tokenRefresh.ts`
- Subreddit targeting: `src/utils/subreddits.ts`, the campaign `subreddits` field, the Subreddits field in the campaign wizard
- An unused, never-mounted "agent auth" system (stored username/password per platform: `server/routes/agentAuth.ts`, `server/services/social/redditAgentService.ts`, `xAgentService.ts`). Don't bring it back as it was: storing users' passwords is not the way to solve Reddit's bot restrictions.

Restore any file with `git show b3d783e:<path>`.
