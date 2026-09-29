import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CreateProjectInput } from "@/types";

// For MVP, we'll hardcode the user ID (first user in DB)
// In production, this would come from session/auth
async function getCurrentUserId() {
  const user = await prisma.user.findFirst();
  if (!user) {
    throw new Error("No user found. Please run the seed script.");
  }
  return user.id;
}

export async function GET() {
  try {
    const userId = await getCurrentUserId();

    const projects = await prisma.project.findMany({
      where: {
        ownerId: userId,
        archived: false,
      },
      include: {
        _count: {
          select: { tickets: true },
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
    });

    // Calculate total time per project
    const projectsWithTime = await Promise.all(
      projects.map(async (project) => {
        const timeResult = await prisma.timeEntry.aggregate({
          where: {
            ticket: {
              projectId: project.id,
            },
          },
          _sum: {
            duration: true,
          },
        });

        return {
          ...project,
          totalTime: timeResult._sum.duration || 0,
        };
      })
    );

    return NextResponse.json({ data: projectsWithTime });
  } catch (error: unknown) {
    console.error("Error fetching projects:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch projects";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    const body: CreateProjectInput = await req.json();

    // Validate input
    if (!body.name || body.name.trim() === "") {
      return NextResponse.json(
        { error: { message: "Project name is required" } },
        { status: 400 }
      );
    }

    // Create project with default columns
    const project = await prisma.project.create({
      data: {
        name: body.name.trim(),
        description: body.description?.trim() || null,
        color: body.color || "#3B82F6",
        ownerId: userId,
        columns: {
          create: [
            { name: "Backlog", position: 0 },
            { name: "In Progress", position: 1 },
            { name: "Done", position: 2 },
          ],
        },
      },
      include: {
        columns: true,
        members: true,
        _count: {
          select: { tickets: true },
        },
      },
    });

    return NextResponse.json({ data: { ...project, totalTime: 0 } }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating project:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create project";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
