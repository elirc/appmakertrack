import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseEntryPatch, parseManualEntry, parseMoveInput, parseStopInput } from "@/lib/time-entry-validation";
import { safeErrorResponse } from "@/lib/api-errors";
import { startTimer, stopRunningEntry } from "@/lib/time-entry-service";
import { moveTicket } from "@/lib/board-service";

export function createManualEntryHandler(database = prisma) {
  return async function handleManualEntry(req: NextRequest, { params }: { params: Promise<{ ticketId: string }> }) {
    try {
      const { ticketId } = await params;
      const ticket = await database.ticket.findUnique({ where: { id: ticketId }, select: { id: true } });
      if (!ticket) return NextResponse.json({ error: { message: "Ticket not found" } }, { status: 404 });
      const body = parseManualEntry(await req.json());
      const entry = await database.timeEntry.create({ data: { ticketId, startTime: body.startTime, endTime: body.endTime, duration: body.duration, notes: body.notes === undefined ? null : body.notes, isManual: true } });
      return NextResponse.json({ data: entry }, { status: 201 });
    } catch (error: unknown) {
      console.error("Error creating time entry:", error);
      return safeErrorResponse(error, "Failed to create time entry");
    }
  };
}

export function createStartTimerHandler(database = prisma) {
  return async function handleStartTimer(_req: NextRequest, { params }: { params: Promise<{ ticketId: string }> }) {
    try {
      const { ticketId } = await params;
      const result = await startTimer(database, ticketId);
      if (result.kind === "missing") return NextResponse.json({ error: { message: "Ticket not found" } }, { status: 404 });
      if (result.kind === "conflict") return NextResponse.json({ error: { message: "Timer already running", code: "TIMER_ALREADY_RUNNING" }, runningTicketId: result.runningTicketId }, { status: 409 });
      return NextResponse.json({ data: result.entry }, { status: 201 });
    } catch (error: unknown) {
      console.error("Error starting timer:", error);
      return safeErrorResponse(error, "Failed to start timer");
    }
  };
}

export function createStopTimerHandler(database = prisma) {
  return async function handleStopTimer(req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
    try {
      const { entryId } = await params;
      const body = parseStopInput(await req.json());
      const result = await stopRunningEntry(database, entryId, body.endTime, body.notes);
      if (result.kind === "missing") return NextResponse.json({ error: { message: "Time entry not found" } }, { status: 404 });
      if (result.kind === "conflict") return NextResponse.json({ error: { message: "Timer is already stopped", code: "TIMER_ALREADY_STOPPED" } }, { status: 409 });
      return NextResponse.json({ data: result.entry });
    } catch (error: unknown) {
      console.error("Error stopping timer:", error);
      return safeErrorResponse(error, "Failed to stop timer");
    }
  };
}

export function createPatchEntryHandler(database = prisma) {
  return async function handlePatchEntry(req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
    try {
      const { entryId } = await params;
      const body = parseEntryPatch(await req.json());
      const existing = await database.timeEntry.findUnique({ where: { id: entryId } });
      if (!existing) return NextResponse.json({ error: { message: "Time entry not found" } }, { status: 404 });
      if (existing.endTime === null && body.duration !== undefined) {
        return NextResponse.json({ error: { message: "Running timers must be stopped before changing duration", code: "RUNNING_TIMER" } }, { status: 409 });
      }
      const entry = await database.timeEntry.update({ where: { id: entryId }, data: { ...body } });
      return NextResponse.json({ data: entry });
    } catch (error: unknown) {
      console.error("Error updating time entry:", error);
      return safeErrorResponse(error, "Failed to update time entry");
    }
  };
}

export function createDeleteEntryHandler(database = prisma) {
  return async function handleDeleteEntry(_req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
    try {
      const { entryId } = await params;
      const existing = await database.timeEntry.findUnique({ where: { id: entryId } });
      if (!existing) return NextResponse.json({ error: { message: "Time entry not found" } }, { status: 404 });
      await database.timeEntry.delete({ where: { id: entryId } });
      return NextResponse.json({ data: { deleted: true } });
    } catch (error: unknown) {
      console.error("Error deleting time entry:", error);
      return safeErrorResponse(error, "Failed to delete time entry");
    }
  };
}

export function createMoveTicketHandler(database = prisma) {
  return async function handleMoveTicket(req: NextRequest, { params }: { params: Promise<{ ticketId: string }> }) {
    try {
      const { ticketId } = await params;
      const body = parseMoveInput(await req.json());
      const result = await moveTicket(database, ticketId, body.columnId, body.position);
      if (result.kind === "missing") return NextResponse.json({ error: { message: "Ticket not found" } }, { status: 404 });
      if (result.kind === "invalid-target") return NextResponse.json({ error: { message: "Target column must belong to the ticket project" } }, { status: 400 });

      const affected = await database.ticket.findMany({
        where: { projectId: result.projectId, OR: [{ columnId: result.sourceColumnId }, { columnId: result.targetColumnId }] },
        include: { assignee: true },
        orderBy: [{ columnId: "asc" }, { position: "asc" }],
      });
      return NextResponse.json({ data: { affected } });
    } catch (error: unknown) {
      console.error("Error moving ticket:", error);
      return safeErrorResponse(error, "Failed to move ticket");
    }
  };
}
