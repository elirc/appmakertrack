# 04 — testing and debugging

Install dependencies from the project folder and preserve the runner’s JSON and log. Then run `npm test`, which executes `tsx --test tests/time-entry-validation.test.ts tests/board-service.integration.test.ts`. The second file is skipped unless you set `APPMAKERTRACK_INTEGRATION=1` (see “The temporary-database harness” below), so an ordinary run reports seventeen passing cases and four skipped. The focused cases cover strict timezone ISO dates and leap days, zero and null semantics, Prisma Int duration bounds, PATCH/stop omission semantics, actual manual/start handlers, conditional stop outcomes, and the production board service. They use deliberately injected Prisma fakes, although client generation also passes; the test count does not imply a live database or distributed race proof.

The test’s production seams are imported exactly like this:

```ts
import { parseManualEntry, parseInstant } from "@/lib/time-entry-validation";
import { startTimer, stopRunningEntry } from "@/lib/time-entry-service";
import { moveTicket } from "@/lib/board-service";
import {
  createDeleteEntryHandler, createManualEntryHandler, createMoveTicketHandler,
  createPatchEntryHandler, createStartTimerHandler, createStopTimerHandler,
} from "@/lib/time-entry-handlers";
```

The handler test passes `{ params: Promise.resolve({ ticketId: "missing" }) }` and a request whose `json()` returns a complete manual body. The handler performs the real ticket lookup and returns a 404 before calling `timeEntry.create`; a second fake whose create rejects proves the response is `{ error: { message: "Failed to create time entry" } }` with status 500. This is a complete executed example of route behavior with dependency injection; the fake is deliberately scoped to the Prisma methods the handler consumes.

Every route now has a factory, so a response-level test needs no module mocking at all: build a fake with only the Prisma methods that route touches, call the handler, and assert on the returned `NextResponse`. For example, the losing stop:

```ts
const running = { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: null };
const loser = { timeEntry: { findUnique: async () => running, updateMany: async () => ({ count: 0 }) } } as any;
const response = await createStopTimerHandler(loser)(
  { json: async () => ({ endTime: "2025-01-01T10:00:05.000Z", notes: null }) } as any,
  { params: Promise.resolve({ entryId: "e1" }) },
);
assert.equal(response.status, 409);
assert.equal((await response.json()).error.code, "TIMER_ALREADY_STOPPED");
```

There is one response-level test per route in `tests/time-entry-validation.test.ts`: stop (200/404/409/500), PATCH (200/400/404/409), DELETE (200/404, and that it does not call `delete` for a missing row), and move (200/400/404 plus the project-scoped response body). A detail worth stealing: the move fake returns **clones** from `findUnique`/`findMany`, because real Prisma hands back detached rows. A fake that returns live references lets a later `update` mutate a row the service read earlier, and the test then fails for a reason that cannot happen in production.

A stop regression must assert status and persistence. Start with one running row, call stop twice, and expect one success plus one 409. Query the row afterward and assert the first endTime, duration, and notes remain. A manual regression invokes `createManualEntryHandler` with a fake Prisma object and checks missing-ticket 404 and a generic 500 for a thrown driver error. A malformed JSON request should be a 400. A move regression invokes `moveTicket` with two projects, a ticket in project A, and a target column in project B; it expects invalid-target and zero update calls, then checks earlier, later, cross-column, and oversized-index order.

When debugging a failing route, inspect the exact Prisma `where` and `data` arguments first. A `findUnique` followed by `update` cannot prove a conditional winner. A route returning 500 for an invalid body means the parser or InputError mapping is incomplete. Keep syntax, focused unit, and real handler records separate. The final evidence should report actual subtest counts, not count syntax checks as tests.

Test output should include the number of passing subtests and the exact command. A successful `tsc --noEmit` says types resolve, while a focused test says validator branches execute; neither says a browser timer works. For move tests, inspect both source and target columns after the transaction and assert the affected response is project-scoped. For stop tests, assert no second update call after a completed row is observed.

Avoid using `Date.now()` assertions with a broad range when a deterministic endTime is accepted. Pass a fixed ISO instant and assert exactly 0, 1, or 61 seconds. Deterministic inputs make a review useful on a slow CI worker.

A practical command sequence is: run the focused validator test, run `npx tsc --noEmit` with the project’s installed TypeScript, run the configured finite lint command, and run npm run build. Do not run `prisma db push` against the canonical path as a shortcut. If the generated Prisma client is missing, record the dependency/setup failure and restore it through the normal install rather than changing schema URLs in place. This protects the source snapshot and the user’s development data.

## The temporary-database harness

Exercise 8 used to be "proposed". It now runs: `tests/board-service.integration.test.ts`.

```bash
# macOS / Linux
APPMAKERTRACK_INTEGRATION=1 npx tsx --test tests/board-service.integration.test.ts
# PowerShell
$env:APPMAKERTRACK_INTEGRATION="1"; npx tsx --test tests/board-service.integration.test.ts
```

Without the variable the four cases report as skipped, so `npm test` stays fast and side-effect free. With it, each case:

1. `mkdtempSync(join(tmpdir(), "appmakertrack-"))` - one unique directory per case, so two runs can never collide;
2. copies `prisma/schema.prisma` into that directory with the `url` literal rewritten to an **absolute** `file:` URL. This is the step people skip: the schema hardcodes `file:./dev.db`, and setting `DATABASE_URL` does not override a literal, so the CLI would otherwise push tables into your development database;
3. runs `prisma db push --schema <temp>/schema.prisma --skip-generate` by invoking `node node_modules/prisma/build/index.js` directly. Do not spawn `npx.cmd` without a shell on Windows - Node rejects it with `EINVAL`;
4. constructs `new PrismaClient({ datasourceUrl: url })` with the *same* URL. If the two halves disagree you get a schema in one file and queries against another, and the symptom is a confusing "table does not exist";
5. seeds only its own rows - it never runs `prisma/seed.ts`, which resets the demo data;
6. `$disconnect()` and `rmSync(directory, { recursive: true })` in `finally`, so a failing assertion still cleans up.

What it proves that a fake cannot: `moveTicket` really does leave both columns contiguous after a cross-column move, a foreign target column really writes nothing, and a second `stopRunningEntry` really cannot overwrite the first completion in a committed database. What it still does not prove: behaviour under two concurrent *processes*, or under a database engine other than SQLite. Each case takes ~20-25 s because of the schema push, which is the honest cost of real persistence.
