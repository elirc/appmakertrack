# 03 — worked change

The original manual POST checked `!body.duration`, which rejected a valid zero and accepted invalid dates because it only checked truthiness. The repaired route calls `parseManualEntry(await req.json())`. It permits `{startTime, endTime, duration: 0, notes: null}`, rejects unknown fields, rejects reversed instants, and sends Date objects plus a validated integer to Prisma. If duration is omitted, it derives elapsed seconds. If provided, it is a deliberate manual override and still must be a nonnegative safe integer.

The original stop route read a row, returned 400 for both missing and already-stopped rows, then unconditionally updated it. The repaired route distinguishes 404 missing from 409 already stopped. It validates the optional body, defaults endTime to now, enforces ordering, computes a nonnegative duration, and calls `updateMany` with `endTime: null`. It preserves notes when omitted and clears them only when the request says null. A zero update count returns a conflict, so the second stopper cannot overwrite the first completion.

Start now executes its global running check and create in a Prisma transaction. The existing application policy is global: any running row blocks a new start. The error response carries the existing ticket id for UI feedback and uses conflict status. This transaction reduces the check/create gap for the SQLite connection; it is not a distributed lock or identity-aware per-user timer policy.

For board movement, the route validates the body before Prisma, then calls `moveTicket` in `lib/board-service.ts`. The service reads the source and target inside `$transaction`, rejects a target from another project before updates, treats same-column same-index as a no-op, clamps an oversized index to the end, and assigns contiguous positions after temporarily parking affected rows. The route then selects only tickets from the source project. The repair preserves the UI response shape and does not redesign drag-and-drop.

The worked implementation deliberately does not add a new identity layer. Existing routes use a fixed/demo data model, and adding an actor parameter would create false confidence. The right follow-up is to define ownership in the schema, resolve the actor from a trusted session, and add cross-user tests. Until then, the code’s state and project checks are the demonstrated guarantees.

A second follow-up **has now been taken**: every route wrapper takes an injected Prisma client. `lib/time-entry-handlers.ts` exports `createManualEntryHandler`, `createStartTimerHandler`, `createStopTimerHandler`, `createPatchEntryHandler`, `createDeleteEntryHandler` and `createMoveTicketHandler`, each declared as `export function createXHandler(database = prisma)`. The five route files are now two lines each, for example `app/api/time-entries/[entryId]/stop/route.ts`:

```ts
import { createStopTimerHandler } from "@/lib/time-entry-handlers";

export const POST = createStopTimerHandler();
```

The default parameter keeps production behaviour byte-identical - the route still uses the singleton from `lib/db.ts` - while a test can call `createStopTimerHandler(fake)(request, { params })` and assert the real `NextResponse` status and body without touching the real client. That is what chapter 4's response-level tests do. Note what this does **not** buy: an injected fake still proves nothing about SQLite transactions or locking. For that, see the temporary-database harness in `tests/board-service.integration.test.ts`.

The implementation also keeps response construction after the mutation. A stop response comes from a fresh row lookup and verifies that it is completed, while move response comes from a project-scoped query after the transaction. That avoids returning an optimistic object that does not match persisted values. The same pattern should be used if a future route adds audit events or notifications: write and read boundaries should be explicit in the test and the course.

## Follow the actual conditional write

The executable service below is copied from lib/time-entry-service.ts. Read each await as a point where another request may run. The conditional update protects the running-to-stopped transition. The final lookup can observe a subsequent notes/duration edit, so this code does not promise a byte-identical replay or lock the returned representation.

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

For a deterministic exercise, call this with start 2025-01-01T10:00:00Z and requested end 2025-01-01T10:00:05Z. The update data must contain duration 5. Passing undefined notes omits the property, whereas null includes it. The tests below observe these exact Prisma arguments. A losing count returns a conflict before the final lookup.
