# appmakertrack: reliable timer and board mutations

This course follows the Next.js 15 App Router project in the delivered project folder. Its Prisma SQLite schema stores `TimeEntry` rows with `startTime`, nullable `endTime`, nullable `duration`, notes, and a ticket relation. The bounded repair validates manual entries and timer stop payloads, protects the running-timer state, and validates board moves against the ticket project. It keeps the demo identity model and the SQLite datasource as explicit development limits.

Read [01-CODEBASE-MAP.md](01-CODEBASE-MAP.md) for the request graph, [02-CONCEPTS.md](02-CONCEPTS.md) for state invariants, [03-WORKED-CHANGE.md](03-WORKED-CHANGE.md) for concrete route edits, [04-TESTING-AND-DEBUGGING.md](04-TESTING-AND-DEBUGGING.md) for finite checks, [05-PRACTICE.md](05-PRACTICE.md) for exercises, [06-SOLUTIONS-AND-REVIEW.md](06-SOLUTIONS-AND-REVIEW.md) for complete answers, and [07-TRACE-LAB.md](07-TRACE-LAB.md) for a request trace. [VERIFICATION.md](VERIFICATION.md) states what evidence exists and what remains proposed.

The files in `snapshots/` are byte-for-byte copies of the project files as they were before this repair - use them to diff the change and for the red-first exercise. Tests use isolated fakes and never run the destructive seed against `prisma/dev.db`; any future Prisma integration test must override the hardcoded datasource to a unique temporary file. Timer state is modeled as `endTime === null`; a stopped entry has a computed nonnegative duration. A manual duration is accepted as an intentional override after start/end ordering validation. This course does not claim payment, real authentication, or distributed timer ownership.

The changed source files are [manual time entries](../app/api/tickets/[ticketId]/time-entries/route.ts), [start](../app/api/tickets/[ticketId]/time-entries/start/route.ts), [stop](../app/api/time-entries/[entryId]/stop/route.ts), [PATCH and delete](../app/api/time-entries/[entryId]/route.ts), [move](../app/api/tickets/[ticketId]/move/route.ts), the [validation helper](../lib/time-entry-validation.ts), the [time-entry handlers](../lib/time-entry-handlers.ts), the [timer service](../lib/time-entry-service.ts), the [board service](../lib/board-service.ts), and [safe API errors](../lib/api-errors.ts). The [focused test](../tests/time-entry-validation.test.ts) is the executable companion to the exercises. Use the snapshots to compare the original behaviour before reviewing the diff.

A useful study habit is to write the row state before and after every request. This makes the distinction between a UI timer and the database lifecycle visible. The timer store can display elapsed seconds, but only the stop route decides when a row becomes complete.

## Prerequisites

- TypeScript and `async`/`await`; you should be able to read a class-free module of exported functions.
- Basic HTTP: what a status code is, what a JSON request body is. The difference between 400, 404 and 409 is taught here, not assumed.
- Enough SQL literacy to know what a row and a primary key are. You will not write SQL.
- Some ORM exposure helps but is not required; every Prisma call used is shown in full.

You do **not** need React or Next.js knowledge: the course touches one component, in the trace lab. You do not need Docker. You need Node 22 (22.16 was used for the recorded evidence) and one `npm ci`.

New vocabulary — compare-and-set, zero-rows-as-conflict, transaction client, seam, parking position, idempotency — is defined in the glossary at the end of [02-CONCEPTS.md](02-CONCEPTS.md).

## Chapters and time estimates

| # | File | Time |
|---|---|---|
| 1 | [01-CODEBASE-MAP.md](01-CODEBASE-MAP.md) — the request graph | 15 min |
| 2 | [02-CONCEPTS.md](02-CONCEPTS.md) — state invariants and the **glossary** | 25 min |
| 3 | [03-WORKED-CHANGE.md](03-WORKED-CHANGE.md) — the route edits, with the conditional write in full | 35 min |
| 4 | [04-TESTING-AND-DEBUGGING.md](04-TESTING-AND-DEBUGGING.md) — the fakes, the response-level tests, the SQLite harness | 40 min |
| 5 | [05-PRACTICE.md](05-PRACTICE.md) — thirteen exercises, including a red-first one | 2 h |
| 6 | [06-SOLUTIONS-AND-REVIEW.md](06-SOLUTIONS-AND-REVIEW.md) — complete answers | 45 min |
| 7 | [07-TRACE-LAB.md](07-TRACE-LAB.md) — one request, boundary by boundary | 30 min |
| 8 | [VERIFICATION.md](VERIFICATION.md) — setup, commands, known strictness and cost | 20 min |

About five hours end to end.
