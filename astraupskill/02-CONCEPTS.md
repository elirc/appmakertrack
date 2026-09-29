# 02 — concepts and state invariants

A timer has two legal lifecycle states in this project. Running means `endTime` is null and `duration` is null. Completed means `endTime` is a valid instant on or after `startTime` and `duration` is a nonnegative integer. The repair does not permit PATCH to add duration to a running entry. Stop computes duration from the two instants, rounded to seconds, and conditionally writes the completion fields. This keeps a running timer from appearing in reports as finished.

Input validation is about meaning, not just types. An ISO-looking string can still produce an invalid Date. A JSON number can be negative, fractional, nonfinite, or outside the safe integer range. The validators reject each case before Prisma. `0` is meaningful: it represents a zero-second manual entry or an immediate stop, so truthiness checks are wrong. Notes are separate: omitted means leave an existing value unchanged during PATCH/stop, while explicit null clears it.

The stop update is a compare-and-set operation. The initial read gives a useful not-found or already-stopped response, but it cannot guarantee ownership of the state after the read. `updateMany({ where: { id, endTime: null } })` is the write boundary. A count of one means this request won; zero means another request completed it first. The route returns a 409 conflict for that outcome. This is stronger than a read-then-unconditional-update, although a complete deployment still needs an identity policy.

Board movement has a different invariant: a target column must belong to the same project as the ticket. Validating only that a column id exists permits cross-project writes. Position is a bounded safe integer, and same-column same-position is a no-op. The transaction closes the source gap, opens the target gap, and updates the ticket. The project-scoped response avoids returning unrelated board rows. Multi-process lock behavior and position uniqueness under every database isolation mode remain limits to test separately.

The state table is useful when reviewing PATCH: a running row plus `duration: 0` remains running only by rejecting the request with 409; a completed row may be changed to duration zero because that is a valid nonnegative manual correction. Notes have no lifecycle meaning, so notes-only edits can be allowed while running. This small distinction avoids an overbroad “running rows are immutable” rule.

The application-wide running check is a policy choice inherited from the application. A future actor-aware design might query `userId`, but the current schema has no user relation on TimeEntry. Adding one would change reports, seed data, and API contracts, so it is explicitly outside the bounded patch.

## Transaction boundary table

| operation | read boundary | write boundary | conflict result |
| --- | --- | --- | --- |
| start | running entry inside transaction | create running row | 409 |
| stop | entry state, then conditional update | endTime, duration, notes | 404 or 409 |
| manual create | parsed instants and duration | create completed row | 400 on input |
| move | ticket and target project | contiguous sibling-position rewrite plus ticket update | 400 on foreign target |

The table makes clear why one generic “mutation succeeded” assertion is inadequate. Each operation has a different state predicate and response contract.

## Glossary

Every term the rest of this course uses without stopping to explain it.

| Term | Meaning here |
|---|---|
| **Running entry** | A `TimeEntry` row whose `endTime` is `null` (and therefore whose `duration` is `null`). This is the *only* definition of "running" the database has; the UI timer is a display of it, not the source of truth. |
| **Completed entry** | `endTime` is a real instant on or after `startTime` and `duration` is a non-negative integer of seconds. |
| **Instant** | A single point in time, parsed from a strict ISO-8601 string that carries a timezone. `"2025-01-01 10:00:00"` is not an instant — it has no zone — and `parseInstant` rejects it. |
| **Compare-and-set (CAS)** | Write a row *only if* it still looks the way you expect: `updateMany({ where: { id, endTime: null }, data: {...} })`. The database evaluates the condition, so no gap exists between checking and writing. |
| **Conditional update** | The same thing, named after the Prisma call that performs it. `updateMany` is used instead of `update` precisely because it accepts a non-unique `where` and reports how many rows matched. |
| **Zero-rows-as-conflict** | `if (result.count !== 1) return { kind: "conflict" }`. Zero matched rows means somebody else changed the row first. It is a 409, not a retry and not a 500. |
| **Lost update** | The bug CAS prevents: two requests read the same row, both write, and the second silently overwrites the first. Here it would mean the second stop rewriting the first stop's `endTime`. |
| **Read-then-write race** | The window between `findUnique` and the write. The initial read in `stopRunningEntry` exists to produce a *useful* 404/409 message; it is not the guarantee. |
| **Transaction** | `prisma.$transaction(async (tx) => ...)`: every write through `tx` commits together or not at all. Both `startTimer` and `moveTicket` use one. |
| **Transaction client (`tx`)** | The client handed to the transaction callback. Reads done through `tx` see the transaction's own uncommitted writes; reads done through the outer `prisma` do not. Using the outer client inside a transaction is a common and invisible bug. |
| **Injected client / seam** | A function that takes the Prisma client as a parameter (`createStopTimerHandler(database = prisma)`) instead of importing the singleton. The default keeps production unchanged; the parameter lets a test pass a fake. The place where you can substitute is the "seam". |
| **Partial double / fake** | A hand-written object implementing only the Prisma methods the code under test actually calls. If the code starts calling something else, the fake throws — which is a useful failure, not a flaky one. |
| **Parking position** | The temporary negative positions `moveTicket` writes before the final rewrite, so that intermediate states never collide with the positions it is about to assign. |
| **Contiguous positions** | After a move, each column's tickets are numbered 0, 1, 2, … with no gaps and no duplicates. This is an invariant the service restores on every move. |
| **No-op move** | Same column, same index. `moveTicket` returns `moved` without issuing a single update — assert the update count, not just the return value. |
| **Idempotency** | Doing the same thing twice leaves the same result as doing it once. The no-op move is idempotent; stopping a timer twice is *not*, which is why the second attempt is rejected rather than repeated. |
| **400 vs 404 vs 409** | 400: the request itself is malformed or out of bounds (bad date, negative duration, unknown field, foreign target column). 404: the addressed row does not exist. 409: the row exists but is in the wrong state for this transition (already stopped, timer already running, duration edit on a running row). A 500 means *we* failed, and its body must never contain driver text. |
| **`InputError`** | The project's own error class for "the caller sent something invalid". `safeErrorResponse` maps it (and `SyntaxError` from malformed JSON) to a 400 with a readable message, and everything else to a generic 500. |
| **Application-wide running check** | The policy that *any* running row blocks a new start, because `TimeEntry` has no user relation. It is a limitation of the schema, not a design preference — see chapter 3. |
