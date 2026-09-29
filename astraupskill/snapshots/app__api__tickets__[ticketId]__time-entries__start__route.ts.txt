import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;

    // Check for existing running timer
    const running = await prisma.timeEntry.findFirst({
      where: { endTime: null },
    });

    if (running) {
      return NextResponse.json(
        {
          error: {
            message: "Timer already running",
            code: "TIMER_ALREADY_RUNNING",
          },
          runningTicketId: running.ticketId,
        },
        { status: 400 }
      );
    }

    const entry = await prisma.timeEntry.create({
      data: {
        ticketId,
        startTime: new Date(),
        endTime: null,
        duration: null,
        isManual: false,
      },
    });

    return NextResponse.json({ data: entry }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error starting timer:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to start timer";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
