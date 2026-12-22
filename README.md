# UWO GitRank

A Western University (London, Ontario) version of [UW GitRank](https://uwgitrank.com/leaderboard). Verified Western students get a public GitHub score, can endorse each other, and can vote in Battle mode.

## Hosting

The app is its own Vercel project on the free (Hobby) tier. The public URL is:

https://felixjeong.com/lab/uwogitrank

felixjeong.com passes that path through to this project with a rewrite:

| Source | Destination |
| --- | --- |
| `/lab/uwogitrank` | `https://uwogitrank.vercel.app/lab/uwogitrank` |
| `/lab/uwogitrank/:path*` | `https://uwogitrank.vercel.app/lab/uwogitrank/:path*` |

To deploy, import this repository as a new Vercel project. The repository root is the project root, so leave the root directory setting at its default. Add the environment variables from [`.env.example`](.env.example) in the project settings.

### Base path

`next.config.ts` sets `basePath: "/lab/uwogitrank"` (from [`src/basePath.ts`](src/basePath.ts)), so the app lives under that prefix on every host: `http://localhost:3000/lab/uwogitrank` locally, `https://uwogitrank.vercel.app/lab/uwogitrank` on Vercel, and the public URL above. Nothing is served at `/`.

Next.js adds the prefix to `<Link>`, `useRouter`, and `redirect()` on its own. It does not add it to plain `<a href>`, `<img src>`, `fetch`, `window.location`, or Location headers that route handlers build. Those go through `withBasePath` in `src/basePath.ts`. Use it for any new root-relative URL of that kind, and do not use it for router calls, which would double the prefix.

Open every page with `<Link>`, never a plain `<a>`. A plain link reloads the document and throws away everything the browser has loaded. The exceptions are links that leave the app or start GitHub sign-in.

`APP_URL` and `PUBLIC_APP_URL` may be a bare origin or include `/lab/uwogitrank`. A bare origin gets the base path appended. `COOKIE_PATH` defaults to `/lab/uwogitrank`, so the session cookie is never sent to the rest of felixjeong.com.

All paths below are relative to the base path. For example, `/api/health` is served at `/lab/uwogitrank/api/health`.

## Scoring

Copied from the [UW GitRank about page](https://uwgitrank.com/about):

```text
rankScore = stars * 10 + mergedPRs * 5 + commits * 1 + endorsements * 3 + (ELO - 1200) * 0.5
```

| Input | What counts |
| --- | --- |
| Stars | Stargazers on public repositories the user owns that are not forks. |
| Merged PRs | Lifetime pull requests the user authored that were merged into any public repository. Open or closed unmerged PRs do not count. |
| Commits | The user's commit contributions, as GitHub's contribution graph counts them, in public repositories with 3 or more stars. Private repositories never count. |
| Endorsements | One per verified student, toggle on or off. No self endorsement. Worth 3 points each. |
| ELO | Battle mode. Two random profiles, community votes, everyone starts at 1200, K = 32. Only the distance from 1200 is scored, at half a point per rating point. |

The worked example from that page is 842 stars, 37 merged PRs, 1,204 commits, 12 endorsements, and ELO 1280, which scores 9,885. A unit test locks that number.

Endorsements update as soon as someone toggles them. ELO updates as soon as a vote is cast. GitHub totals update on the nightly job.

Endorsement points and the ELO term use the current values in every leaderboard period. That matches UW GitRank: endorsements apply equally across all time windows, and ELO is a rating level rather than a weekly change.

## Period scores and snapshots

GitHub will not replay history. The nightly job stores a snapshot of each verified student's stars, merged PRs, and commits. A period score uses the change since the snapshot on or before the start of the window:

- `7d`: 7 days
- `30d`: 30 days
- `1y`: 365 days
- `all`: the latest fetched totals, not a delta

If the student has no snapshot on or before the window start, the baseline is their first snapshot. Totals they already had when we first observed them are not treated as new activity. If there is no snapshot at all, the period gets 0 points from GitHub. All time still uses whatever we have fetched.

A missed night leaves a gap. The next score uses the latest snapshot that does exist, so the delta can cover more than the window. That is the cost of a nightly snapshot.

Leaderboard columns are rank, contributor, program, endorse, ELO, score, and share profile. Filters are the period above, plus faculty and program. Equal scores are ordered by ELO, then by GitHub login, and the rank is the position after that ordering.

The JSON also includes a `breakdown` object (the stars, PRs, commits, endorsements, and ELO that produced the score, plus `baselineOn`) so the math can be checked from the response.

## Who can join

Only verified Western students. Sign-in is GitHub OAuth.

1. If the GitHub account already has a verified `@uwo.ca` address (`user:email`), that is enough.
2. Otherwise the student submits a `@uwo.ca` address and confirms a 6 digit code. The code expires in 15 minutes, allows 5 attempts, and is stored as a hash.

`@ivey.ca` and other domains are not accepted. Ivey students use their `@uwo.ca` address. Unverified GitHub copies of a `@uwo.ca` address are not enough.

A student appears on the leaderboard only after they finish onboarding: a verified `@uwo.ca` email, a primary faculty and program, and `POST /api/me/onboarding/complete`. GitHub sign-in, email verification, and saving profile fields do not publish the profile. Incomplete accounts cannot endorse or vote.

GitHub OAuth cancel, an expired sign-in, or a failed callback redirects to `/join?error=...` with a short message. It does not dump a JSON error page.

## Screens

| Path | What you see |
| --- | --- |
| `/` | Landing page. The mustang, the name, a one line pitch, and two buttons: Join the Leaderboard and View Leaderboard. Old links with filters (`/?period=7d`) redirect to `/leaderboard`. |
| `/leaderboard` | Period and faculty filters and a search by name or handle. The top three stand on a podium (drawn 2, 1, 3). The list starts at rank 4. A search drops the podium so every match is in the list with its real rank. A student who finished onboarding also sees their own rank in the current view. If the API fails, the page shows the error and a Try again button instead of staying on the loading skeleton. |
| `/join` | Onboarding in three steps: Western Email, Connect GitHub, Your Profile. GitHub OAuth returns here. If GitHub already lists the student's verified `@uwo.ca` address, the code is skipped. Otherwise a 6 digit code goes to the email from step 1. Only the program is required in step 3. Finish & Join Leaderboard is the only action that publishes the profile. A student who drops off mid-onboarding comes back to the remaining step. |
| `/signed-in` | The profile editor: photo, name, alias, program, and links. If onboarding is not finished, the student is sent back to `/join` at the remaining step. A plain log in of a finished student lands here. |
| `/u/{login}` | Public profile with rank, programs, GitHub stats, links, and the score breakdown. This is the share path. Incomplete profiles return not found. |
| `/how-scores-work` | The formula, the periods, and who is ranked. |

Empty and loading states say what is happening. The UI never fills in sample students.

`GET /api/profiles/{login}` is still the profile JSON.

## What the API can do

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness, no database. |
| GET | `/api/faculties` | Faculty and program catalog. |
| GET | `/api/programs/search?q=` | Autocomplete programs and dual degrees. |
| POST | `/api/onboarding/email` | Body `{"email":"you@uwo.ca"}`. Sets a 15 minute pending-email cookie. |
| GET | `/api/auth/github` | Redirect to GitHub. Optional `?next=/join`. |
| GET | `/api/auth/github/callback` | Finish OAuth and set the session cookie. |
| POST | `/api/auth/logout` | Clear the session cookie. |
| POST | `/api/auth/verify/request` | Body `{"email":"you@uwo.ca"}`. |
| POST | `/api/auth/verify/confirm` | Body `{"email":"you@uwo.ca","code":"123456"}`. |
| GET | `/api/me` | The signed-in student, including onboarding state. `endorsed` lists the logins they endorse. |
| PATCH | `/api/me` | Profile fields. `{ faculty, program }` still works. |
| POST | `/api/me/onboarding/complete` | Marks onboarding complete after verification and a primary program. This is the only step that puts the student on the leaderboard. If GitHub totals are missing, it tries a short public-data refresh. |
| POST | `/api/me/avatar` | PNG/JPEG/WebP up to 1 MB. Needs `SUPABASE_SERVICE_ROLE_KEY`. |
| DELETE | `/api/me/avatar` | Clears `custom_avatar_url`. |
| GET | `/api/leaderboard` | Query `period`, `faculty`, `program`. Filters match primary or secondary. Reads stored scores only. It does not call GitHub. Database failures return 503. The response is the same for every visitor, so `endorsedByMe` is always false. Use `endorsed` from `/api/me`. |
| GET | `/api/profiles/{login}` | Public profile JSON, the same for every visitor. |
| GET | `/api/users/{login}` | Same public profile JSON. |
| POST | `/api/profiles/{login}/endorse` | Toggle an endorsement. |
| POST | `/api/battles` | Two random profiles, excluding the voter. |
| GET | `/api/battles/{id}` | That pair. |
| POST | `/api/battles/{id}/vote` | Body `{"winnerLogin":"octocat"}`. |
| GET | `/api/cron/github-refresh` | Nightly job. Requires the cron secret. |

`period` is `7d`, `30d`, `1y`, or `all` (the default). `faculty` and `program` accept a slug or a display name.

Battle rules: the voter must have finished onboarding, must not be one of the two profiles, and can vote once. The same voter cannot score the same pair again on the same UTC day. A new student needs two other finished profiles before a battle can open.

## Faculties

The catalog is in [`data/faculties.json`](data/faculties.json). It lists Western faculties and programs used by Git Rank, with aliases for autocomplete. Dual degrees such as Computer Science + HBA are first-class search results. Every faculty includes Other.

Computer Science is under Science. Software Engineering is under Engineering because Western offers that program there.

## Data

SQL for Supabase Postgres (free tier) lives in [`supabase/migrations/20261212120000_init.sql`](supabase/migrations/20261212120000_init.sql). Then run [`supabase/migrations/20261222180000_profile_onboarding.sql`](supabase/migrations/20261222180000_profile_onboarding.sql). The second file is safe to re-run. [`supabase/migrations/20261223000000_verified_email_user_index.sql`](supabase/migrations/20261223000000_verified_email_user_index.sql) is an optional index, and the app works the same without it. The app does not apply migrations, and nothing in this repo connects to a remote database.

Row level security is enabled and there are no policies. The anon key cannot read or write these tables. Do not turn row level security off, and do not add a policy for `anon`. The app uses `DATABASE_URL` (the database owner connection), which bypasses row level security. Use the transaction pooler (port 6543). The client disables prepared statements and pipelining, uses at most three connections per function instance, and times out stalled queries so a serverless request cannot hang on a dead pooler socket.

The anon key is not used. `SUPABASE_SERVICE_ROLE_KEY` is optional and server-only: set it with `SUPABASE_URL` to upload profile photos to the public `avatars` bucket. If it is unset, `POST /api/me/avatar` returns 501 and the student can keep a GitHub photo or paste an https URL. Do not put the service role key in git, and do not put it in a `NEXT_PUBLIC_` variable.

## Caching

| What | Where | For how long |
| --- | --- | --- |
| Leaderboard and profiles | Vercel CDN | 30 seconds, then up to 5 minutes stale while it refreshes |
| The full board for each period | Next.js Data Cache, shared by every function instance. Faculty and program filters are cut from it. | 30 seconds |
| Faculties and program search | Vercel CDN and the browser | A day, and 5 minutes |
| Leaderboard, profiles, and `/api/me` | Browser memory, until the tab reloads | Drawn at once, and refreshed in the background when older than 30 or 60 seconds |

Finishing onboarding, editing a profile or photo, endorsing, voting, and the nightly job all purge the `uwogitrank-public` tag. That clears the CDN and the Data Cache together, so a new student does not wait for either to expire. Any new write that changes the board must call `deps.publicCache.purge()`. `/api/me`, errors, and everything else that depends on the viewer are `no-store`.

The CDN lifetime is in `Vercel-CDN-Cache-Control`, not `Cache-Control`. felixjeong.com proxies this app from another Vercel project, and a purge here cannot clear a copy held there.

`vercel.json` runs functions in `pdx1` because the Supabase project is in `us-west-2`. If the database moves, move the functions with it.

Tests use an in-memory store. They do not need Postgres, Supabase, GitHub, or a network connection.

## Nightly GitHub job

`vercel.json` schedules `GET /lab/uwogitrank/api/cron/github-refresh` at `0 7 * * *` (07:00 UTC). Vercel calls cron paths as written and does not add `basePath`, so the path in `vercel.json` includes the prefix. On the Hobby plan, Vercel runs a cron at most once a day, and it may run any time during that hour. In Toronto that is 2:00am to 2:59am while Eastern Standard Time is in effect, and 3:00am to 3:59am while Eastern Daylight Time is in effect.

Vercel sends `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is set. If the secret is missing, the route refuses every call. A wrong secret is rejected. The secret is never accepted from the query string.

The route reads public GitHub data only. Private repositories are dropped even if a token can see them. Stars come from the public repo list (`type=owner`, forks removed). Merged PRs come from search (`author:LOGIN is:pr is:merged is:public`). Search totals at or above 1,000 are flagged `mergedPrsCapped` because that API stops being exact there. Commits walk GitHub's contribution collection from the account creation date in chunks shorter than a year, and keep commits only in public repos with at least 3 stars. A year window that returns 100 repositories is flagged `commitsCapped` (the field caps at 100). Commit counts follow GitHub's own contribution rules (the commit email has to be linked to the account).

The function may run for up to 300 seconds, which is the Hobby maximum. It pauses about 2.1 seconds before each search call so it stays near the search rate limit of 30 requests a minute. If students remain, it calls itself on `APP_URL` (HTTPS, or HTTP only for localhost) up to 30 times. A lock stops a second run from overlapping. Students whose fetch already succeeded or failed today are skipped until the next UTC day. A failed fetch does not wipe the last good totals and does not write a snapshot.

Only students who finished onboarding are refreshed.

## Email

Sending sits behind `VerificationEmailSender`. When `EMAIL_PROVIDER` is unset, the app does not send. The request still stores a hashed code and the response says `provider_unset`.

A Resend adapter exists for later (`EMAIL_PROVIDER=resend`, plus `RESEND_API_KEY` and `RESEND_FROM`). It is not called unless those are set. Resend's free tier is enough.

Local only: set `DEV_CODE_SINK=1` (and not production). The code is written to `.local/verification-codes.json`, which is gitignored, and `GET /api/dev/verification-code?email=you@uwo.ca` returns it. The sink is forced off when `NODE_ENV` or `VERCEL_ENV` is `production`, even if the flag is set. The code is never written to logs. The normal verify response never includes the code.

`ALLOW_MEMORY_STORE=1` uses an in-memory database for local clicking around. It is also forced off in production. Data disappears when the process stops. Production requires `DATABASE_URL`.

## Tests

From the repository root:

```bash
npm ci
npm test
npm run typecheck
npm run build
```

`npm test` covers the score formula, ELO, endorsements, snapshot deltas, sign-in, the cron guard, the GitHub response parser, the base path helpers, cache headers and purges, the browser cache, and the screens and onboarding rules. None of those tests open a network connection. `npm run typecheck` generates the Next.js route types, then runs `tsc`.

## Local development

```bash
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000/lab/uwogitrank. Set `ALLOW_MEMORY_STORE=1` to click around without a database, and `DEV_CODE_SINK=1` to read verification codes locally.

## External setup

These services are set up outside the repository. None of them needs a paid plan.

### 1. GitHub OAuth App

Create an OAuth App (free) on the GitHub account that should own it.

- Homepage URL: `https://felixjeong.com/lab/uwogitrank`
- Authorization callback URL: `{APP_URL}/api/auth/github/callback`, where `APP_URL` includes the base path
  - Local: `http://localhost:3000/lab/uwogitrank/api/auth/github/callback`
  - Vercel host: `https://uwogitrank.vercel.app/lab/uwogitrank/api/auth/github/callback`
  - Public: `https://felixjeong.com/lab/uwogitrank/api/auth/github/callback`
- Scopes: `user:email` and `read:user`. `user:email` is what proves a verified `@uwo.ca` address. `read:user` is what reads the GitHub login.

The session cookie belongs to whichever host finishes the callback, so in production set `APP_URL=https://felixjeong.com/lab/uwogitrank` and register the public callback. A GitHub OAuth App has one callback URL. Use a second OAuth App for local development.

Put the client id in `GITHUB_CLIENT_ID` and the client secret in `GITHUB_CLIENT_SECRET` on the Vercel project.

### 2. A token or GitHub App for the nightly public-data job

Create either a fine-grained personal access token or a GitHub App installation token. Public repository read is enough. Do not grant private repository access.

Put it in `GITHUB_TOKEN`. The cron route sends it only as a Bearer token to `api.github.com`. The job still ignores private repos if the token can see them.

### 3. Supabase project, and where the URL and keys go

Use a free Supabase project. In the SQL editor, run [`supabase/migrations/20261212120000_init.sql`](supabase/migrations/20261212120000_init.sql) once, then [`supabase/migrations/20261222180000_profile_onboarding.sql`](supabase/migrations/20261222180000_profile_onboarding.sql).

In the Vercel project's server environment:

- `SUPABASE_URL`: the project URL, `https://PROJECT.supabase.co`. The app records this so you can see which project it is. It does not call the Supabase HTTP API.
- `DATABASE_URL`: the Postgres connection string from Project Settings, Database, using the transaction pooler (port 6543). The password inside that URL is the database secret.
- `DATABASE_SSL=require`

Do not paste the anon key or the service role key. This backend talks to Postgres directly and does not use them. If you ever store the service role key, keep it server-only.

### 4. Email provider decision

Leave `EMAIL_PROVIDER` empty until a provider is chosen. Empty means the app does not send mail. Students with a verified `@uwo.ca` address already on their GitHub account can still join. Everyone else cannot finish the code step until a provider exists.

To use Resend (free tier), set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `RESEND_FROM` to a sender Resend has verified. Do not buy a paid plan.

## Environment variables

See [`.env.example`](.env.example). Generate these yourself (long random strings). They are not vendor accounts:

- `SESSION_SECRET` signs the session cookie (httpOnly, 14 days).
- `CODE_PEPPER` hashes verification codes.
- `CRON_SECRET` is the Bearer token Vercel sends to the nightly route.

Also set `APP_URL` to the URL the browser actually uses, because the GitHub callback is built from it. `PUBLIC_APP_URL` defaults to `https://felixjeong.com/lab/uwogitrank` and is only used for share links. Both get `/lab/uwogitrank` appended when given a bare origin.

Copy `.env.example` to `.env.local` for `npm run dev`. Do not commit real values.
