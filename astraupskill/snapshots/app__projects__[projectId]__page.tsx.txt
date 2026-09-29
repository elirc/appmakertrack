"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useBoard } from "@/hooks/useBoard";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";

interface PageProps {
  params: Promise<{ projectId: string }>;
}

export default function ProjectBoardPage({ params }: PageProps) {
  const { projectId } = use(params);
  const { data: boardData, isLoading } = useBoard(projectId);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 py-8">
          <div className="h-8 w-48 bg-gray-200 rounded animate-pulse mb-4" />
          <div className="h-96 bg-gray-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (!boardData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Project not found
          </h2>
          <Link href="/">
            <Button>Go Home</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/">
                <Button variant="ghost" size="sm">
                  ← Back
                </Button>
              </Link>
              <div className="flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: boardData.project.color || "#3B82F6" }}
                />
                <h1 className="text-2xl font-bold text-gray-900">
                  {boardData.project.name}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link href={`/projects/${projectId}/members`}>
                <Button variant="secondary" size="sm">
                  Team Members
                </Button>
              </Link>
              <Link href={`/projects/${projectId}/timesheet`}>
                <Button variant="secondary" size="sm">
                  Timesheet
                </Button>
              </Link>
            </div>
          </div>

          {boardData.project.description && (
            <p className="mt-2 text-sm text-gray-600">
              {boardData.project.description}
            </p>
          )}
        </div>
      </div>

      {/* Board */}
      <Board projectId={projectId} onTicketClick={setSelectedTicketId} />

      {/* TODO: Ticket Detail Modal */}
      {/* {selectedTicketId && (
        <TicketDetailModal
          ticketId={selectedTicketId}
          onClose={() => setSelectedTicketId(null)}
        />
      )} */}
    </div>
  );
}
