import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ entryId: string }> }
) {
  try {
    const { entryId } = await params;
    const body = await req.json();

    const entry = await prisma.timeEntry.update({
      where: { id: entryId },
      data: {
        ...(body.notes !== undefined && { notes: body.notes }),
        ...(body.duration !== undefined && { duration: body.duration }),
      },
    });

    return NextResponse.json({ data: entry });
  } catch (error: unknown) {
    console.error("Error updating time entry:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to update time entry";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ entryId: string }> }
) {
  try {
    const { entryId } = await params;

    await prisma.timeEntry.delete({
      where: { id: entryId },
    });

    return NextResponse.json({ data: { deleted: true } });
  } catch (error: unknown) {
    console.error("Error deleting time entry:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to delete time entry";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
