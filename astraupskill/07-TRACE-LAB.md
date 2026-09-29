# 07 — trace lab

Trace a manual POST for ticket `t1` with start `2025-02-03T09:00:00Z`, end `2025-02-03T09:45:00Z`, duration `2700`, and notes omitted. The route awaits params, verifies that the ticket exists (otherwise 404), parses JSON, and sends the plain object to `parseManualEntry`. The field set matches the allowlist; both strings become valid Date objects; end is later than start; 2700 fits Prisma Int; notes stays undefined in the parser and becomes null in create data. Prisma receives `ticketId: "t1"`, those Date objects, duration 2700, and `isManual: true`. The route responds 201 with the created row.

Now trace a stop. The route parses `{notes:null}`; endTime is absent, so it chooses `new Date()`. It reads the entry. If the row is missing, the response is 404. If endTime is already populated, it is 409. If it is running but the clock is before start, InputError returns 400. Otherwise duration is computed and `updateMany` executes with the row id and `endTime:null`. Count one wins; count zero reports that another request stopped it. The final `findUnique` returns the committed row.

For a board move from column A to B, the route parses column id and position, then calls `moveTicket`. The service reads ticket, target, source siblings, and target siblings within one transaction. A different project returns an invalid-target result before any update. A same-column no-op returns without writes. A real move parks affected rows at temporary negative positions, assigns contiguous zero-based positions, and clamps an oversized index to the target end. The route then queries only the ticket’s project and source/target columns. The response’s `affected` list therefore supports UI reconciliation without exposing a foreign project.

Observe the error boundaries separately. JSON parsing fails before validator logic and becomes a generic 400 message. Validator failures are 400. Missing rows are 404. Already completed or losing-stop conflicts are 409. Unexpected Prisma failures are 500 with a route-specific safe fallback, while server logs retain diagnostics. There is no trusted actor resolver in these routes; project consistency does not establish user authorization.

The timer store in `stores/timer-store.ts` calculates display seconds from `Date.now()` and resets local state on stop. That state is optimistic UI only. If a network stop fails with 409, the caller should refetch the entry and restore the server state rather than assuming the local counter won. This is a client integration follow-up, not a server transaction claim.

For move requests, the client computes a target position from the dragged card. The server still owns bounds, project relation, and range updates. The trace therefore starts with a potentially untrusted JSON body even though the call originated in `Board.tsx`.

## The stop, line by line

The stop trace above is fifteen lines of real code, from `lib/time-entry-service.ts:4-15`. The conditional `updateMany` with `endTime: null` is the race guard: the loser gets `count === 0` and the caller turns that into the 409.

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

