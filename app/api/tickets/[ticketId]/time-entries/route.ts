import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { safeErrorResponse } from "@/lib/api-errors";
import { createManualEntryHandler } from "@/lib/time-entry-handlers";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ ticketId: string }> }) {
  try {
    const { ticketId } = await params;
    const entries = await prisma.timeEntry.findMany({ where: { ticketId }, orderBy: { startTime: "desc" } });
    return NextResponse.json({ data: entries });
  } catch (error: unknown) {
    console.error("Error fetching time entries:", error);
    return safeErrorResponse(error, "Failed to fetch time entries");
  }
}

export const POST = createManualEntryHandler();
