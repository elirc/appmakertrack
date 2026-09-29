import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { MoveTicketInput } from "@/types";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;
    const body: MoveTicketInput = await req.json();

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket) {
      return NextResponse.json(
        { error: { message: "Ticket not found" } },
        { status: 404 }
      );
    }

    const sameColumn = ticket.columnId === body.columnId;

    await prisma.$transaction(async (tx) => {
      if (sameColumn) {
        // Reorder within column
        if (body.position > ticket.position) {
          // Moving down: decrement positions in between
          await tx.ticket.updateMany({
            where: {
              columnId: body.columnId,
              position: { gt: ticket.position, lte: body.position },
            },
            data: { position: { decrement: 1 } },
          });
        } else if (body.position < ticket.position) {
          // Moving up: increment positions in between
          await tx.ticket.updateMany({
            where: {
              columnId: body.columnId,
              position: { gte: body.position, lt: ticket.position },
            },
            data: { position: { increment: 1 } },
          });
        }
      } else {
        // Moving to different column
        // 1. Close gap in source column
        await tx.ticket.updateMany({
          where: {
            columnId: ticket.columnId,
            position: { gt: ticket.position },
          },
          data: { position: { decrement: 1 } },
        });

        // 2. Make space in target column
        await tx.ticket.updateMany({
          where: {
            columnId: body.columnId,
            position: { gte: body.position },
          },
          data: { position: { increment: 1 } },
        });
      }

      // 3. Update the moved ticket
      await tx.ticket.update({
        where: { id: ticketId },
        data: { columnId: body.columnId, position: body.position },
      });
    });

    // Return affected tickets for UI reconciliation
    const affected = await prisma.ticket.findMany({
      where: {
        OR: [
          { columnId: ticket.columnId },
          { columnId: body.columnId },
        ],
      },
      include: {
        assignee: true,
      },
      orderBy: { position: "asc" },
    });

    return NextResponse.json({ data: { affected } });
  } catch (error: unknown) {
    console.error("Error moving ticket:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to move ticket";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
