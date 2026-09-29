# 05 — practice

1. Classify these manual bodies as accepted or rejected: `{startTime:T,endTime:T,duration:0,notes:null}`, a reversed interval, `duration:-1`, `duration:1.5`, an unknown `debug` field, and `notes:42`. Explain the status and invariant for each.

2. Given a running entry at 10:00:00Z, stop it with endTime 10:00:00Z and notes null. Predict duration, stored notes, and response status. Repeat with endTime 09:59:59Z.

3. Design a two-request stop race. Both requests read the same running row; one `updateMany` returns count 1 and the other 0. State why the second response is 409 and which endTime survives.

4. Create a PATCH matrix for a completed entry: `{duration:0}`, `{notes:null}`, `{notes:"review"}`, `{}`, `{duration:-2}`, and `{duration:"2"}`. Mark the expected result and whether a write should occur.

5. Trace start when one unrelated running entry exists. Which query finds it? Which status should the response carry? Does this prove per-user isolation?

6. Build a board fixture with project A columns A1/A2 and project B column B1. Attempt to move an A ticket to B1. Snapshot all ticket rows and assert no position or column changes.

7. For positions `[0,1,2]`, move the item at index 0 to index 2. Describe the temporary parking writes and final contiguous positions `[1,2,0]` by ticket identity. Repeat as a same-position no-op and then move across columns.

8. Write a Prisma temporary-database harness: a unique OS temp directory, a schema copy whose `url` is an absolute path into it, a `db push` against that copy, a client constructed with the same URL, and teardown in `finally`. Then compare yours with `tests/board-service.integration.test.ts`, which does exactly this - run it with `APPMAKERTRACK_INTEGRATION=1` and watch the four cases go from skipped to passing.

9. Add an error test distinguishing malformed JSON 400 from an unexpected Prisma exception 500. Assert that the latter response contains no driver message.

10. Compare `notes` omitted, `notes: null`, and `notes: "keep"` across stop and PATCH. For each, state whether the update data contains a notes key and what the resulting row should contain. This exercise catches accidental `body.notes || null` coercion.

11. Explain why a foreign target column should be rejected before any `updateMany`. Include a complete before snapshot of ticket id, project id, column id, and position. Then describe how a project-scoped response prevents unrelated tickets from being returned after a successful move.

12. **Red first.** Restore one original file from `snapshots/` and watch a test fail before you trust it.

    - Copy `snapshots/app__api__time-entries__[entryId]__stop__route.ts.txt` over `app/api/time-entries/[entryId]/stop/route.ts`.
    - The stop route test imports `createStopTimerHandler`, which the original file does not use, so first read the original and predict: which of the four assertions in "stop route handler returns 200, 404 and 409 through the injected client" would the original code violate? (Hint: what status did the original return for a missing row, and did it use `updateMany`?)
    - Now do the reversible version instead. Leave the routes alone and edit `lib/time-entry-service.ts:11`, changing `updateMany({ where: { id: entryId, endTime: null }, ... })` to `updateMany({ where: { id: entryId }, ... })`. Run `npm test`. Expected: "stop service distinguishes missing, already stopped, lost update, and reversed end" fails, because the losing request now matches a row and reports success. Restore the `endTime: null` predicate and re-run.
    - Repeat for the board: delete the `target.projectId !== ticket.projectId` check in `lib/board-service.ts:15`. Expected: both the move service case and the move route case fail, the second with a 200 where a 400 belongs.
    - Write down, for each, the exact failing assertion message. A test you have never seen fail is a test you do not yet trust.

13. Every route now has an injected-client seam (`createStopTimerHandler(database = prisma)` and friends in `lib/time-entry-handlers.ts`). Write one response-level test for the DELETE route that proves `timeEntry.delete` is never called when the row does not exist, then explain why asserting only the 404 status would be a weaker test.
