import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { StopTimerInput } from "@/types";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ entryId: string }> }
) {
  try {
    const { entryId } = await params;
    const body: StopTimerInput = await req.json();

    const entry = await prisma.timeEntry.findUnique({
      where: { id: entryId },
    });

    if (!entry || entry.endTime) {
      return NextResponse.json(
        { error: { message: "No running timer found" } },
        { status: 400 }
      );
    }

    const endTime = body.endTime ? new Date(body.endTime) : new Date();
    const duration = Math.round(
      (endTime.getTime() - entry.startTime.getTime()) / 1000
    );

    const updated = await prisma.timeEntry.update({
      where: { id: entryId },
      data: {
        endTime,
        duration,
        notes: body.notes || null,
      },
    });

    return NextResponse.json({ data: updated });
  } catch (error: unknown) {
    console.error("Error stopping timer:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to stop timer";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
