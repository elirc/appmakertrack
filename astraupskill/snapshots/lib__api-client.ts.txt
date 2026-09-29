import {
  ApiResponse,
  CreateProjectInput,
  UpdateProjectInput,
  CreateTicketInput,
  UpdateTicketInput,
  MoveTicketInput,
  CreateTimeEntryInput,
  StartTimerInput,
  StopTimerInput,
  CreateMemberInput,
  UpdateMemberInput,
  ProjectWithStats,
  BoardData,
  TicketWithRelations,
  TimesheetData,
  ProjectSummaryReport,
} from "@/types";
import { Ticket, TimeEntry, ProjectMember, Column } from "@prisma/client";

class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
    public status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

class ApiClient {
  private baseUrl = "/api";

  private async request<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });

    const json = await res.json();

    if (!res.ok) {
      throw new ApiError(json.error?.message || "Request failed", json.error?.code, res.status);
    }

    return json.data;
  }

  // Projects
  projects = {
    list: () => this.request<ProjectWithStats[]>("/projects"),
    create: (data: CreateProjectInput) =>
      this.request<ProjectWithStats>("/projects", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    get: (id: string) => this.request<ProjectWithStats>(`/projects/${id}`),
    update: (id: string, data: UpdateProjectInput) =>
      this.request<ProjectWithStats>(`/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      this.request<{ deleted: boolean }>(`/projects/${id}`, {
        method: "DELETE",
      }),
  };

  // Board
  board = {
    get: (projectId: string) =>
      this.request<BoardData>(`/projects/${projectId}/board`),
  };

  // Columns
  columns = {
    list: (projectId: string) =>
      this.request<Column[]>(`/projects/${projectId}/columns`),
    create: (projectId: string, data: { name: string }) =>
      this.request<Column>(`/projects/${projectId}/columns`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
  };

  // Tickets
  tickets = {
    list: (projectId: string) =>
      this.request<Ticket[]>(`/projects/${projectId}/tickets`),
    create: (projectId: string, data: CreateTicketInput) =>
      this.request<Ticket>(`/projects/${projectId}/tickets`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    get: (ticketId: string) =>
      this.request<TicketWithRelations>(`/tickets/${ticketId}`),
    update: (ticketId: string, data: UpdateTicketInput) =>
      this.request<Ticket>(`/tickets/${ticketId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (ticketId: string) =>
      this.request<{ deleted: boolean }>(`/tickets/${ticketId}`, {
        method: "DELETE",
      }),
    move: (ticketId: string, data: MoveTicketInput) =>
      this.request<{ affected: Ticket[] }>(`/tickets/${ticketId}/move`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
  };

  // Time Entries
  timeEntries = {
    list: (ticketId: string) =>
      this.request<TimeEntry[]>(`/tickets/${ticketId}/time-entries`),
    create: (ticketId: string, data: CreateTimeEntryInput) =>
      this.request<TimeEntry>(`/tickets/${ticketId}/time-entries`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    start: (ticketId: string, data?: StartTimerInput) =>
      this.request<TimeEntry>(`/tickets/${ticketId}/time-entries/start`, {
        method: "POST",
        body: JSON.stringify(data || {}),
      }),
    stop: (entryId: string, data?: StopTimerInput) =>
      this.request<TimeEntry>(`/time-entries/${entryId}/stop`, {
        method: "POST",
        body: JSON.stringify(data || {}),
      }),
    update: (entryId: string, data: Partial<TimeEntry>) =>
      this.request<TimeEntry>(`/time-entries/${entryId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (entryId: string) =>
      this.request<{ deleted: boolean }>(`/time-entries/${entryId}`, {
        method: "DELETE",
      }),
  };

  // Members
  members = {
    list: (projectId: string) =>
      this.request<ProjectMember[]>(`/projects/${projectId}/members`),
    create: (projectId: string, data: CreateMemberInput) =>
      this.request<ProjectMember>(`/projects/${projectId}/members`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (projectId: string, memberId: string, data: UpdateMemberInput) =>
      this.request<ProjectMember>(`/projects/${projectId}/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (projectId: string, memberId: string) =>
      this.request<{ deleted: boolean }>(`/projects/${projectId}/members/${memberId}`, {
        method: "DELETE",
      }),
  };

  // Reports
  reports = {
    timesheet: (params: { startDate: string; endDate: string; projectId?: string }) =>
      this.request<TimesheetData>(
        `/reports/timesheet?startDate=${params.startDate}&endDate=${params.endDate}${
          params.projectId ? `&projectId=${params.projectId}` : ""
        }`
      ),
    projectSummary: (params: { startDate: string; endDate: string }) =>
      this.request<ProjectSummaryReport>(
        `/reports/project-summary?startDate=${params.startDate}&endDate=${params.endDate}`
      ),
  };
}

export const api = new ApiClient();
