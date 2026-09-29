"use client";

import { useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { Column } from "./Column";
import { TicketCard } from "./TicketCard";
import { useBoard, useMoveTicket } from "@/hooks/useBoard";

interface BoardProps {
  projectId: string;
  onTicketClick: (ticketId: string) => void;
}

export function Board({ projectId, onTicketClick }: BoardProps) {
  const { data: boardData, isLoading } = useBoard(projectId);
  const moveTicketMutation = useMoveTicket();
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over || !boardData) return;

    const activeTicketId = active.id as string;
    const overColumnId = over.id as string;

    // Find the active ticket and its current column
    let activeColumn = boardData.columns.find((col) =>
      col.tickets.some((t) => t.id === activeTicketId)
    );

    if (!activeColumn) return;

    // Determine if we're dropping on a column or another ticket
    let targetColumnId = overColumnId;
    let targetPosition = 0;

    // Check if we're dropping on another ticket
    const isOverTicket = boardData.columns.some((col) =>
      col.tickets.some((t) => t.id === overColumnId)
    );

    if (isOverTicket) {
      // Find the column and position of the ticket we're dropping on
      for (const col of boardData.columns) {
        const ticketIndex = col.tickets.findIndex((t) => t.id === overColumnId);
        if (ticketIndex !== -1) {
          targetColumnId = col.id;
          targetPosition = ticketIndex;
          break;
        }
      }
    } else {
      // Dropping on a column - add to end
      const targetColumn = boardData.columns.find((col) => col.id === targetColumnId);
      if (targetColumn) {
        targetPosition = targetColumn.tickets.length;
      }
    }

    // Don't do anything if dropping in the same position
    if (activeColumn.id === targetColumnId) {
      const currentPosition = activeColumn.tickets.findIndex(
        (t) => t.id === activeTicketId
      );
      if (currentPosition === targetPosition) return;
    }

    try {
      await moveTicketMutation.mutateAsync({
        ticketId: activeTicketId,
        data: {
          columnId: targetColumnId,
          position: targetPosition,
        },
      });
    } catch (error) {
      console.error("Failed to move ticket:", error);
    }
  };

  if (isLoading) {
    return (
      <div className="flex gap-4 p-4 overflow-x-auto">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="w-80 h-96 bg-gray-50 rounded-lg animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (!boardData) {
    return <div>Board not found</div>;
  }

  const activeTicket = boardData.columns
    .flatMap((col) => col.tickets)
    .find((t) => t.id === activeId);

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 p-4 overflow-x-auto">
        {boardData.columns.map((column) => (
          <Column
            key={column.id}
            column={column}
            projectId={projectId}
            onTicketClick={onTicketClick}
          />
        ))}
      </div>

      <DragOverlay>
        {activeTicket ? (
          <TicketCard ticket={activeTicket} onClick={() => {}} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
