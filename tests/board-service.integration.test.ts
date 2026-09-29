/**
 * Exercise 8, made runnable. This is the temporary-database harness the course
 * previously only described.
 *
 * It is skipped by default because it shells out to the Prisma CLI and writes a
 * SQLite file. Run it deliberately:
 *
 *   APPMAKERTRACK_INTEGRATION=1 npx tsx --test tests/board-service.integration.test.ts
 *   $env:APPMAKERTRACK_INTEGRATION="1"; npx tsx --test tests/board-service.integration.test.ts   # PowerShell
 *
 * It never touches prisma/dev.db and never runs prisma/seed.ts. Everything it
 * creates lives under one unique directory in the OS temp folder, which it
 * removes in `finally`. The schema URL is a literal (`file:./dev.db`), so setting
 * DATABASE_URL alone would not redirect it: the harness writes a *copy* of the
 * schema with an absolute URL for the CLI, and passes `datasourceUrl` to the
 * client for the runtime half. Both halves must name the same file or you will
 * push tables into one database and query another.
 */
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { moveTicket } from "@/lib/board-service";
import { stopRunningEntry } from "@/lib/time-entry-service";

const enabled = process.env.APPMAKERTRACK_INTEGRATION === "1";
const options = { skip: enabled ? false : "set APPMAKERTRACK_INTEGRATION=1 to run the SQLite harness" };

async function withTemporaryDatabase(body: (prisma: PrismaClient) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "appmakertrack-"));
  const databaseFile = join(directory, "test.db");
  const schemaFile = join(directory, "schema.prisma");
  const url = `file:${databaseFile.replace(/\\/g, "/")}`;

  const schema = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8")
    .replace(/url\s*=\s*"file:[^"]*"/, `url      = "${url}"`);
  writeFileSync(schemaFile, schema);

  // Call the Prisma CLI entry point with the current node binary rather than
  // `npx`: on Windows, spawning the `.cmd` shim without a shell fails EINVAL.
  const prismaCli = join(process.cwd(), "node_modules", "prisma", "build", "index.js");
  execFileSync(process.execPath,
    [prismaCli, "db", "push", "--schema", schemaFile, "--skip-generate"],
    { stdio: "inherit" });

  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    await body(prisma);
  } finally {
    await prisma.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  }
}

async function seedBoard(prisma: PrismaClient) {
  const owner = await prisma.user.create({ data: { email: "harness@example.test", password: "unused" } });
  const project = await prisma.project.create({ data: { name: "Harness", ownerId: owner.id } });
  const other = await prisma.project.create({ data: { name: "Other", ownerId: owner.id } });
  const one = await prisma.column.create({ data: { name: "One", position: 0, projectId: project.id } });
  const two = await prisma.column.create({ data: { name: "Two", position: 1, projectId: project.id } });
  const foreign = await prisma.column.create({ data: { name: "Foreign", position: 0, projectId: other.id } });
  const tickets = [];
  for (const [position, title] of ["a", "b", "c"].entries()) {
    tickets.push(await prisma.ticket.create({ data: { title, position, projectId: project.id, columnId: one.id } }));
  }
  return { project, one, two, foreign, tickets };
}

const idsInColumn = async (prisma: PrismaClient, columnId: string) =>
  (await prisma.ticket.findMany({ where: { columnId }, orderBy: [{ position: "asc" }, { id: "asc" }] }))
    .map((ticket) => ({ title: ticket.title, position: ticket.position }));

test("moveTicket rewrites contiguous positions inside a real SQLite transaction", options, async () => {
  await withTemporaryDatabase(async (prisma) => {
    const board = await seedBoard(prisma);

    const result = await moveTicket(prisma, board.tickets[0].id, board.one.id, 2);
    assert.equal(result.kind, "moved");
    assert.deepEqual(await idsInColumn(prisma, board.one.id), [
      { title: "b", position: 0 },
      { title: "c", position: 1 },
      { title: "a", position: 2 },
    ]);
  });
});

test("moveTicket moves across columns and leaves both sides contiguous", options, async () => {
  await withTemporaryDatabase(async (prisma) => {
    const board = await seedBoard(prisma);

    assert.equal((await moveTicket(prisma, board.tickets[1].id, board.two.id, 99)).kind, "moved");
    assert.deepEqual(await idsInColumn(prisma, board.one.id), [
      { title: "a", position: 0 },
      { title: "c", position: 1 },
    ]);
    assert.deepEqual(await idsInColumn(prisma, board.two.id), [{ title: "b", position: 0 }]);
  });
});

test("moveTicket rejects a foreign target column and writes nothing", options, async () => {
  await withTemporaryDatabase(async (prisma) => {
    const board = await seedBoard(prisma);
    const before = await idsInColumn(prisma, board.one.id);

    assert.deepEqual(await moveTicket(prisma, board.tickets[0].id, board.foreign.id, 0), { kind: "invalid-target" });
    assert.deepEqual(await idsInColumn(prisma, board.one.id), before);
    assert.equal((await prisma.ticket.findMany({ where: { columnId: board.foreign.id } })).length, 0);
  });
});

test("the second stop of the same running entry loses the compare-and-set", options, async () => {
  await withTemporaryDatabase(async (prisma) => {
    const board = await seedBoard(prisma);
    const start = new Date("2025-01-01T10:00:00.000Z");
    const entry = await prisma.timeEntry.create({
      data: { ticketId: board.tickets[0].id, startTime: start, endTime: null, duration: null, isManual: false },
    });

    const first = await stopRunningEntry(prisma, entry.id, new Date("2025-01-01T10:00:05.000Z"), null);
    assert.equal(first.kind, "stopped");
    assert.equal(first.entry?.duration, 5);

    // A second stop reads a row that is already complete, so it never reaches the
    // conditional update - and if it did, `endTime: null` would match zero rows.
    const second = await stopRunningEntry(prisma, entry.id, new Date("2025-01-01T10:01:00.000Z"), null);
    assert.deepEqual(second, { kind: "conflict" });

    const stored = await prisma.timeEntry.findUnique({ where: { id: entry.id } });
    assert.equal(stored?.endTime?.toISOString(), "2025-01-01T10:00:05.000Z");
    assert.equal(stored?.duration, 5);
  });
});
