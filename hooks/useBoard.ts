import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { CreateTicketInput, MoveTicketInput } from "@/types";

export function useBoard(projectId: string) {
  return useQuery({
    queryKey: ["board", projectId],
    queryFn: () => api.board.get(projectId),
    enabled: !!projectId,
  });
}

export function useCreateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectId, data }: { projectId: string; data: CreateTicketInput }) =>
      api.tickets.create(projectId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["board", variables.projectId] });
    },
  });
}

export function useMoveTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: MoveTicketInput }) =>
      api.tickets.move(ticketId, data),
    onSuccess: () => {
      // Invalidate all boards since we don't know which project
      queryClient.invalidateQueries({ queryKey: ["board"] });
    },
  });
}
