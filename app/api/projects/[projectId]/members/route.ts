import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generateRandomColor } from "@/lib/utils";
import { CreateMemberInput } from "@/types";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await params;

    const members = await prisma.projectMember.findMany({
      where: { projectId },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ data: members });
  } catch (error: unknown) {
    console.error("Error fetching members:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to fetch members";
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
    const body: CreateMemberInput = await req.json();

    if (!body.name || body.name.trim() === "") {
      return NextResponse.json(
        { error: { message: "Member name is required" } },
        { status: 400 }
      );
    }

    const member = await prisma.projectMember.create({
      data: {
        name: body.name.trim(),
        color: body.color || generateRandomColor(),
        projectId,
      },
    });

    return NextResponse.json({ data: member }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating member:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create member";
    return NextResponse.json(
      { error: { message: errorMessage } },
      { status: 500 }
    );
  }
}
