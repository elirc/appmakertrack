import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;

    const columns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { position: "asc" },
    });

    return NextResponse.json({ data: columns });
  } catch (error: unknown) {
    console.error("Error fetching columns:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch columns";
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
    const body = await req.json();

    if (!body.name || body.name.trim() === "") {
      return NextResponse.json(
        { error: { message: "Column name is required" } },
        { status: 400 }
      );
    }

    // Get max position
    const maxPosition = await prisma.column.aggregate({
      where: { projectId },
      _max: { position: true },
    });

    const column = await prisma.column.create({
      data: {
        name: body.name.trim(),
        projectId,
        position: (maxPosition._max.position ?? -1) + 1,
      },
    });

    return NextResponse.json({ data: column }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating column:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create column";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
