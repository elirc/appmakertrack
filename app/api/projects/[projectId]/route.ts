import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { UpdateProjectInput } from "@/types";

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
        },
        members: {
          orderBy: { name: "asc" },
        },
        _count: {
          select: { tickets: true },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: { message: "Project not found" } },
        { status: 404 }
      );
    }

    return NextResponse.json({ data: project });
  } catch (error: unknown) {
    console.error("Error fetching project:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch project";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;
    const body: UpdateProjectInput = await req.json();

    const project = await prisma.project.update({
      where: { id: projectId },
      data: {
        ...(body.name && { name: body.name.trim() }),
        ...(body.description !== undefined && { description: body.description?.trim() || null }),
        ...(body.color && { color: body.color }),
        ...(body.archived !== undefined && { archived: body.archived }),
      },
      include: {
        columns: true,
        members: true,
      },
    });

    return NextResponse.json({ data: project });
  } catch (error: unknown) {
    console.error("Error updating project:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to update project";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;

    // Soft delete by archiving
    await prisma.project.update({
      where: { id: projectId },
      data: { archived: true },
    });

    return NextResponse.json({ data: { deleted: true } });
  } catch (error: unknown) {
    console.error("Error deleting project:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to delete project";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
