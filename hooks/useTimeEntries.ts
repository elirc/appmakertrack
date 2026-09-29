import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { CreateTimeEntryInput, StartTimerInput, StopTimerInput } from "@/types";

export function useTimeEntries(ticketId: string) {
  return useQuery({
    queryKey: ["timeEntries", ticketId],
    queryFn: () => api.timeEntries.list(ticketId),
    enabled: !!ticketId,
  });
}

export function useCreateTimeEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: CreateTimeEntryInput }) =>
      api.timeEntries.create(ticketId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["timeEntries", variables.ticketId] });
      queryClient.invalidateQueries({ queryKey: ["tickets", variables.ticketId] });
      queryClient.invalidateQueries({ queryKey: ["board"] });
    },
  });
}

export function useStartTimer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data?: StartTimerInput }) =>
      api.timeEntries.start(ticketId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["timeEntries", variables.ticketId] });
    },
  });
}

export function useStopTimer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ entryId, data }: { entryId: string; data?: StopTimerInput }) =>
      api.timeEntries.stop(entryId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["timeEntries"] });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      queryClient.invalidateQueries({ queryKey: ["board"] });
    },
  });
}

export function useDeleteTimeEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (entryId: string) => api.timeEntries.delete(entryId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["timeEntries"] });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      queryClient.invalidateQueries({ queryKey: ["board"] });
    },
  });
}
