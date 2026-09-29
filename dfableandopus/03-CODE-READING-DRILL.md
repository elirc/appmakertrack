# 03 - code reading drill

Six drills for a shared-screen round. Read each excerpt aloud, answer, then open the `<details>`. Time yourself: 4 minutes per drill.

## Drill 1: explain this function

`lib/time-entry-service.ts:4-15`, verbatim.

```ts
export async function stopRunningEntry(prisma: PrismaClient, entryId: string, requestedEnd: Date | undefined, notes: string | null | undefined) {
  const entry = await prisma.timeEntry.findUnique({ where: { id: entryId } });
  if (!entry) return { kind: "missing" as const };
  if (entry.endTime) return { kind: "conflict" as const };
  const endTime = requestedEnd ?? new Date();
  if (endTime < entry.startTime) throw new InputError("endTime must be on or after startTime");
  const duration = parseSeconds(Math.round((endTime.getTime() - entry.startTime.getTime()) / 1000));
  const result = await prisma.timeEntry.updateMany({ where: { id: entryId, endTime: null }, data: { endTime, duration, ...(notes !== undefined && { notes }) } });
  if (result.count !== 1) return { kind: "conflict" as const };
  const completed = await prisma.timeEntry.findUnique({ where: { id: entryId } });
  return completed?.endTime ? { kind: "stopped" as const, entry: completed } : { kind: "conflict" as const };
}
```

Questions: what does the function return, what does line 11 protect, and why is line 11 spread with `...(notes !== undefined && { notes })` rather than `notes: notes ?? null`?

<details>
<summary>Answer</summary>

It returns a discriminated union: `{ kind: "missing" }`, `{ kind: "conflict" }`, or `{ kind: "stopped", entry }`. The handler at `lib/time-entry-handlers.ts:45-47` maps those to 404, 409 and 200. The function never builds an HTTP response itself, which is why it is testable with a fake client.

Line 11 is the compare-and-set. The `endTime: null` in the `where` means the database, not the process, decides whether this request owns the transition. Line 12 treats a count of zero as a conflict rather than a retry or a 500.

The spread makes the difference between "leave notes alone" and "clear notes". An omitted `notes` argument is `undefined` and the key is absent from `data`, so Prisma does not touch the column. An explicit `null` produces `notes: null` and clears it. `notes ?? null` would collapse the two and silently wipe an existing note on every plain stop. `tests/time-entry-validation.test.ts:66` pins the omitted case with `assert.equal(Object.hasOwn(calls[0].data, "notes"), false)`.

A strong answer also names the limit: the re-read on line 13 can observe a PATCH that landed after line 11, so the returned row is guaranteed completed but is not a replay of this request's write.
</details>

## Drill 2: spot the bug

The excerpt below is `lib/board-service.ts:17-23` with one deliberate mutation. Find it, and say what has to be true of the data before it hurts.

```ts
    const sourceTickets = await tx.ticket.findMany({ where: { columnId: ticket.columnId }, orderBy: { position: "asc" } });
    const sourceIndex = sourceTickets.findIndex((candidate) => candidate.id === ticket.id);
    if (sourceIndex < 0) return { kind: "missing" as const };
    const sameColumn = ticket.columnId === targetColumnId;
    if (sameColumn && requestedPosition === sourceIndex) {
      return { kind: "moved", projectId: ticket.projectId, sourceColumnId: ticket.columnId, targetColumnId };
    }
```

<details>
<summary>Answer</summary>

The real line 17 is `orderBy: [{ position: "asc" }, { id: "asc" }]`. The mutation dropped the `id` tiebreak, leaving a single-key sort.

It only hurts when two tickets in one column share a `position`, and that is reachable: `prisma/schema.prisma:91-93` gives `Ticket` indexes on `projectId`, `columnId` and `assigneeId` but no unique constraint on `(columnId, position)`, and `app/api/projects/[projectId]/tickets/route.ts:55-58` reads `_max: { position: true }` outside any transaction before line 67 stores `(maxPosition._max.position ?? -1) + 1`, so two concurrent creates in one column land on the same number.

With a tie and no tiebreak, the row order SQLite returns is unspecified. Two consequences follow. `sourceIndex` on line 18 can differ between calls, so the no-op short-circuit on line 21 fires or does not fire depending on the read, which makes a drag either free or 2N writes at random. And the contiguous rewrite at lines 45-47 assigns the tied rows in whatever order came back, so the board reorders itself on an unrelated move. The `id: "asc"` tiebreak makes it deterministic rather than correct: it does not deduplicate positions, it only guarantees the same answer every time, which is what the assertions on identity order in "moveTicket rewrites contiguous positions inside a real SQLite transaction" (`tests/board-service.integration.test.ts:76`) depend on.

The tell when reading: an `orderBy` on a non-unique column that feeds a `findIndex`.
</details>

## Drill 3: predict the status and body

`TimeEntry` `e1` exists with `startTime = 2025-01-01T10:00:00Z` and `endTime = null`. Predict the status code and the interesting part of the body for each request, in order.

1. `PATCH /api/time-entries/e1` with `{"duration": 30}`
2. `PATCH /api/time-entries/e1` with `{}`
3. `POST /api/time-entries/e1/stop` with `{"endTime": "2025-01-01T10:00:00Z", "notes": null}`
4. `POST /api/time-entries/e1/stop` with `{"endTime": "2025-01-01T10:05:00Z"}`
5. `POST /api/tickets/t1/time-entries` with `{"startTime": "2025-02-29T10:00:00Z", "endTime": "2025-02-29T10:00:01Z"}`

<details>
<summary>Answers</summary>

1. **409**, body `{"error":{"message":"Running timers must be stopped before changing duration","code":"RUNNING_TIMER"}}`. `lib/time-entry-handlers.ts:62-64`: the row's `endTime` is null and `body.duration` is defined. No write happens; the test at `tests/time-entry-validation.test.ts:224` uses a fake whose `update` throws "must not write".
2. **400**, message matching `/duration or notes/`. `parseEntryPatch` throws at `lib/time-entry-validation.ts:76` because `Object.keys(input).length === 0`. Note the order: the empty-patch check runs before the row is ever read, so this is 400 even for an entry id that does not exist.
3. **200**. Zero is a legal duration. `endTime` equals `startTime`, so line 9 of the service does not throw (the check is `<`, not `<=`), and `parseSeconds(0)` passes because line 33 of the validator allows `value === 0`. Stored `duration` is 0 and `notes` is explicitly cleared to null.
4. **409**, code `TIMER_ALREADY_STOPPED`. After request 3 the row has an `endTime`, so `lib/time-entry-service.ts:7` short-circuits before the conditional update is even attempted. The stored 10:00:00 completion survives.
5. **400**, message `"startTime must be a valid ISO date"`. 2025 is not a leap year. The regex at `lib/time-entry-validation.ts:11` matches the shape, but the `daysInMonth` computation at lines 20-22 yields 28 for February 2025 and line 24 rejects `day > daysInMonth`. `new Date("2025-02-29T10:00:00Z")` would have rolled to 1 March; this validator refuses to guess.
</details>

## Drill 4: predict the write count

Column `one` holds tickets `[a, b, c]` at positions `[0, 1, 2]`, all in project `p`. For each call to `moveTicket`, say how many `tx.ticket.update` calls are issued and what the final order is.

1. `moveTicket(db, "a", "one", 99)`
2. immediately after, `moveTicket(db, "b", "one", 0)`
3. `moveTicket(db, "c", "two", 0)` where column `two` is empty and belongs to project `p`
4. `moveTicket(db, "a", "foreign", 0)` where `foreign` belongs to project `other`

<details>
<summary>Answers</summary>

1. **6 updates**, final order `[b, c, a]`. Line 30 clamps 99 down to `targetRemaining.length`, which is 2 after removing `a`, so it appends. Three rows are parked at -1, -2, -3 (lines 37-39), then three are rewritten to 0, 1, 2 (lines 45-47).
2. **0 updates**, order unchanged. After step 1, `b` sits at index 0 of `[b, c, a]`, so line 21's `sameColumn && requestedPosition === sourceIndex` is true and line 22 returns `moved` without touching the database. This is why the test at `tests/time-entry-validation.test.ts:156` captures `updates.length` before the call and asserts it is unchanged after, rather than trusting the `moved` return value.
3. **6 updates**, not 3. `sourceRemaining` is `[b, a]` and `targetRemaining` is `[c]`, so `affected` at line 35 has 3 rows and the parking loop issues 3 writes; then the source rewrite at lines 41-43 issues 2 and the target rewrite at lines 45-47 issues 1. The cross-column path pays for both sides, which is the roughly 2(N+M) cost documented in `astraupskill/VERIFICATION.md`. The `columnId` is attached only to the moved row, at line 46.
4. **0 updates**, result `{ kind: "invalid-target" }`, and the handler returns 400 (`lib/time-entry-handlers.ts:96`). Line 15 rejects before any write. The live-database case `tests/board-service.integration.test.ts:103` asserts the foreign column still has zero tickets afterwards.
</details>

## Drill 5: review this diff

A teammate proposes this change to `lib/time-entry-handlers.ts`. Find the defects.

```diff
 export function createDeleteEntryHandler(database = prisma) {
   return async function handleDeleteEntry(_req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
     try {
       const { entryId } = await params;
-      const existing = await database.timeEntry.findUnique({ where: { id: entryId } });
-      if (!existing) return NextResponse.json({ error: { message: "Time entry not found" } }, { status: 404 });
-      await database.timeEntry.delete({ where: { id: entryId } });
-      return NextResponse.json({ data: { deleted: true } });
+      const result = await database.timeEntry.deleteMany({ where: { id: entryId } });
+      if (result.count === 0) return NextResponse.json({ error: { message: "Time entry not found" } }, { status: 404 });
+      return NextResponse.json({ data: { deleted: true } }, { status: 204 });
     } catch (error: unknown) {
-      console.error("Error deleting time entry:", error);
-      return safeErrorResponse(error, "Failed to delete time entry");
+      return NextResponse.json({ error: { message: String(error) } }, { status: 500 });
     }
   };
 }
```

<details>
<summary>Three defects</summary>

1. **204 with a body.** `NextResponse.json(..., { status: 204 })` sends a payload with a status that is defined to have none; fetch clients and `response.json()` behave inconsistently. The existing handler returns 200 with `{ data: { deleted: true } }` (`lib/time-entry-handlers.ts:81`), which the test at `tests/time-entry-validation.test.ts:248` asserts by deep-equality. Changing it breaks that assertion for no benefit.
2. **The error path leaks and goes silent.** `String(error)` puts driver text in the response body, which is exactly what `safeErrorResponse` exists to prevent (`lib/api-errors.ts:6-9`), and dropping `console.error` removes the only place the real detail survives. It also loses the `InputError`/`SyntaxError` to 400 mapping, so malformed JSON would now be a 500.
3. **It deletes a running timer with no comment.** This is arguably fine, since DELETE on a running entry was already allowed, but the swap from read-then-delete to `deleteMany` quietly changes the test contract: the existing case proves `delete` is never called for a missing row by counting calls, which is strictly stronger than asserting the 404 status alone. A reviewer should ask for the replacement assertion before accepting the refactor.

The `deleteMany` idea itself is defensible: it removes a read and makes the delete conditional in one round trip. Say so, then ask for 200 kept, `safeErrorResponse` kept, and the call-count test rewritten.
</details>

## Drill 6: explain the seam

```ts
export function createStopTimerHandler(database = prisma) {
  return async function handleStopTimer(req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
```

That is `lib/time-entry-handlers.ts:39-40`, and `app/api/time-entries/[entryId]/stop/route.ts` is three lines ending in `export const POST = createStopTimerHandler();`. Why is it shaped this way, and what does it fail to prove?

<details>
<summary>Answer</summary>

The default parameter means production resolves `database` to the singleton exported from `lib/db.ts:7`, so the route file behaves exactly as it did when the body was inline. A test calls `createStopTimerHandler(fake)(request, { params: Promise.resolve({ entryId: "e1" }) })` and gets a real `NextResponse` back, so it can assert `response.status` and `await response.json()` instead of asserting on a service return value. That is what `tests/time-entry-validation.test.ts:194` does for 200, 404 and 409.

Note that `params` is a Promise, which is the Next.js 15 App Router signature; the handler awaits it at line 42. A test must pass `Promise.resolve({...})`, not a plain object.

What it does not prove: nothing about SQLite, transactions, isolation or connection handling. A fake has no rollback engine, `$transaction` in the move fake is just `callback(database)`, and a fake that returns live object references rather than clones will hide real aliasing bugs. For engine-level claims the project uses `tests/board-service.integration.test.ts` and says so rather than over-claiming from the fakes.
</details>
