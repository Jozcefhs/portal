# School portal fixes

For every school portal issue, add a permanent automated regression case in
`tests/school-regressions/<issue>.test.mjs`. Use a separate case for each issue.
Record the starting state, staff or pupil role, branch scope, user actions in
order, and the expected visible or saved result. Use synthetic school data.
For browser interaction bugs, exercise the controls and the save or reload
path that failed. For service bugs, use the affected request or operation.

Run the case against the faulty version and confirm it fails on the reported
behaviour. Fix the issue and run the same case again. Keep both outcomes in
the change description. Reviewers check that the case reproduces the actual
report. Keep the case in the suite for subsequent releases.

Include the case with the fix. If the case was committed separately, put
`School-Fix: <issue>` in the fix commit or squash-merge message. A school-facing
change containing no school fix can instead explain why in a
`School-Nonfix: <reason>` trailer. On shared code this can identify a change
that applies exclusively to another edition. Do not use that trailer for fixes.
If a fix already reached main without its case, add the case in a follow-up
commit with `School-Fix-For: <original full commit SHA> <issue>`. Re-run the
gate before deploying.
For a genuine non-fix that omitted its explanation, use
`School-Nonfix-For: <original full commit SHA> <reason>` in a follow-up.

Run `npm run test:school-deployment` on the exact release commit before
publishing to any school, including manual releases, hotfixes and new school
projects. Use a checkout with main's history. A failed, skipped or pending
regression case blocks publication.
