"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { TicketCard } from "./TicketCard";
import { Button } from "@/components/ui/Button";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { useCreateTicket } from "@/hooks/useBoard";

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

interface Column {
  id: string;
  name: string;
  tickets: Ticket[];
}

interface ColumnProps {
  column: Column;
  projectId: string;
  onTicketClick: (ticketId: string) => void;
}

export function Column({ column, projectId, onTicketClick }: ColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const [showAddTicket, setShowAddTicket] = useState(false);
  const [newTicketTitle, setNewTicketTitle] = useState("");
  const createTicketMutation = useCreateTicket();

  const handleAddTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketTitle.trim()) return;

    try {
      await createTicketMutation.mutateAsync({
        projectId,
        data: {
          title: newTicketTitle.trim(),
          columnId: column.id,
        },
      });
      setNewTicketTitle("");
      setShowAddTicket(false);
    } catch (error) {
      console.error("Failed to create ticket:", error);
    }
  };

  return (
    <div className="w-80 flex-shrink-0 bg-gray-50 rounded-lg p-3">
      {/* Column Header */}
      <div className="flex justify-between items-center mb-3">
        <h3 className="font-semibold text-gray-700">{column.name}</h3>
        <span className="text-sm text-gray-500">{column.tickets.length}</span>
      </div>

      {/* Tickets List */}
      <div ref={setNodeRef} className="min-h-[200px]">
        <SortableContext
          items={column.tickets.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-2">
            {column.tickets.map((ticket) => (
              <TicketCard
                key={ticket.id}
                ticket={ticket}
                onClick={() => onTicketClick(ticket.id)}
              />
            ))}
          </div>
        </SortableContext>
      </div>

      {/* Add Ticket Form */}
      {showAddTicket ? (
        <form onSubmit={handleAddTicket} className="mt-2">
          <Input
            value={newTicketTitle}
            onChange={(e) => setNewTicketTitle(e.target.value)}
            placeholder="Enter ticket title"
            autoFocus
            onBlur={() => {
              if (!newTicketTitle.trim()) {
                setShowAddTicket(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setNewTicketTitle("");
                setShowAddTicket(false);
              }
            }}
          />
          <div className="flex gap-1 mt-1">
            <Button
              type="submit"
              size="sm"
              loading={createTicketMutation.isPending}
            >
              Add
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setNewTicketTitle("");
                setShowAddTicket(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAddTicket(true)}
          className="w-full mt-2 text-gray-600"
        >
          + Add Ticket
        </Button>
      )}
    </div>
  );
}
