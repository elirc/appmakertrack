import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { UpdateMemberInput } from "@/types";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; memberId: string }> }
) {
  try {
    const { memberId, projectId } = await params;
    const body: UpdateMemberInput = await req.json();

    const member = await prisma.projectMember.update({
      where: {
        id: memberId,
        projectId,
      },
      data: {
        ...(body.name && { name: body.name.trim() }),
        ...(body.color && { color: body.color }),
      },
    });

    return NextResponse.json({ data: member });
  } catch (error: unknown) {
    console.error("Error updating member:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to update member";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; memberId: string }> }
) {
  try {
    const { memberId, projectId } = await params;

    // Delete member (tickets will be unassigned via onDelete: SetNull)
    await prisma.projectMember.delete({
      where: {
        id: memberId,
        projectId,
      },
    });

    return NextResponse.json({ data: { deleted: true } });
  } catch (error: unknown) {
    console.error("Error deleting member:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to delete member";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
