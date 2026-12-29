# Lagos Island Constituency 2 results

[Lagos Island results](https://lagos-island-results.vercel.app/) collects polling unit counts for the SATTA House of Assembly election. Counters enter their first name, surname and Nigerian phone number, then select one of 10 wards, choose a unit from 001 to 036, and enter scores for all nine parties. The database accepts one report per ward and unit.

The owner uses a private key to issue or revoke links for results viewers. Each link requires its assigned email address. Share links privately because the app does not verify inbox ownership. Issuing a new link replaces the previous one for that address.

The read-only workbook combines unit reports into ten ward sheets and a final summary. It refreshes every five seconds.

The server saves a private Excel workbook after each accepted report. Owners and invited viewers see the saved Excel worksheets in a read-only browser view. The server sends only the displayed cells. Configure a private Supabase Storage bucket named `private-polling-workbook` with no public access policies. The submission history identifies each workbook version. Owners and viewers can remove a report to reopen the unit. Removed scores remain in private history and are excluded from totals.

## Stack

The front end uses HTML, CSS, and JavaScript. A Vercel Node.js function serves the forms and results API. Supabase Postgres stores reports and staff permissions. Database operations run through server-only functions.

- `api/site.js` is the deployment entry point.
- `src/` contains score entry, result queries, and private-link handling.
- `assets/` contains the staff forms, workbook view, and original Excel template.
- `supabase/migrations/` contains the database changes. The linked Supabase project applies migrations from `main`.

## Local development

Apply the migrations to a development Supabase project and set these environment variables in your local Vercel environment. Run `vercel dev` using the Vercel CLI. Keep all server keys and access credentials out of Git.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_BACKEND_KEY` | Server-only Supabase credential |
| `OWNER_KEY_HASH` | SHA-256 hex digest of the private owner key |
| `RESULTS_SESSION_SECRET` | Independent secret used to sign results sessions |
