import { InputError, parseSeconds } from "@/lib/time-entry-validation";
import type { PrismaClient } from "@prisma/client";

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

export async function startTimer(prisma: PrismaClient, ticketId: string, now = new Date()) {
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true } });
  if (!ticket) return { kind: "missing" as const };
  return prisma.$transaction(async (tx) => {
    const running = await tx.timeEntry.findFirst({ where: { endTime: null } });
    if (running) return { kind: "conflict" as const, runningTicketId: running.ticketId };
    return { kind: "started" as const, entry: await tx.timeEntry.create({ data: { ticketId, startTime: now, endTime: null, duration: null, isManual: false } }) };
  });
}
