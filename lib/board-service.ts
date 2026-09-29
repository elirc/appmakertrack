import type { PrismaClient } from "@prisma/client";

type MoveResult =
  | { kind: "missing" }
  | { kind: "invalid-target" }
  | { kind: "moved"; projectId: string; sourceColumnId: string; targetColumnId: string };

/** Move a ticket using the transaction's reads and produce contiguous positions. */
export async function moveTicket(prisma: PrismaClient, ticketId: string, targetColumnId: string, requestedPosition: number): Promise<MoveResult> {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) return { kind: "missing" as const };

    const target = await tx.column.findUnique({ where: { id: targetColumnId }, select: { id: true, projectId: true } });
    if (!target || target.projectId !== ticket.projectId) return { kind: "invalid-target" as const };

    const sourceTickets = await tx.ticket.findMany({ where: { columnId: ticket.columnId }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    const sourceIndex = sourceTickets.findIndex((candidate) => candidate.id === ticket.id);
    if (sourceIndex < 0) return { kind: "missing" as const };
    const sameColumn = ticket.columnId === targetColumnId;
    if (sameColumn && requestedPosition === sourceIndex) {
      return { kind: "moved", projectId: ticket.projectId, sourceColumnId: ticket.columnId, targetColumnId };
    }

    const sourceRemaining = sourceTickets.filter((candidate) => candidate.id !== ticket.id);
    const targetTickets = sameColumn
      ? sourceRemaining
      : await tx.ticket.findMany({ where: { columnId: targetColumnId }, orderBy: [{ position: "asc" }, { id: "asc" }] });
    const targetRemaining = sameColumn ? targetTickets : [...targetTickets];
    const insertionIndex = Math.min(Math.max(requestedPosition, 0), targetRemaining.length);
    targetRemaining.splice(insertionIndex, 0, ticket);

    // Temporary positions keep intermediate rows separate from the final
    // contiguous rewrite while the transaction is in progress.
    const affected = sameColumn ? targetRemaining : [...sourceRemaining, ...targetRemaining];
    let temporary = -1;
    for (const candidate of affected) {
      await tx.ticket.update({ where: { id: candidate.id }, data: { position: temporary-- } });
    }
    if (!sameColumn) {
      for (const [position, candidate] of sourceRemaining.entries()) {
        await tx.ticket.update({ where: { id: candidate.id }, data: { position } });
      }
    }
    for (const [position, candidate] of targetRemaining.entries()) {
      await tx.ticket.update({ where: { id: candidate.id }, data: { position, ...(candidate.id === ticket.id && !sameColumn ? { columnId: targetColumnId } : {}) } });
    }

    return { kind: "moved", projectId: ticket.projectId, sourceColumnId: ticket.columnId, targetColumnId };
  });
}
