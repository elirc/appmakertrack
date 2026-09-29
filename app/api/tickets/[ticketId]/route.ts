import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { UpdateTicketInput } from "@/types";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        assignee: true,
        column: true,
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        timeEntries: {
          orderBy: { startTime: "desc" },
        },
      },
    });

    if (!ticket) {
      return NextResponse.json(
        { error: { message: "Ticket not found" } },
        { status: 404 }
      );
    }

    return NextResponse.json({ data: ticket });
  } catch (error: unknown) {
    console.error("Error fetching ticket:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch ticket";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;
    const body: UpdateTicketInput = await req.json();

    const ticket = await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        ...(body.title && { title: body.title.trim() }),
        ...(body.description !== undefined && { description: body.description?.trim() || null }),
        ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId }),
      },
      include: {
        assignee: true,
        column: true,
      },
    });

    return NextResponse.json({ data: ticket });
  } catch (error: unknown) {
    console.error("Error updating ticket:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to update ticket";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;

    await prisma.ticket.delete({
      where: { id: ticketId },
    });

    return NextResponse.json({ data: { deleted: true } });
  } catch (error: unknown) {
    console.error("Error deleting ticket:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to delete ticket";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
