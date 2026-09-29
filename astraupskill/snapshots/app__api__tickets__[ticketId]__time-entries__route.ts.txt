import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CreateTimeEntryInput } from "@/types";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;

    const entries = await prisma.timeEntry.findMany({
      where: { ticketId },
      orderBy: { startTime: "desc" },
    });

    return NextResponse.json({ data: entries });
  } catch (error: unknown) {
    console.error("Error fetching time entries:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch time entries";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const { ticketId } = await params;
    const body: CreateTimeEntryInput = await req.json();

    // Validate
    if (!body.startTime || !body.endTime || !body.duration) {
      return NextResponse.json(
        { error: { message: "startTime, endTime, and duration are required" } },
        { status: 400 }
      );
    }

    const entry = await prisma.timeEntry.create({
      data: {
        ticketId,
        startTime: new Date(body.startTime),
        endTime: new Date(body.endTime),
        duration: body.duration,
        notes: body.notes || null,
        isManual: true,
      },
    });

    return NextResponse.json({ data: entry }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating time entry:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create time entry";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
