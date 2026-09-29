# 06 - flashcards

Thirty-six pairs. Cover the right column.

| Question | Answer |
| --- | --- |
| What makes a `TimeEntry` "running"? | `endTime === null` (and `duration === null`). `prisma/schema.prisma:99-100`. |
| Which Prisma call is the compare-and-set in the stop path? | `updateMany({ where: { id: entryId, endTime: null }, ... })`, `lib/time-entry-service.ts:11`. |
| What does `result.count !== 1` mean and what status does it produce? | Another request completed the row first; `lib/time-entry-service.ts:12` returns `conflict`, mapped to 409 at `lib/time-entry-handlers.ts:46`. |
| The error `code` string for a second stop? | `TIMER_ALREADY_STOPPED`. |
| The error `code` string for starting while another timer runs? | `TIMER_ALREADY_RUNNING`, with `runningTicketId` alongside it, `lib/time-entry-handlers.ts:30`. |
| The error `code` for editing duration on a running entry? | `RUNNING_TIMER`, 409, `lib/time-entry-handlers.ts:63`. |
| What did the original stop route return for a missing entry? | 400, same as already-stopped, `astraupskill/snapshots/app__api__time-entries__[entryId]__stop__route.ts.txt:17-22`. |
| Why is the `findUnique` at `lib/time-entry-service.ts:5` not the concurrency guarantee? | It only separates 404 from 409; the row can change between the read and the write. |
| What was wrong with `if (!body.duration)`? | `0` is falsy, so a valid zero-second entry was rejected, while a non-numeric truthy value passed. Snapshot line 37. |
| The constant bounding `duration`? | `MAX_PERSISTED_SECONDS = 2_147_483_647`, `lib/time-entry-validation.ts:2`. |
| Which three things does `parseSeconds` reject? | Non-numbers, non-safe-integers or negatives, and values above the Prisma `Int` max. Line 33. |
| What does `parseInstant` require that `new Date()` does not? | A full ISO string carrying a timezone, at most three fractional digits, and a real calendar date. Regex at line 11, calendar check at line 24. |
| Why is `"2025-02-29T10:00:00Z"` a 400? | 2025 is not a leap year; `daysInMonth` is 28 at `lib/time-entry-validation.ts:20-22` and line 24 rejects `day > daysInMonth`. |
| What happens to `{ startTime, endTime, debug: true }`? | 400, `unknown field: debug`. `lib/time-entry-validation.ts:40-41`. |
| Difference between omitted `notes` and `notes: null` on stop? | Omitted leaves the column untouched (the key is absent from `data`); explicit null clears it. `lib/time-entry-service.ts:11`. |
| Which assertion proves the omitted-notes behavior? | `assert.equal(Object.hasOwn(calls[0].data, "notes"), false)`, `tests/time-entry-validation.test.ts:75`. |
| What does `parseStopInput` do with a null or undefined body? | Returns `{ endTime: undefined, notes: undefined }` rather than throwing. Line 51. |
| What does `parseEntryPatch` do with `{}`? | Throws `InputError("patch must include duration or notes")`, line 76, so 400. |
| Which line rejects a cross-project ticket move? | `lib/board-service.ts:15`, `target.projectId !== ticket.projectId`. |
| What status does an `invalid-target` result become? | 400, "Target column must belong to the ticket project", `lib/time-entry-handlers.ts:96`. |
| Why are parking positions negative? | So no intermediate row holds a value the final contiguous rewrite is about to assign. `lib/board-service.ts:36-39`. |
| How many updates does a same-column, same-index move issue? | Zero. `lib/board-service.ts:21-23` returns before any write. |
| Roughly how many writes does a cross-column move cost? | About 2(N+M): parking every affected row, then rewriting both sides. |
| What does line 30 of `lib/board-service.ts` do? | Clamps the requested index to `[0, targetRemaining.length]`, so position 99 appends instead of leaving a gap. |
| Why does `findMany` order by `position` **and** `id`? | `Ticket.position` has no unique constraint, so ties need a deterministic tiebreak. `lib/board-service.ts:17`. |
| Which position column *is* unique? | `Column`: `@@unique([projectId, position])`, `prisma/schema.prisma:53`. |
| Why does `startTimer` read the ticket before opening the transaction? | A missing ticket is a 404 needing no write. Pinned by "start service rejects a missing ticket before opening a write transaction", `tests/time-entry-validation.test.ts:107`. |
| What predicate blocks a new timer, and what is missing from it? | `{ endTime: null }` with no user filter, `lib/time-entry-service.ts:21`. `TimeEntry` has no `userId`. |
| What does `safeErrorResponse` return for a `SyntaxError`? | 400 with the literal body `{ error: { message: "Invalid JSON" } }`, `lib/api-errors.ts:8`. |
| What does it return for an unexpected error? | The caller's `fallback` string with status 500; driver text is logged only. |
| Which route still leaks `error.message` in a 500? | `app/api/projects/[projectId]/tickets/route.ts:24`, outside the repaired set. |
| What is the signature that makes routes testable? | `createStopTimerHandler(database = prisma)` and siblings, `lib/time-entry-handlers.ts`. The default keeps production on the `lib/db.ts:7` singleton. |
| What shape must a test pass as `params`? | A Promise: `{ params: Promise.resolve({ entryId: "e1" }) }`, because Next.js 15 awaits it at `lib/time-entry-handlers.ts:42`. |
| Why must a Prisma fake return clones? | Real Prisma returns detached rows; a live reference lets a later `update` mutate a row the service already read. Comment at `tests/time-entry-validation.test.ts:274-275`. |
| What does `npm test` report? | `# pass 17 / # skip 4`; the skips are the SQLite harness without `APPMAKERTRACK_INTEGRATION=1`. |
| Why does the harness write a copy of `prisma/schema.prisma`? | The schema `url` is a literal `"file:./dev.db"`, which `DATABASE_URL` does not override. `tests/board-service.integration.test.ts:38-39`. |
