import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { format } from "date-fns";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const projectId = searchParams.get("projectId");

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: { message: "startDate and endDate are required" } },
        { status: 400 }
      );
    }

    const entries = await prisma.timeEntry.findMany({
      where: {
        startTime: {
          gte: new Date(startDate),
          lte: new Date(endDate),
        },
        ...(projectId && {
          ticket: {
            projectId,
          },
        }),
      },
      include: {
        ticket: {
          select: {
            id: true,
            title: true,
            project: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: { startTime: "desc" },
    });

    // Calculate daily totals
    const dailyTotals: Record<string, number> = {};
    entries.forEach((entry) => {
      const day = format(entry.startTime, "yyyy-MM-dd");
      dailyTotals[day] = (dailyTotals[day] || 0) + (entry.duration || 0);
    });

    // Calculate weekly total
    const weeklyTotal = Object.values(dailyTotals).reduce((a, b) => a + b, 0);

    return NextResponse.json({
      data: {
        entries,
        dailyTotals,
        weeklyTotal,
      },
    });
  } catch (error: unknown) {
    console.error("Error fetching timesheet:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch timesheet";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
