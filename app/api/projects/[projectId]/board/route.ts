import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        columns: {
          orderBy: { position: "asc" },
          include: {
            tickets: {
              orderBy: { position: "asc" },
              include: {
                assignee: true,
              },
            },
          },
        },
        members: {
          orderBy: { name: "asc" },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: { message: "Project not found" } },
        { status: 404 }
      );
    }

    // Calculate total time per ticket
    const ticketIds = project.columns.flatMap((c) => c.tickets.map((t) => t.id));

    const timeTotals = await prisma.timeEntry.groupBy({
      by: ["ticketId"],
      where: { ticketId: { in: ticketIds } },
      _sum: { duration: true },
    });

    const timeMap = new Map(
      timeTotals.map((t) => [t.ticketId, t._sum.duration || 0])
    );

    // Merge time totals into response
    const columnsWithTime = project.columns.map((col) => ({
      ...col,
      tickets: col.tickets.map((ticket) => ({
        ...ticket,
        totalTime: timeMap.get(ticket.id) || 0,
      })),
    }));

    return NextResponse.json({
      data: {
        project: {
          id: project.id,
          name: project.name,
          description: project.description,
          color: project.color,
        },
        columns: columnsWithTime,
        members: project.members,
      },
    });
  } catch (error: unknown) {
    console.error("Error fetching board:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch board";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
