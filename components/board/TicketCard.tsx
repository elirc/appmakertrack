"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card } from "@/components/ui/Card";
import { formatDuration } from "@/lib/utils";

interface Ticket {
  id: string;
  title: string;
  assignee: {
    id: string;
    name: string;
    color: string | null;
  } | null;
  totalTime?: number;
}

interface TicketCardProps {
  ticket: Ticket;
  onClick: () => void;
}

export function TicketCard({ ticket, onClick }: TicketCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: ticket.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <Card
        className="p-3 cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow bg-white"
        onClick={onClick}
      >
        <p className="font-medium text-sm mb-2">{ticket.title}</p>
        <div className="flex justify-between items-center">
          {ticket.assignee ? (
            <div className="flex items-center gap-1">
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center text-xs text-white font-medium"
                style={{ backgroundColor: ticket.assignee.color || "#3B82F6" }}
              >
                {ticket.assignee.name.charAt(0).toUpperCase()}
              </div>
              <span className="text-xs text-gray-600">{ticket.assignee.name}</span>
            </div>
          ) : (
            <div />
          )}
          {ticket.totalTime && ticket.totalTime > 0 ? (
            <span className="text-xs text-gray-500">
              {formatDuration(ticket.totalTime)}
            </span>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
