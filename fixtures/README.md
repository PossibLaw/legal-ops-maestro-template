# Sample data

`smoke-fixture.json` is synthetic data (a made-up "Alex Morgan"): five work buttons from the
Commercial Contracting template and twelve entries over seven UTC days, with onboarding marked
complete. It lets you see a full dashboard without tracking for a week.

Load it: extension **Settings** > **Import JSON...** > choose this file. Importing replaces
your local data, so export first if you have any.

Expected result (check with `node fixtures/verify-fixture.mjs`):

| Metric | Value |
| --- | --- |
| Total hours | 13.0 |
| Tracked days | 7 |
| Entries | 12 |
| Archetype | Clause Cartographer (Contract Lifecycle Specialist) |
| Top category | 7, Practice Operations |

If you change the scoring in `extension/shared/scoring.js` or the archetypes in
`extension/shared/archetype.js`, rerun the script to see how the result moves.
