# 06 — complete solutions

**1. Manual matrix.** The zero-duration body is accepted because `parseSeconds` uses `Number.isSafeInteger` and permits zero; explicit null is retained. Reversed instants throw `InputError` and return 400. Negative and fractional durations throw. An unknown key is rejected before Prisma. Numeric notes are rejected because notes are string or null. The solution is to call `parseManualEntry` before constructing the `timeEntry.create` data, rather than sprinkling truthiness checks through the route.

**2. Immediate stop.** Equal instants satisfy the ordering rule and produce duration 0. `notes: null` is included in the update data and clears notes. A one-second-earlier endTime throws InputError and produces 400 with no write. The route computes `Math.round((endTime.getTime()-startTime.getTime())/1000)` only after ordering has passed.

**3. Stop race.** Both reads may see `endTime: null`, but only the conditional `updateMany({where:{id, endTime:null}, data:{...}})` can return count 1. The losing update returns 0 and receives 409. The winner’s endTime and computed duration remain in the row. The initial read is for 404/409 explanation; it is not the concurrency guard.

**4. PATCH matrix.** A completed entry accepts duration 0, clears notes with null, and writes a string note. `{}` is 400 because `parseEntryPatch` requires a field. Negative and string durations are 400. For a running entry, notes-only PATCH is allowed, but duration PATCH is 409 with `RUNNING_TIMER`; this prevents a running row from becoming reportable as completed. Every case should query the row afterward and compare unchanged fields.

**5. Start.** The transaction calls `tx.timeEntry.findFirst({where:{endTime:null}})`. An existing row creates a conflict error with status 409 and its ticket id; no new row is created. The global query is deliberate existing policy. It does not prove actor ownership because the project has no trusted identity resolver; that is a documented limit.

**6. Foreign move.** `parseMoveInput` accepts B1 syntactically, then the service opens its transaction, loads B1 and compares `target.projectId` with `ticket.projectId`. The mismatch returns invalid-target from inside `$transaction`, before any updates; the route maps that result to status 400 and the full ticket snapshot is identical. Existence alone is insufficient authorization.

**7. Reorder.** `moveTicket` reads both sibling lists inside `$transaction`, removes A, clamps requested index 2 to the target list length, and inserts A at the end. It first parks affected rows at unique temporary negative positions, then writes contiguous zero-based positions. Same-column same-index returns a no-op result and performs no updates. Cross-column movement closes the source list and inserts into the target list; a target index of 100000 is clamped to the target end. The route’s response query is constrained to the ticket project and source/target columns.

**8–9. Harness and error mapping.** The harness sets the Prisma datasource to an OS temp path, pushes the schema, creates rows, exercises the service, and disconnects in `finally`. It is no longer proposed: it is `tests/board-service.integration.test.ts`, four cases, skipped unless `APPMAKERTRACK_INTEGRATION=1`. Observed on a real run: `# pass 4 / # fail 0`. Note the two traps it documents — a literal `url` in the schema is not overridden by `DATABASE_URL` (so the harness rewrites a copy of the schema), and spawning `npx.cmd` without a shell fails on Windows (so it invokes `node node_modules/prisma/build/index.js`). Malformed JSON is a parser/input 400; an injected rejected Prisma call is a 500 whose body is generic. Do not count either as passing without a recorded test.

**10–11.** An omitted notes property is absent from the update object and preserves the stored note. Explicit null is included and clears it; a string replaces it. This is why the route uses a property-presence check. For a foreign target, parse first, enter the transaction, read the ticket, read the target column, compare project ids inside the transaction, and return invalid-target before the first write. The full snapshot must match after the 400 response. A successful response selects by the ticket’s project and either source or target column, so it cannot include a column from a different project.

When reviewing these solutions, prefer an assertion about the actual Prisma call shape over a prose statement that a transaction exists. A mock should verify `where: { id, endTime: null }` for stop and verify that a move’s target lookup includes its project relation. A real SQLite fixture is stronger and should be labeled with its generated schema and teardown.

## Complete executable companion

This is the complete delivered test file, including imports and all doubles. Run the existing file with npm test; if experimenting, change that file rather than adding a second duplicate suite. The partial doubles intentionally use any only in this test file. They demonstrate argument shapes and branch behavior, not generated database constraints or transaction rollback. The board fake mutates objects immediately and has no rollback implementation.

```ts
/* Partial Prisma doubles intentionally use `any` so each test can model only the methods under test. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseEntryPatch, parseInstant, parseManualEntry, parseMoveInput, parseSeconds, parseStopInput } from "@/lib/time-entry-validation";
import { startTimer, stopRunningEntry } from "@/lib/time-entry-service";
import { moveTicket } from "@/lib/board-service";
import { createManualEntryHandler, createStartTimerHandler } from "@/lib/time-entry-handlers";

test("manual input preserves zero duration and explicit null notes", () => {
  const value = parseManualEntry({ startTime: "2025-01-01T10:00:00.000Z", endTime: "2025-01-01T10:00:00.000Z", duration: 0, notes: null });
  assert.equal(value.duration, 0);
  assert.equal(value.notes, null);
});

test("manual input derives omitted duration and rejects reversed or unknown data", () => {
  assert.equal(parseManualEntry({ startTime: "2025-01-01T10:00:00Z", endTime: "2025-01-01T10:01:01Z" }).duration, 61);
  assert.equal(parseInstant("2024-02-29T10:00:00+05:30", "startTime").toISOString(), "2024-02-29T04:30:00.000Z");
  assert.throws(() => parseInstant("2025-02-29T10:00:00Z", "startTime"), /valid ISO date/);
  assert.throws(() => parseInstant("2025-01-01 10:00:00", "startTime"), /with timezone/);
  assert.throws(() => parseManualEntry({ startTime: "2025-01-01T11:00:00Z", endTime: "2025-01-01T10:00:00Z" }), /on or after/);
  assert.throws(() => parseManualEntry({ startTime: "2025-01-01T10:00:00Z", endTime: "2025-01-01T10:00:01Z", debug: true }), /unknown field/);
  assert.throws(() => parseManualEntry({ startTime: "1900-01-01T00:00:00Z", endTime: "2100-01-01T00:00:00Z" }), /Prisma Int/);
});

test("numeric boundaries reject coercion, fractions, negative and non-finite values", () => {
  assert.equal(parseSeconds(0), 0);
  for (const value of ["1", true, -1, 1.2, Number.MAX_SAFE_INTEGER + 1, 2_147_483_648, Infinity, NaN]) {
    assert.throws(() => parseSeconds(value), /non-negative safe integer/);
  }
});

test("stop and patch distinguish omitted notes from explicit null and reject illegal duration edits", () => {
  assert.deepEqual(parseStopInput({}), { endTime: undefined, notes: undefined });
  assert.equal(parseStopInput({ notes: null }).notes, null);
  assert.deepEqual(parseEntryPatch({ notes: null }), { notes: null });
  assert.throws(() => parseEntryPatch({}), /duration or notes/);
  assert.throws(() => parseEntryPatch({ duration: -2 }), /non-negative safe integer/);
});

test("move input is bounded and requires a column id", () => {
  assert.deepEqual(parseMoveInput({ columnId: "todo", position: 0 }), { columnId: "todo", position: 0 });
  assert.throws(() => parseMoveInput({ columnId: "todo", position: 1.5 }), /safe integer/);
  assert.throws(() => parseMoveInput({ columnId: "todo", position: -1 }), /safe integer/);
  assert.throws(() => parseMoveInput({ columnId: "todo", position: 0, debug: true }), /unknown field/);
  assert.throws(() => parseMoveInput({ columnId: "", position: 0 }), /columnId/);
});

test("stop service proves conditional winner and preserves explicit null", async () => {
  const calls: unknown[] = [];
  let reads = 0;
  const fake = {
    timeEntry: {
      findUnique: async () => reads++ === 0
        ? { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: null }
        : { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: new Date("2025-01-01T10:00:05Z"), duration: 5, notes: null },
      updateMany: async (args: unknown) => { calls.push(args); return { count: 1 }; },
    },
  } as any;
  const result = await stopRunningEntry(fake, "e1", new Date("2025-01-01T10:00:05Z"), null);
  assert.equal(result.kind, "stopped");
  assert.equal(result.entry?.endTime?.toISOString(), "2025-01-01T10:00:05.000Z");
  assert.deepEqual(calls[0], { where: { id: "e1", endTime: null }, data: { endTime: new Date("2025-01-01T10:00:05Z"), duration: 5, notes: null } });
});

test("stop service omits notes when omitted and keeps a completed response", async () => {
  const calls: any[] = [];
  let reads = 0;
  const fake = { timeEntry: {
    findUnique: async () => reads++ === 0 ? { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: null } : { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: new Date("2025-01-01T10:00:01Z"), duration: 1, notes: "old" },
    updateMany: async (args: any) => { calls.push(args); return { count: 1 }; },
  } } as any;
  const result = await stopRunningEntry(fake, "e1", new Date("2025-01-01T10:00:01Z"), undefined);
  assert.equal(result.kind, "stopped");
  assert.equal(Object.hasOwn(calls[0].data, "notes"), false);
  assert.equal(result.entry?.endTime instanceof Date, true);
});

test("stop service distinguishes missing, already stopped, lost update, and reversed end", async () => {
  const base = { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: null };
  const missing = { timeEntry: { findUnique: async () => null } } as any;
  assert.deepEqual(await stopRunningEntry(missing, "missing", undefined, undefined), { kind: "missing" });
  const stopped = { timeEntry: { findUnique: async () => ({ ...base, endTime: new Date() }) } } as any;
  assert.deepEqual(await stopRunningEntry(stopped, "e1", undefined, undefined), { kind: "conflict" });
  const lost = { timeEntry: { findUnique: async () => base, updateMany: async () => ({ count: 0 }) } } as any;
  assert.deepEqual(await stopRunningEntry(lost, "e1", new Date("2025-01-01T10:00:05Z"), undefined), { kind: "conflict" });
  const reversed = { timeEntry: { findUnique: async () => base } } as any;
  await assert.rejects(() => stopRunningEntry(reversed, "e1", new Date("2025-01-01T09:59:59Z"), undefined), /on or after/);
});

test("start service uses the transaction client and blocks a running row", async () => {
  let created = false;
  const fake = {
    ticket: { findUnique: async () => ({ id: "ticket" }) },
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
      timeEntry: {
        findFirst: async () => ({ ticketId: "other" }),
        create: async () => { created = true; return { id: "new" }; },
      },
    }),
  } as any;
  const result = await startTimer(fake, "ticket", new Date("2025-01-01T10:00:00Z"));
  assert.deepEqual(result, { kind: "conflict", runningTicketId: "other" });
  assert.equal(created, false);
});

test("start service rejects a missing ticket before opening a write transaction", async () => {
  let transactionOpened = false;
  const fake = {
    ticket: { findUnique: async () => null },
    $transaction: async () => { transactionOpened = true; return undefined; },
  } as any;
  assert.deepEqual(await startTimer(fake, "missing", new Date("2025-01-01T10:00:00Z")), { kind: "missing" });
  assert.equal(transactionOpened, false);
});

test("manual and start handlers return 404 before writes and hide unexpected details", async () => {
  let creates = 0;
  const missing = { ticket: { findUnique: async () => null }, timeEntry: { create: async () => { creates += 1; return {}; } } } as any;
  const request = { json: async () => ({ startTime: "2025-01-01T10:00:00Z", endTime: "2025-01-01T10:00:01Z" }) } as any;
  const manualResponse = await createManualEntryHandler(missing)(request, { params: Promise.resolve({ ticketId: "missing" }) });
  assert.equal(manualResponse.status, 404);
  assert.equal(creates, 0);
  const startResponse = await createStartTimerHandler(missing)(request, { params: Promise.resolve({ ticketId: "missing" }) });
  assert.equal(startResponse.status, 404);

  const broken = { ticket: { findUnique: async () => ({ id: "ticket" }) }, timeEntry: { create: async () => { throw new Error("secret SQL detail"); } }, $transaction: async () => undefined } as any;
  const brokenResponse = await createManualEntryHandler(broken)(request, { params: Promise.resolve({ ticketId: "ticket" }) });
  assert.equal(brokenResponse.status, 500);
  assert.deepEqual(await brokenResponse.json(), { error: { message: "Failed to create time entry" } });
  const malformedResponse = await createManualEntryHandler({ ticket: { findUnique: async () => ({ id: "ticket" }) } } as any)({ json: async () => { throw new SyntaxError("unexpected token"); } } as any, { params: Promise.resolve({ ticketId: "ticket" }) });
  assert.equal(malformedResponse.status, 400);
  assert.deepEqual(await malformedResponse.json(), { error: { message: "Invalid JSON" } });

  const successful = { ticket: { findUnique: async () => ({ id: "ticket" }) }, timeEntry: { create: async ({ data }: any) => ({ id: "entry", ...data }) } } as any;
  const successResponse = await createManualEntryHandler(successful)(request, { params: Promise.resolve({ ticketId: "ticket" }) });
  assert.equal(successResponse.status, 201);
  assert.equal((await successResponse.json()).data.duration, 1);
});

test("start handler returns a real positive running entry through the service transaction client", async () => {
  const fake = {
    ticket: { findUnique: async () => ({ id: "ticket" }) },
    $transaction: async (callback: (tx: any) => Promise<unknown>) => callback({
      timeEntry: {
        findFirst: async () => null,
        create: async ({ data }: any) => ({ id: "entry", ...data }),
      },
    }),
  } as any;
  const response = await createStartTimerHandler(fake)({} as any, { params: Promise.resolve({ ticketId: "ticket" }) });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).data.endTime, null);
});

test("move service validates target scope and clamps positions while returning contiguous rows", async () => {
  const state = {
    tickets: [
      { id: "a", projectId: "p", columnId: "one", position: 0 },
      { id: "b", projectId: "p", columnId: "one", position: 1 },
      { id: "c", projectId: "p", columnId: "one", position: 2 },
      { id: "d", projectId: "p", columnId: "two", position: 0 },
    ],
    columns: [{ id: "one", projectId: "p" }, { id: "two", projectId: "p" }, { id: "foreign", projectId: "other" }],
  };
  const updates: unknown[] = [];
  const fake = {
    $transaction: async (callback: (tx: any) => Promise<unknown>) => callback(fake),
    ticket: {
      findUnique: async ({ where: { id } }: any) => state.tickets.find((t) => t.id === id) ?? null,
      findMany: async ({ where: { columnId } }: any) => state.tickets.filter((t) => t.columnId === columnId).sort((a, b) => a.position - b.position),
      update: async ({ where: { id }, data }: any) => { updates.push({ id, data }); Object.assign(state.tickets.find((t) => t.id === id) as object, data); return state.tickets.find((t) => t.id === id); },
    },
    column: { findUnique: async ({ where: { id } }: any) => state.columns.find((c) => c.id === id) ?? null },
  } as any;
  const beforeForeignTarget = structuredClone(state);
  assert.deepEqual(await moveTicket(fake, "b", "foreign", 0), { kind: "invalid-target" });
  assert.equal(updates.length, 0);
  assert.deepEqual(state, beforeForeignTarget);
  assert.equal((await moveTicket(fake, "a", "one", 99)).kind, "moved");
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "one").sort((a, b) => a.position - b.position).map((t) => t.id), ["b", "c", "a"]);
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "one").sort((a, b) => a.position - b.position).map((t) => t.position), [0, 1, 2]);
  const updateCount = updates.length;
  assert.equal((await moveTicket(fake, "b", "one", 0)).kind, "moved");
  assert.equal(updates.length, updateCount);
  assert.equal((await moveTicket(fake, "c", "one", 0)).kind, "moved");
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "one").sort((a, b) => a.position - b.position).map((t) => t.id), ["c", "b", "a"]);
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "one").sort((a, b) => a.position - b.position).map((t) => t.position), [0, 1, 2]);
  assert.equal((await moveTicket(fake, "a", "two", 99)).kind, "moved");
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "two").sort((a, b) => a.position - b.position).map((t) => t.id), ["d", "a"]);
  assert.deepEqual(state.tickets.filter((t) => t.columnId === "two").sort((a, b) => a.position - b.position).map((t) => t.position), [0, 1]);
});
```

The foreign-target case performs no updates. The same-column and cross-column cases assert identity ordering and numeric positions. A production database failure midway through parking or rewriting is not simulated here. Ticket positions have no unique schema constraint, so temporary negative positions should not be presented as proof that a future uniqueness migration is safe.

Exercise 8 is now implemented in `tests/board-service.integration.test.ts`: it creates a unique OS temp directory, applies the schema to an absolute SQLite URL inside it, constructs a PrismaClient with that same URL, seeds only through that client, and disconnects before removing only the directory it owns. It does not run the destructive demo seed and does not assume DATABASE_URL overrides the hardcoded schema URL — it rewrites a copy of the schema instead. Four cases pass: within-column reorder, cross-column move with both sides contiguous, foreign-target rejection with a byte-identical before/after snapshot, and a second stop losing the compare-and-set in a committed database. Exercise 9 is executed in the complete manual handler case above: a thrown SyntaxError maps to Invalid JSON/400 and a driver Error with a synthetic secret maps to the generic create fallback/500.

## 12. Red first — expected failures

Editing `lib/time-entry-service.ts:11` from `where: { id: entryId, endTime: null }` to `where: { id: entryId }` makes this case fail:

```
not ok - stop service distinguishes missing, already stopped, lost update, and reversed end
    Expected values to be strictly deep-equal:
    + actual - expected
      {
    -   kind: 'conflict'
    +   kind: 'stopped'
      }
```

That is the whole lesson in one diff. The fake's `updateMany` returns `count: 0` to model "another request already completed this row". With the `endTime: null` predicate present, the service reads that zero as a lost race and returns a conflict; without it, the predicate the *database* would have evaluated is gone, and the loser reports success — it has overwritten the winner's `endTime`. The initial `findUnique` cannot save you here: it ran before the other request committed.

Deleting the `target.projectId !== ticket.projectId` check in `lib/board-service.ts:15` fails two cases: the service test (`assert.deepEqual(await moveTicket(fake, "b", "foreign", 0), { kind: "invalid-target" })` now returns `{ kind: "moved" }`) and the route test (a 200 where a 400 belongs). Note that the service test also asserts `updates.length === 0` and a deep-equal against a `structuredClone` of the state taken before the call — that second assertion is what proves *nothing was written*, as opposed to "the wrong thing was returned".

Restoring the original stop route from `snapshots/` is the non-reversible version of the same exercise: that file predates the handler factory, so the new route test would not compile against it. Predict first, then use the one-line edits above, which you can undo.

## 13. A DELETE response test, and why the status alone is not enough

```ts
let deletes = 0;
const missing = { timeEntry: { findUnique: async () => null, delete: async () => { deletes += 1; return {}; } } } as any;
const response = await createDeleteEntryHandler(missing)({} as any, { params: Promise.resolve({ entryId: "gone" }) });
assert.equal(response.status, 404);
assert.equal(deletes, 0);
```

Asserting only `status === 404` would pass even if the handler called `prisma.timeEntry.delete` first and turned the resulting `P2025` ("record to delete does not exist") into a 404 in the catch. Same status code, different behaviour: the second version issues a write for every probe of a non-existent id, produces a 500 the moment Prisma changes its error code, and logs a driver error on an ordinary client mistake. `assert.equal(deletes, 0)` is the assertion that distinguishes them, and the counter in the fake is the only way to observe it. The same reasoning applies to the 404-before-write assertions in the manual-entry and move tests.
