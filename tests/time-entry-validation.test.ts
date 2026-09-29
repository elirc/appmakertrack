/* Partial Prisma doubles intentionally use `any` so each test can model only the methods under test. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseEntryPatch, parseInstant, parseManualEntry, parseMoveInput, parseSeconds, parseStopInput } from "@/lib/time-entry-validation";
import { startTimer, stopRunningEntry } from "@/lib/time-entry-service";
import { moveTicket } from "@/lib/board-service";
import { createDeleteEntryHandler, createManualEntryHandler, createMoveTicketHandler, createPatchEntryHandler, createStartTimerHandler, createStopTimerHandler } from "@/lib/time-entry-handlers";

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

test("stop route handler returns 200, 404 and 409 through the injected client", async () => {
  let reads = 0;
  const running = { id: "e1", startTime: new Date("2025-01-01T10:00:00Z"), endTime: null };
  const winner = {
    timeEntry: {
      findUnique: async () => reads++ === 0 ? running : { ...running, endTime: new Date("2025-01-01T10:00:05Z"), duration: 5, notes: null },
      updateMany: async () => ({ count: 1 }),
    },
  } as any;
  const request = { json: async () => ({ endTime: "2025-01-01T10:00:05.000Z", notes: null }) } as any;
  const okResponse = await createStopTimerHandler(winner)(request, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(okResponse.status, 200);
  assert.equal((await okResponse.json()).data.duration, 5);

  const missing = { timeEntry: { findUnique: async () => null } } as any;
  const missingResponse = await createStopTimerHandler(missing)(request, { params: Promise.resolve({ entryId: "gone" }) });
  assert.equal(missingResponse.status, 404);

  const loser = { timeEntry: { findUnique: async () => running, updateMany: async () => ({ count: 0 }) } } as any;
  const conflictResponse = await createStopTimerHandler(loser)(request, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(conflictResponse.status, 409);
  assert.equal((await conflictResponse.json()).error.code, "TIMER_ALREADY_STOPPED");

  const broken = { timeEntry: { findUnique: async () => { throw new Error("secret SQL detail"); } } } as any;
  const brokenResponse = await createStopTimerHandler(broken)(request, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(brokenResponse.status, 500);
  assert.deepEqual(await brokenResponse.json(), { error: { message: "Failed to stop timer" } });
});

test("patch route handler rejects a running duration edit with 409 and applies a notes-only edit", async () => {
  const runningDatabase = { timeEntry: { findUnique: async () => ({ id: "e1", endTime: null }), update: async () => { throw new Error("must not write"); } } } as any;
  const conflictResponse = await createPatchEntryHandler(runningDatabase)({ json: async () => ({ duration: 30 }) } as any, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(conflictResponse.status, 409);
  assert.equal((await conflictResponse.json()).error.code, "RUNNING_TIMER");

  const writes: unknown[] = [];
  const notesDatabase = {
    timeEntry: {
      findUnique: async () => ({ id: "e1", endTime: null }),
      update: async (args: any) => { writes.push(args); return { id: "e1", notes: null }; },
    },
  } as any;
  const notesResponse = await createPatchEntryHandler(notesDatabase)({ json: async () => ({ notes: null }) } as any, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(notesResponse.status, 200);
  assert.deepEqual(writes[0], { where: { id: "e1" }, data: { notes: null } });

  const missingResponse = await createPatchEntryHandler({ timeEntry: { findUnique: async () => null } } as any)({ json: async () => ({ notes: "x" }) } as any, { params: Promise.resolve({ entryId: "gone" }) });
  assert.equal(missingResponse.status, 404);

  const badInputResponse = await createPatchEntryHandler({} as any)({ json: async () => ({}) } as any, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(badInputResponse.status, 400);
  assert.match((await badInputResponse.json()).error.message, /duration or notes/);
});

test("delete route handler checks existence before removing the row", async () => {
  let deletes = 0;
  const missing = { timeEntry: { findUnique: async () => null, delete: async () => { deletes += 1; return {}; } } } as any;
  const missingResponse = await createDeleteEntryHandler(missing)({} as any, { params: Promise.resolve({ entryId: "gone" }) });
  assert.equal(missingResponse.status, 404);
  assert.equal(deletes, 0);

  const present = { timeEntry: { findUnique: async () => ({ id: "e1" }), delete: async () => { deletes += 1; return {}; } } } as any;
  const okResponse = await createDeleteEntryHandler(present)({} as any, { params: Promise.resolve({ entryId: "e1" }) });
  assert.equal(okResponse.status, 200);
  assert.deepEqual(await okResponse.json(), { data: { deleted: true } });
  assert.equal(deletes, 1);
});

test("move route handler maps service outcomes to 200, 400 and 404 and scopes the response", async () => {
  const state = {
    tickets: [
      { id: "a", projectId: "p", columnId: "one", position: 0 },
      { id: "b", projectId: "p", columnId: "one", position: 1 },
      { id: "z", projectId: "other", columnId: "elsewhere", position: 0 },
    ],
    columns: [{ id: "one", projectId: "p" }, { id: "two", projectId: "p" }, { id: "foreign", projectId: "other" }],
  };
  const database: any = {
    $transaction: async (callback: (tx: any) => Promise<unknown>) => callback(database),
    ticket: {
      // Prisma hands back detached rows, so the fake clones: a row read before the
      // writes must not change underneath the service when a later update lands.
      findUnique: async ({ where: { id } }: any) => { const row = state.tickets.find((t) => t.id === id); return row ? { ...row } : null; },
      findMany: async ({ where }: any) => {
        if (where.columnId !== undefined) return state.tickets.filter((t) => t.columnId === where.columnId).sort((a, b) => a.position - b.position).map((t) => ({ ...t }));
        const columns = where.OR.map((clause: any) => clause.columnId);
        return state.tickets
          .filter((t) => t.projectId === where.projectId && columns.includes(t.columnId))
          .sort((a, b) => a.columnId.localeCompare(b.columnId) || a.position - b.position)
          .map((t) => ({ ...t }));
      },
      update: async ({ where: { id }, data }: any) => { Object.assign(state.tickets.find((t) => t.id === id) as object, data); return null; },
    },
    column: { findUnique: async ({ where: { id } }: any) => state.columns.find((c) => c.id === id) ?? null },
  };

  const okResponse = await createMoveTicketHandler(database)({ json: async () => ({ columnId: "two", position: 0 }) } as any, { params: Promise.resolve({ ticketId: "a" }) });
  assert.equal(okResponse.status, 200);
  const affected = (await okResponse.json()).data.affected;
  assert.deepEqual(affected.map((t: any) => t.id), ["b", "a"]);
  assert.equal(affected.some((t: any) => t.projectId === "other"), false);

  const foreignResponse = await createMoveTicketHandler(database)({ json: async () => ({ columnId: "foreign", position: 0 }) } as any, { params: Promise.resolve({ ticketId: "b" }) });
  assert.equal(foreignResponse.status, 400);
  assert.match((await foreignResponse.json()).error.message, /must belong to the ticket project/);

  const missingResponse = await createMoveTicketHandler(database)({ json: async () => ({ columnId: "two", position: 0 }) } as any, { params: Promise.resolve({ ticketId: "nope" }) });
  assert.equal(missingResponse.status, 404);

  const badInputResponse = await createMoveTicketHandler(database)({ json: async () => ({ columnId: "two", position: -1 }) } as any, { params: Promise.resolve({ ticketId: "a" }) });
  assert.equal(badInputResponse.status, 400);
  assert.match((await badInputResponse.json()).error.message, /safe integer/);
});
