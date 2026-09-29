import { Prisma } from "@prisma/client";

// Extend Prisma types with relations
export type ProjectWithStats = Prisma.ProjectGetPayload<{
  include: {
    _count: {
      select: { tickets: true };
    };
  };
}> & {
  totalTime?: number;
};

export type ColumnWithTickets = Prisma.ColumnGetPayload<{
  include: {
    tickets: {
      include: {
        assignee: true;
      };
    };
  };
}>;

export type TicketWithRelations = Prisma.TicketGetPayload<{
  include: {
    assignee: true;
    column: true;
    project: {
      select: {
        id: true;
        name: true;
      };
    };
    _count: {
      select: { timeEntries: true };
    };
  };
}> & {
  totalTime?: number;
};

export type TimeEntryWithTicket = Prisma.TimeEntryGetPayload<{
  include: {
    ticket: {
      select: {
        id: true;
        title: true;
        project: {
          select: {
            id: true;
            name: true;
          };
        };
      };
    };
  };
}>;

export type BoardData = {
  project: {
    id: string;
    name: string;
    description: string | null;
    color: string | null;
  };
  columns: ColumnWithTickets[];
  members: Prisma.ProjectMemberGetPayload<Record<string, never>>[];
};

// API response types
export type ApiResponse<T> = {
  data: T;
};

export type ApiError = {
  error: {
    message: string;
    code?: string;
  };
};

// Input types for mutations
export type CreateProjectInput = {
  name: string;
  description?: string;
  color?: string;
};

export type UpdateProjectInput = {
  name?: string;
  description?: string;
  color?: string;
  archived?: boolean;
};

export type CreateTicketInput = {
  title: string;
  description?: string;
  columnId: string;
  assigneeId?: string;
};

export type UpdateTicketInput = {
  title?: string;
  description?: string;
  assigneeId?: string;
};

export type MoveTicketInput = {
  columnId: string;
  position: number;
};

export type CreateTimeEntryInput = {
  startTime: string;
  endTime: string;
  duration: number;
  notes?: string;
};

export type StartTimerInput = {
  startTime?: string;
};

export type StopTimerInput = {
  endTime?: string;
  notes?: string;
};

export type CreateMemberInput = {
  name: string;
  color?: string;
};

export type UpdateMemberInput = {
  name?: string;
  color?: string;
};

// Report types
export type TimesheetData = {
  entries: TimeEntryWithTicket[];
  dailyTotals: Record<string, number>;
  weeklyTotal: number;
};

export type ProjectSummary = {
  projectId: string;
  projectName: string;
  totalSeconds: number;
  ticketCount: number;
};

export type ProjectSummaryReport = {
  projects: ProjectSummary[];
  grandTotal: number;
};
