# 01 - interview questions with model answers

Twenty-eight questions in four groups. Every technical answer names a file and line from this repository.

## Screening (7)

### S1. Walk me through the data model. (junior)

Five models in `prisma/schema.prisma`. `User` (line 10) owns `Project` (line 21) through `ownerId`. A `Project` has `Column[]`, `Ticket[]` and `ProjectMember[]`. `Column` (line 41) carries an integer `position` with `@@unique([projectId, position])` at line 53. `Ticket` (line 72) has both a `projectId` and a `columnId`, which is a denormalization that matters later, plus its own integer `position` that is only indexed (`@@index([columnId])`, line 92) and deliberately not unique. `TimeEntry` (line 96) belongs to a `Ticket` and has `startTime DateTime`, `endTime DateTime?`, `duration Int?`, `notes String?`, `isManual Boolean`. The nullable `endTime` is the whole state machine: null means the timer is running.

### S2. Where does a request to stop a timer actually go? (junior)

`POST /api/time-entries/:entryId/stop` hits `app/api/time-entries/[entryId]/stop/route.ts`, which is three lines: it imports `createStopTimerHandler` and exports `export const POST = createStopTimerHandler()` at line 3. The factory lives at `lib/time-entry-handlers.ts:39`. It awaits `params`, runs `parseStopInput(await req.json())` (line 43), calls `stopRunningEntry` in `lib/time-entry-service.ts:4`, and maps the returned discriminated union to 404 (line 45), 409 (line 46) or 200 (line 47).

### S3. Which layer validates input, and why there? (junior)

`lib/time-entry-validation.ts`, called from the handler before any Prisma call. It is pure, has no Prisma import, and throws `InputError` (line 4), whose `status` field is 400. Putting it in front of persistence means the boundary is unit-testable without a database, which is exactly how `tests/time-entry-validation.test.ts:10-46` tests it. The client layer does not validate: `hooks/useTimeEntries.ts` only invalidates React Query keys after a mutation, so a disabled button is never proof of correctness.

### S4. What are the two legal states of a `TimeEntry`? (junior)

Running: `endTime === null` and `duration === null`. Completed: `endTime` is an instant on or after `startTime`, and `duration` is a non-negative integer of seconds. There is no third state, and the code defends that: `createPatchEntryHandler` returns 409 `RUNNING_TIMER` when a caller sends `duration` for a row whose `endTime` is null (`lib/time-entry-handlers.ts:62-64`).

### S5. How does the API report errors? (mid)

`lib/api-errors.ts:5` exports `safeErrorResponse(error, fallback)`. Line 6 checks `error instanceof InputError || error instanceof SyntaxError`; line 8 returns the `InputError` message verbatim, the literal string `"Invalid JSON"` for a `SyntaxError`, and the caller-supplied `fallback` for anything else; line 9 picks 400 or 500. So a driver exception becomes `{ error: { message: "Failed to create time entry" } }` with no SQL text, which `tests/time-entry-validation.test.ts:130` asserts by deep-equality.

### S6. Is that consistent across the whole API? (mid)

No, and I would say so in an interview. Only the five repaired routes use `safeErrorResponse`. `app/api/projects/[projectId]/tickets/route.ts:24` still does `error instanceof Error ? error.message : "Failed to fetch tickets"` and returns that in a 500 body, which is the exact leak the repair removed elsewhere. The repair was deliberately bounded to the timer and move paths.

### S7. How is the current user resolved? (mid)

It is not, in any trustworthy sense. `app/api/reports/project-summary/route.ts:4-8` defines `getCurrentUserId()` as `prisma.user.findFirst()`, and `TimeEntry` has no user relation (`prisma/schema.prisma:96-111`). That is why the timer policy is application-wide, and why the repair did not fake an actor parameter.

## Deep-dive (10)

### D1. Describe the bug the manual-entry route had. (mid)

The original guard was `if (!body.startTime || !body.endTime || !body.duration)` (`astraupskill/snapshots/app__api__tickets__[ticketId]__time-entries__route.ts.txt:37`). Two failures in one line. A valid zero-second entry, `duration: 0`, is falsy and was rejected with 400. Meanwhile `"not a date"` is truthy, so it passed and reached `new Date(body.startTime)` at line 47, producing an Invalid Date that Prisma then stored or rejected at the driver level. Line 50 also did `notes: body.notes || null`, which silently turned the empty string into null. The replacement is `parseManualEntry` (`lib/time-entry-validation.ts:37`), which derives `duration` only when the field is absent (line 45) and preserves `""` because it branches on `undefined`/`null` explicitly (line 46).

### D2. Why `updateMany` and not `update` in the stop path? (mid)

`lib/time-entry-service.ts:11`: `updateMany({ where: { id: entryId, endTime: null }, data: {...} })`. `update` requires a unique `where` and would take only `id`, so it would write unconditionally. `updateMany` accepts a non-unique predicate and returns a count, which makes the write itself the condition. Line 12 is `if (result.count !== 1) return { kind: "conflict" as const }`. The database evaluates `endTime IS NULL` at write time, so there is no gap between the check and the write.

### D3. Then what is the `findUnique` on line 5 for? (mid)

Message quality only. It lets the route distinguish 404 "Time entry not found" from 409 "Timer is already stopped" (`lib/time-entry-handlers.ts:45-46`). It is not the guarantee, and I would say that explicitly, because the tempting wrong answer is that the read prevents the race. `tests/time-entry-validation.test.ts:79-88` covers both paths separately, including a fake whose `updateMany` returns `{ count: 0 }` with a still-running read.

### D4. What breaks if I delete `endTime: null` from line 11? (mid)

The losing stop starts winning. Both requests match the row by id, both write, and the second overwrites the first `endTime` and `duration`. The named failure is in `astraupskill/05-PRACTICE.md` exercise 12: the case "stop service distinguishes missing, already stopped, lost update, and reversed end" fails, because its `lost` fake (line 85) returns `{ count: 0 }` only because of the predicate. The SQLite harness case "the second stop of the same running entry loses the compare-and-set" (`tests/board-service.integration.test.ts:114`) asserts the stored `endTime` is still `2025-01-01T10:00:05.000Z` after a second stop at 10:01:00.

### D5. Walk me through `moveTicket`. (mid)

`lib/board-service.ts:9`. Everything is inside one `prisma.$transaction` opened at line 10 and all reads go through `tx`. Line 11 reads the ticket, line 14 reads the target column selecting only `id` and `projectId`, line 15 rejects when `target.projectId !== ticket.projectId`. Line 17 reads the source column's tickets ordered by `position asc, id asc`, so ties are deterministic. Line 21 short-circuits a same-column same-index move and returns without issuing a single update. Line 30 clamps the requested index with `Math.min(Math.max(requestedPosition, 0), targetRemaining.length)`, line 31 splices the ticket in, then lines 37-39 park every affected row at a descending negative position and lines 41-47 rewrite contiguous positions, attaching `columnId` to the moved row at line 46 when the column changed.

### D6. Why the negative parking pass? (mid)

`Ticket.position` has no unique constraint, but the rewrite still has to be safe against a future one and against ordering assumptions mid-transaction. Writing rows one at a time straight to their final positions means an intermediate state where two rows share a position. Parking at -1, -2, -3 first guarantees no intermediate row holds a value the final pass is about to assign. The cost is honest and named in `astraupskill/VERIFICATION.md`: roughly 2N updates for a move inside a column of N tickets, about 2(N+M) across two columns, all in one transaction.

### D7. What did the original move route do instead? (mid)

`astraupskill/snapshots/app__api__tickets__[ticketId]__move__route.ts.txt:26-74` used relative arithmetic: `updateMany` with `position: { decrement: 1 }` or `{ increment: 1 }` over a range, then a final `update` setting `columnId` and `position` to the requested value. It never read the target column, so there is no line in it comparing project ids. Moving a ticket into another project's column was accepted and wrote across the tenant boundary. It also trusted `body.position` unclamped, so position 999 produced a gap rather than an append.

### D8. Why is `parseInstant` a regex rather than `new Date()`? (mid)

`lib/time-entry-validation.ts:11` pins the shape to `YYYY-MM-DDTHH:MM:SS[.mmm](Z|±HH:MM)`. `new Date()` accepts `"2025-01-01 10:00:00"` with no zone and silently applies server-local time, which makes stored durations depend on where the process runs. Line 24 then re-checks the calendar, including the leap-year branch computed at lines 20-22, so `"2025-02-29T10:00:00Z"` is a 400 instead of rolling to 1 March. The honest trade-off: this is stricter than ISO-8601 in full, it caps fractional seconds at three digits, and any client formatting dates by hand rather than with `toISOString()` will get a 400.

### D9. Why does `startTimer` read the ticket outside the transaction? (mid)

`lib/time-entry-service.ts:18` does `findUnique` on `Ticket` before line 20 opens `$transaction`. A missing ticket is a 404 that needs no write, and opening a transaction to discover it holds a SQLite connection for nothing. `tests/time-entry-validation.test.ts:107` is the test that pins this: its fake sets `transactionOpened = true` inside `$transaction` and the assertion is `assert.equal(transactionOpened, false)`. What is inside the transaction is the pair that matters: `findFirst({ where: { endTime: null } })` at line 21 and the `create` at line 23.

### D10. That `findFirst` has no user filter. Is that a bug? (mid)

It is a limitation, not an oversight. Any running row anywhere blocks a new start, and the 409 body returns `runningTicketId` so the UI can point at it (`lib/time-entry-handlers.ts:30`). Filtering by user is impossible without a `userId` on `TimeEntry`, and adding one changes the schema, the seed, both report routes and the API contract. The strong answer is to name the fix as a migration, not to pretend the check is per user.

## Behavioral (5)

### B1. Tell me about a time you found a bug that tests did not catch. (junior)

Situation: the manual time-entry endpoint rejected legitimate submissions. Task: find out why, with no failing test. Action: I read the guard, `if (!body.startTime || !body.endTime || !body.duration)`, and recognised a truthiness check on a numeric field where 0 is meaningful. I wrote the case first, `{ startTime, endTime, duration: 0, notes: null }`, then replaced the guard with `parseManualEntry`. Result: that case opens "manual input preserves zero duration and explicit null notes" (`tests/time-entry-validation.test.ts:10`), and the suite went from 13 to 17 cases, 0 failures.

### B2. Describe a change where you chose a smaller scope than you were tempted to. (mid)

Situation: the codebase has no real identity; `getCurrentUserId()` is `prisma.user.findFirst()`. Task: decide whether to add ownership checks to the timer routes. Action: I did not. Threading an actor parameter through routes with no `userId` column on `TimeEntry` produces checks that always pass and read like security. I documented it as a required migration and shipped the checks the schema can enforce: state (`endTime: null`) and project scope (`target.projectId !== ticket.projectId`). Result: the one ownership check that exists is tested at two levels, `tests/time-entry-validation.test.ts:156` and `tests/board-service.integration.test.ts:103`.

### B3. Tell me about a test that surprised you. (mid)

Situation: I wrote a hand-rolled Prisma fake for the move route test and the assertion on `sourceColumnId` failed. Task: work out whether the service or the fake was wrong. Action: the fake returned live references from `findUnique`, so a later `tx.ticket.update` mutated the very `ticket` object the service had read at `lib/board-service.ts:11`. Real Prisma returns detached rows. Result: the fake now clones (`tests/time-entry-validation.test.ts:274-276`, with the reason written in as a comment) and the test passes for the right reason. The lesson is that a double must match the contract of the thing it replaces, not just its method names.

### B4. When did you change behavior you knew would break a client? (mid)

Situation: the original stop route returned 400 for both a missing entry and an already-stopped one (`astraupskill/snapshots/app__api__time-entries__[entryId]__stop__route.ts.txt:17-22`). Task: give conflict and not-found distinct semantics without silently breaking the board UI. Action: I split them into 404 and 409 with a machine-readable `code: "TIMER_ALREADY_STOPPED"`, added `TIMER_ALREADY_RUNNING` on start and `RUNNING_TIMER` on PATCH, and wrote the breaking change into the "Known strictness and cost" section of `astraupskill/VERIFICATION.md`. Result: any client branching on `status === 400` is named in the docs rather than discovered in production.

### B5. Tell me about verifying work you could not fully verify. (mid)

Situation: the fast tests use partial fakes, which prove nothing about real transactions or locking. Task: close as much of that gap as I honestly could. Action: I wrote `tests/board-service.integration.test.ts`, which per case creates an `mkdtemp` directory, copies `prisma/schema.prisma` with an absolute `file:` URL (a literal schema URL is not overridden by `DATABASE_URL`), pushes it with `node node_modules/prisma/build/index.js`, and constructs `new PrismaClient({ datasourceUrl })` on the same file. Result: 4 cases passing in about 150 seconds, gated behind `APPMAKERTRACK_INTEGRATION=1` so `npm test` still reports `# pass 17 / # skip 4`. I still say out loud that this is single-process SQLite, so multi-writer behavior is unproven.

## Interviewer follow-ups (6)

### F1. You said 409 for a second stop. Why not 200 and call it idempotent? (mid)

Because stopping is not idempotent here. The second request carries its own `endTime`, and honouring it would rewrite a committed duration; a 200 would tell the caller its value was stored when the stored value is the winner's. `tests/board-service.integration.test.ts:129-133` asserts that: after a second stop at 10:01:00 the row still reads 10:00:05 and `duration` 5. A same-column same-index move, by contrast, is genuinely idempotent and returns `moved` with zero updates (`lib/board-service.ts:21-23`).

### F2. You mentioned the re-read on line 13. Does it guarantee the returned row? (mid)

No. Between the `updateMany` on line 11 and the `findUnique` on line 13 another request can PATCH notes or duration, so the response can show a row that is already newer than the write this request made. It is guaranteed to be completed, because line 14 returns a conflict unless `completed?.endTime` is set, but it is not a byte-identical replay of the write. Returning the `updateMany` result is not an option since it only yields a count.

### F3. Unknown fields are rejected. Is that not hostile to older clients? (mid)

It is a real cost. `lib/time-entry-validation.ts:40-41` throws on any key outside `allowedManualFields` (line 1), so `{ startTime, endTime, debug: true }` is a 400 rather than a degraded success. The benefit is that a typo such as `note` for `notes` fails loudly instead of silently dropping data. With external consumers I would keep the strictness but version the endpoint rather than widen the allow-list quietly.

### F4. Why is `duration` bounded at 2 147 483 647? (junior)

`MAX_PERSISTED_SECONDS` at `lib/time-entry-validation.ts:2` matches the SQLite/Prisma signed `Int` that backs `TimeEntry.duration` (`prisma/schema.prisma:100`). Line 33 rejects anything above it, so an interval longer than roughly 68 years is a 400 rather than a silently truncated row. Zero stays valid, which is the whole point of the original bug.

### F5. Your route files are two lines. What did that buy, and what did it not? (mid)

It bought response-level tests. `createStopTimerHandler(database = prisma)` (`lib/time-entry-handlers.ts:39`) defaults to the singleton from `lib/db.ts:7`, so production is unchanged, while a test calls `createStopTimerHandler(fake)(request, { params })` and asserts a real `NextResponse` status and body, as at `tests/time-entry-validation.test.ts:194`. What it did not buy is any evidence about SQLite transactions, connection pooling or locking. A fake has no rollback engine. That is what the temp-database harness exists for.

### F6. If you had one more day, what would you do? (mid)

Add `userId` to `TimeEntry` with a migration and backfill, resolve the actor from a real session instead of `prisma.user.findFirst()`, and scope the running-timer check at `lib/time-entry-service.ts:21` to that user. Then apply `safeErrorResponse` to the untouched routes, starting with `app/api/projects/[projectId]/tickets/route.ts:24`.
