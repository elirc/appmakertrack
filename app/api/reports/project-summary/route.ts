import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

async function getCurrentUserId() {
  const user = await prisma.user.findFirst();
  if (!user) throw new Error("No user found");
  return user.id;
}

export async function GET(req: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: { message: "startDate and endDate are required" } },
        { status: 400 }
      );
    }

    // Get all projects for the user
    const projects = await prisma.project.findMany({
      where: {
        ownerId: userId,
        archived: false,
      },
      select: {
        id: true,
        name: true,
      },
    });

    // Get time entries aggregated by project
    const summaries = await Promise.all(
      projects.map(async (project) => {
        const result = await prisma.timeEntry.aggregate({
          where: {
            ticket: {
              projectId: project.id,
            },
            startTime: {
              gte: new Date(startDate),
              lte: new Date(endDate),
            },
          },
          _sum: {
            duration: true,
          },
        });

        const ticketCount = await prisma.ticket.count({
          where: {
            projectId: project.id,
            timeEntries: {
              some: {
                startTime: {
                  gte: new Date(startDate),
                  lte: new Date(endDate),
                },
              },
            },
          },
        });

        return {
          projectId: project.id,
          projectName: project.name,
          totalSeconds: result._sum.duration || 0,
          ticketCount,
        };
      })
    );

    // Sort by totalSeconds descending
    summaries.sort((a, b) => b.totalSeconds - a.totalSeconds);

    const grandTotal = summaries.reduce((sum, s) => sum + s.totalSeconds, 0);

    return NextResponse.json({
      data: {
        projects: summaries,
        grandTotal,
      },
    });
  } catch (error: unknown) {
    console.error("Error fetching project summary:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch project summary";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
