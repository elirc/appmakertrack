import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CreateTicketInput } from "@/types";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;

    const tickets = await prisma.ticket.findMany({
      where: { projectId },
      include: {
        assignee: true,
        column: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ data: tickets });
  } catch (error: unknown) {
    console.error("Error fetching tickets:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch tickets";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;
    const body: CreateTicketInput = await req.json();

    if (!body.title || body.title.trim() === "") {
      return NextResponse.json(
        { error: { message: "Ticket title is required" } },
        { status: 400 }
      );
    }

    if (!body.columnId) {
      return NextResponse.json(
        { error: { message: "Column ID is required" } },
        { status: 400 }
      );
    }

    // Get max position in column
    const maxPosition = await prisma.ticket.aggregate({
      where: { columnId: body.columnId },
      _max: { position: true },
    });

    const ticket = await prisma.ticket.create({
      data: {
        title: body.title.trim(),
        description: body.description?.trim() || null,
        projectId,
        columnId: body.columnId,
        assigneeId: body.assigneeId || null,
        position: (maxPosition._max.position ?? -1) + 1,
      },
      include: {
        assignee: true,
        column: true,
      },
    });

    return NextResponse.json({ data: ticket }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating ticket:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create ticket";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
