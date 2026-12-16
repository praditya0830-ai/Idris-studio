# Accounts stage 1 in Studio (L5 of 15 Dec 2026)

The Studio talks to the solver's stage-1 account routes (`GET /v1/account/config`, `GET /v1/account`,
`GET/POST /v1/account/designs`). The backend code and its environment variables live in `Idris-ai`
(`docs/accounts-stage1.md`).

## Off by default

On load, `account.js` asks `GET /v1/account/config` (using the same `?api=` base as the rest of Studio). Only an
explicit `{enabled: true}` answer shows the **Sign in** button in the header. Without it there is no button, no
Clerk script element and no call with a token. If the config request fails, the page stays in that disabled state.

## When enabled

- The sign-in button appears next to Appearance. Nothing is loaded from Clerk's CDN until the engineer clicks it.
- Clerk JS is loaded with the public `publishable_key` from `/v1/account/config` (never a secret key). A test or a
  page that already provides `window.Clerk` uses that object instead of the CDN.
- Clicking Sign in calls `Clerk.openSignIn()`. After sign-in the Clerk session token is sent as
  `Authorization: Bearer <token>` to `GET /v1/account`.
- The account panel saves the current part through `POST /v1/account/designs`, lists saved designs through
  `GET /v1/account/designs`, and signs out with `Clerk.signOut()`.
- `window.IDRIS_ACCOUNT` exposes `config()`, `state()`, `signIn()`, `signOut()`, `getToken()`, `saveDesign()`,
  `listDesigns()`, `fetchAccount()`, and `refresh()` for tests and diagnostics.

The API keys are set by Arya on Render. No real Neon or Clerk key is in this repository or its tests.

## Test

`tests/account-stage1.spec.mjs` blocks every external host, mocks `/v1/account*` with fetch, and provides a test
Clerk object. It checks disabled (no button/Clerk/authed call), enabled without Clerk (button appears, no CDN
request), and the full sign-in/save/sign-out flow with the Bearer token. It is part of the Studio gate in
`.github/workflows/studio-tests.yml`.


## Clerk script version

`account.js` loads Clerk from a pinned exact version: `@clerk/clerk-js@5.61.0` (no floating `@5`).
To upgrade, check the release notes, change `CLERK_SCRIPT` to the new exact `5.x.y`, run `tests/account-stage1.spec.mjs`, and update this line.
