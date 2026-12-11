# Lagos Island Constituency 2 results

A voting and results site for the SATTA House of Assembly election. The ballot covers 10 wards, up to 36 units per ward, and nine parties.

- [Public ballot](https://lagos-island-results.vercel.app/)

Voters enter a Nigerian mobile number and select one party. The number is normalized and checked against prior submissions. It is stored as a keyed hash in a separate table from the ballot. A database transaction records the ballot and claims the number together. There are no SMS messages, and the app does not verify number ownership.

Results are read-only and refresh every five seconds. The workbook view follows the original 11-sheet template. The owner uses a private access key and can issue or revoke individual viewer links. A viewer needs their private link and the email assigned to it. The site does not send an invitation email or verify the inbox.

## Stack

The front end uses HTML, CSS, and JavaScript. A Vercel Node.js function serves the forms and results API. Supabase Postgres stores reports, ballots, and viewer permissions. Database operations run through server-only functions.

- `api/site.js` is the deployment entry point.
- `src/` contains voting, result queries, and private-link handling.
- `assets/` contains the public forms, workbook view, and original Excel template.
- `supabase/migrations/` contains the database changes. The linked Supabase project applies migrations from `main`.

## Local development

Apply the migrations to a development Supabase project and set these environment variables in your local Vercel environment. Run `vercel dev` using the Vercel CLI. Keep all server keys and access credentials out of Git.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_BACKEND_KEY` | Server-only Supabase credential |
| `VOTER_HMAC_SECRET` | Stable secret used for phone-number deduplication and rate limits |
| `VOTING_OPEN` | Set `true` to accept ballots |
| `PUBLIC_BALLOT_MODE` | Set `true` to show the ballot at the homepage even when voting is closed |
| `OWNER_KEY_HASH` | SHA-256 hex digest of the private owner key |
| `RESULTS_SESSION_SECRET` | Independent secret used to sign results sessions |

Keep `VOTER_HMAC_SECRET` stable while voting is open. Rotating it would change the deduplication hashes. Keep viewer links private. Anyone who has a link and its assigned email can use it before it is revoked.
