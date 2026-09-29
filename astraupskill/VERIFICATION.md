# Verification and repeatable setup

Run these commands from the Appmakertrack project root with Node22.16 or a compatible Node22 runtime. Dependencies and generated Prisma types are needed even though the behavioral tests inject partial client doubles. Client generation does not initialize or seed a database.

```powershell
npm ci
npx prisma generate
npm test
npx tsc --noEmit
npm run lint
npm run build
```

The [test log](evidence/luna-test-freeze-20260912.log) records the original thirteen passing Node test cases, zero failures. The suite has since grown to **seventeen** cases in `tests/time-entry-validation.test.ts` (four response-level route tests were added when the injected-client seam was extended to the stop, PATCH, DELETE and move wrappers) plus **four** cases in `tests/board-service.integration.test.ts`, which are skipped unless `APPMAKERTRACK_INTEGRATION=1` is set. A plain `npm test` therefore reports `# pass 17` and `# skip 4`. Cases include strict ISO/calendar and integer boundaries, zero/null/omission semantics, manual/start success and failure responses, generic errors, conditional stop outcomes and actual board service mutations. The board case asserts identity order, numeric contiguous positions and no changes for a foreign target. These are executable production seams with intentionally partial Prisma doubles. They are not HTTP requests through a live Next server, generated SQLite transactions, browser interactions or authentication tests.

The [full project lint](evidence/luna-lint-freeze-20260912.log), [typecheck](evidence/luna-typecheck-freeze-20260912.log) and [production build](evidence/root-build-final-01.log) passed. The lint command is eslint .; lint:changed remains a convenience command and is not substituted for full lint. Small cleanup removes unused bindings/imports without removing seed operations or React hooks. The no-explicit-any exception is confined to the partial doubles in the test file. No global lint rule was disabled. [results.json](evidence/results.json) lists exact successful labels and scope, with command metadata and logs copied beside it.

The original schema points at a development SQLite file. Do not run db:push or db:seed as part of verification: the latter resets demo data. A future persistence fixture must construct a client and CLI setup with the same absolute URL beneath a unique temporary directory. Merely assigning DATABASE_URL does not override a literal schema URL. None of the checks in this course reset the canonical database. The pre-change copies of every touched file are preserved under `snapshots/`.

The global running-timer policy remains application-wide. The code has no trusted actor resolver or user relation on TimeEntry. Compare-and-set prevents a losing stop from overwriting the transition, but the subsequent read can observe a later edit. Board transaction correctness under real SQLite failure or concurrent processes remains unverified; the test double has no rollback engine and ticket positions have no uniqueness constraint. The complete [solutions and fixture](06-SOLUTIONS-AND-REVIEW.md) distinguish demonstrated behavior from proposed integration work.

## Running the SQLite harness

```bash
# macOS / Linux
APPMAKERTRACK_INTEGRATION=1 npx tsx --test tests/board-service.integration.test.ts
# PowerShell
$env:APPMAKERTRACK_INTEGRATION="1"; npx tsx --test tests/board-service.integration.test.ts
```

Observed: `# tests 4 / # pass 4 / # fail 0`, about 150 s wall clock, because each case pushes the schema into its own throwaway database. Each case creates a unique directory under the OS temp folder, writes a copy of `prisma/schema.prisma` whose `url` is an absolute path inside it, pushes with `node node_modules/prisma/build/index.js db push --schema <copy> --skip-generate`, constructs `new PrismaClient({ datasourceUrl })` against the same file, and removes the directory in `finally`. It never opens `prisma/dev.db` and never runs `prisma/seed.ts`. This closes the gap the paragraph above describes: transaction and contiguity behaviour is now demonstrated against a real database engine, though still a single-process SQLite one.

## Known strictness and cost

These are deliberate behaviours that will surprise a caller. Read them before you file a bug against the validators.

- **`parseInstant` is stricter than `new Date()`.** It requires a full ISO-8601 string *with* a timezone, so `"2025-01-01 10:00:00"` and `"2025-01-01T10:00:00"` are both rejected ("with timezone"). It rejects more than three fractional-second digits, and it rejects UTC offsets outside ±23:59. It also re-checks the calendar: `"2025-02-29T10:00:00Z"` is rejected even though `new Date()` would happily roll it to 1 March. A client that formats dates by hand, rather than with `toISOString()`, will hit this.
- **Durations are bounded by Prisma `Int`.** `parseSeconds` rejects anything that is not a non-negative safe integer, and separately rejects values at or above 2 147 483 648 — so an interval longer than about 68 years is a 400, not a stored row. `0` is valid and must stay valid: a truthiness check would reject it.
- **Unknown fields are rejected, not ignored.** Sending `{ startTime, endTime, debug: true }` is a 400. This is intentional (it catches client typos early) but it does mean an older client sending an extra field will break rather than degrade.
- **`moveTicket` costs roughly 2N writes.** For a move within a column of N tickets it issues N parking updates plus N final updates; across two columns it is about 2(N+M). On a board with hundreds of tickets in one column this is the dominant cost of a drag-and-drop, and the whole thing happens inside one transaction. A positions-as-floats or linked-list design would avoid it; this project chose contiguous integers and pays for them.
- **Timer conflict statuses changed.** The original stop route returned **400** both for a missing entry and for an already-stopped one. It now returns **404** for missing and **409** (`code: "TIMER_ALREADY_STOPPED"`) for already stopped. Start returns **409** with `code: "TIMER_ALREADY_RUNNING"` and a `runningTicketId`, and PATCH returns **409** (`code: "RUNNING_TIMER"`) for a duration edit on a running entry. Any client that branched on `status === 400` to show "cannot stop" needs updating; that is a breaking API change, small but real.
- **A 500 body is always generic.** `safeErrorResponse` returns `{ error: { message: "<fallback>" } }` for anything that is not an `InputError` or a `SyntaxError`. Driver text is logged, never returned. When debugging, read the server console, not the response.
