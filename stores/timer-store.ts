import { create } from "zustand";
import { persist } from "zustand/middleware";

interface TimerState {
  activeEntryId: string | null;
  activeTicketId: string | null;
  startedAt: number | null;

  // Actions
  startTimer: (entryId: string, ticketId: string) => void;
  stopTimer: () => void;
  getElapsed: () => number;
}

export const useTimerStore = create<TimerState>()(
  persist(
    (set, get) => ({
      activeEntryId: null,
      activeTicketId: null,
      startedAt: null,

      startTimer: (entryId: string, ticketId: string) => {
        set({
          activeEntryId: entryId,
          activeTicketId: ticketId,
          startedAt: Date.now(),
        });
      },

      stopTimer: () => {
        set({
          activeEntryId: null,
          activeTicketId: null,
          startedAt: null,
        });
      },

      getElapsed: () => {
        const { startedAt } = get();
        if (!startedAt) return 0;
        return Math.floor((Date.now() - startedAt) / 1000);
      },
    }),
    {
      name: "timer-storage",
    }
  )
);
