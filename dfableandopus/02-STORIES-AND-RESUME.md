# 02 - stories and resume

## Story 1: the lost-update stop

**Situation.** `POST /api/time-entries/:entryId/stop` read the row then updated it unconditionally (`astraupskill/snapshots/app__api__time-entries__[entryId]__stop__route.ts.txt:13-36`). Two clients stopping the same entry both got a 200, and the second `endTime` overwrote the first.

**Task.** Make the running-to-stopped transition happen exactly once and give the loser an answer it can act on, without a lock or a new dependency.

**Action.** I moved the logic into `stopRunningEntry` (`lib/time-entry-service.ts:4`) and made the write a compare-and-set: `updateMany({ where: { id: entryId, endTime: null }, ... })` at line 11, with `if (result.count !== 1) return { kind: "conflict" }` at line 12. The pre-read at line 5 stayed, but only to separate 404 from 409 (`lib/time-entry-handlers.ts:45-46`), and I documented it that way rather than letting it look like the guarantee.

**Result.** Pinned at two levels: "stop service distinguishes missing, already stopped, lost update, and reversed end" (`tests/time-entry-validation.test.ts:79`) drives the `count: 0` branch with a fake, and "the second stop of the same running entry loses the compare-and-set" (`tests/board-service.integration.test.ts:114`) proves it against real SQLite, where the stored `endTime` is still `2025-01-01T10:00:05.000Z` after a second stop an hour later.

## Story 2: the cross-project ticket move

**Situation.** The move endpoint took a `columnId` from the body and wrote it onto the ticket. It read the ticket (`astraupskill/snapshots/app__api__tickets__[ticketId]__move__route.ts.txt:13`) but never the target column, so a ticket could be moved into another project's column. It also trusted `body.position` verbatim, leaving gaps.

**Task.** Enforce the project boundary and restore contiguous positions without changing the response shape.

**Action.** I extracted `moveTicket` (`lib/board-service.ts:9`), put every read and write inside one `$transaction` on the `tx` client, added the check at line 15 (`target.projectId !== ticket.projectId` returns `invalid-target`, mapped to 400 at `lib/time-entry-handlers.ts:96`), clamped the insertion index at line 30, and rewrote positions in two passes: negative parking at lines 37-39, then contiguous 0..n-1 at lines 41-47. The success response is scoped to `result.projectId` (`lib/time-entry-handlers.ts:98-102`).

**Result.** "move service validates target scope and clamps positions while returning contiguous rows" (`tests/time-entry-validation.test.ts:156`) snapshots the board with `structuredClone` and asserts zero updates on a foreign target; against a live database, "moveTicket rejects a foreign target column and writes nothing" (`tests/board-service.integration.test.ts:103`) asserts the foreign column still holds zero tickets.

## Story 3: a harness that would not lie

**Situation.** The fast tests used hand-written partial Prisma doubles, which prove nothing about transactions. The project documented that as an open gap.

**Task.** Run the board service against a real database without touching `prisma/dev.db` or `prisma/seed.ts`.

**Action.** `tests/board-service.integration.test.ts` makes an `mkdtemp` directory per case, writes a copy of `prisma/schema.prisma` whose `url` is an absolute path inside it (the schema URL is a literal, so `DATABASE_URL` alone does nothing), pushes it with `execFileSync(process.execPath, [prismaCli, "db", "push", ...])` rather than `npx`, since spawning the `.cmd` shim without a shell fails `EINVAL` on Windows, then builds `new PrismaClient({ datasourceUrl })` on the same file.

**Result.** 4 cases passing, about 153 seconds. `npm test` without `APPMAKERTRACK_INTEGRATION` reports `# pass 17 / # skip 4`. `npx tsc --noEmit` and `eslint .` exit 0.

## Resume bullets

- Replaced a truthiness guard that rejected valid zero-second time entries and accepted unparseable dates with a validation module enforcing timezone-bearing ISO instants, real calendar dates, safe integers bounded by the Prisma `Int` column, and rejection of unknown fields.
- Eliminated a lost-update race on timer completion by converting a read-then-update into a compare-and-set `updateMany` keyed on `endTime: null`, returning 409 `TIMER_ALREADY_STOPPED` instead of a false 200.
- Closed a cross-project write path in the move endpoint by validating the target column's `projectId` inside the transaction and scoping the success response to the ticket's project.
- Refactored five Next.js route handlers into injectable factories with a default Prisma argument, keeping production behavior identical while enabling response-level tests; suite grew from 13 to 17 cases, 0 failures.
- Built a Windows-safe temporary-SQLite harness (schema copy, absolute `file:` URL, CLI push, per-case teardown) proving transactional position contiguity against a real engine, 4 cases passing.

## 60-second spoken summary

appmakertrack is a kanban board with a built-in time tracker. Projects hold columns, columns hold tickets, tickets hold time entries, and a running timer is a row whose `endTime` is null. I took three mutation paths that looked fine and were not. Manual time entry used a truthiness check, so a zero-second entry was rejected and a garbage date accepted. Stopping a timer read the row then wrote it, so two stops both won and the second overwrote the first. Moving a ticket trusted the column id in the body, so you could move it into another project. The fixes: a pure validation module, a compare-and-set `updateMany` that returns 409 to the loser, and a transactional move that checks the target's project and rewrites contiguous positions. Every route became an injectable handler so I could assert real status codes. Seventeen fast tests, four integration tests against a throwaway SQLite database, typecheck and lint clean. What is missing is identity: `TimeEntry` has no `userId`, so the running-timer check is application-wide, and I called that a migration rather than faking an ownership check.

## What I would do next

1. Migration adding `userId` to `TimeEntry`, a session resolver replacing `prisma.user.findFirst()` (`app/api/reports/project-summary/route.ts:4-8`), and a per-user running check at `lib/time-entry-service.ts:21`.
2. `safeErrorResponse` on the un-audited routes; `app/api/projects/[projectId]/tickets/route.ts:24` still returns raw `error.message` in a 500.
3. A `@@unique([columnId, position])` constraint on `Ticket`, which the parking pass at `lib/board-service.ts:36-39` already makes survivable.
