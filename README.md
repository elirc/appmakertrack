# Project Tracker MVP

A powerful single-user project management application with kanban boards, project-scoped team members, and time tracking.

## Features Implemented

### Core Functionality
- **Dashboard**: View all projects with ticket counts and time tracked
- **Kanban Board**: Drag-and-drop interface for managing tickets across columns (Backlog, In Progress, Done)
- **Project Management**: Create, edit, and archive projects with custom colors
- **Ticket Management**: Create tickets, assign to team members, track time
- **Team Members**: Add placeholder team members (project-scoped) with custom colors
- **Time Tracking**: Timer functionality with localStorage persistence
- **Drag & Drop**: Smooth drag-and-drop using @dnd-kit for ticket management

### Technical Stack
- **Frontend**: Next.js 15 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS
- **State Management**:
  - Zustand for UI state (timer)
  - React Query for server state with automatic caching
- **Backend**: Next.js API Routes
- **Database**: SQLite with Prisma ORM
- **Drag & Drop**: @dnd-kit

## Project Structure

```
project-tracker/
├── app/                          # Next.js App Router
│   ├── api/                      # API Routes
│   │   ├── projects/            # Project CRUD
│   │   ├── tickets/             # Ticket CRUD & Move
│   │   ├── time-entries/        # Time tracking
│   │   └── reports/             # Timesheet & summaries
│   ├── projects/[projectId]/    # Board view
│   ├── layout.tsx
│   ├── page.tsx                 # Dashboard
│   └── providers.tsx            # React Query setup
├── components/
│   ├── ui/                      # Reusable primitives
│   │   ├── Button.tsx
│   │   ├── Input.tsx
│   │   ├── Modal.tsx
│   │   └── Card.tsx
│   ├── projects/                # Project components
│   │   ├── ProjectCard.tsx
│   │   └── CreateProjectModal.tsx
│   └── board/                   # Board components
│       ├── Board.tsx
│       ├── Column.tsx
│       └── TicketCard.tsx
├── hooks/                       # React Query hooks
│   ├── useProjects.ts
│   ├── useBoard.ts
│   ├── useTicket.ts
│   └── useTimeEntries.ts
├── lib/
│   ├── db.ts                    # Prisma client singleton
│   ├── api-client.ts            # Typed API client
│   └── utils.ts                 # Utility functions
├── stores/
│   └── timer-store.ts           # Zustand timer state
├── types/
│   └── index.ts                 # TypeScript types
└── prisma/
    ├── schema.prisma            # Database schema
    └── seed.ts                  # Seed data
```

## Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set up the database:
```bash
# Generate Prisma client
npx prisma generate

# Push schema to database (creates SQLite file)
npx prisma db push

# Seed with sample data
npm run db:seed
```

3. Start the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser

### Seed Data
After running the seed script, you'll have:
- Default user: `dev@test.com`
- Sample project with 3 columns
- 3 team members (John, Jane, Alex)
- 5 sample tickets with some time entries

## Usage Guide

### Creating a Project
1. Click "+ New Project" on the dashboard
2. Enter project name, description (optional), and choose a color
3. Click "Create Project"
4. Default columns (Backlog, In Progress, Done) are created automatically

### Managing Tickets
1. Navigate to a project board
2. Click "+ Add Ticket" in any column
3. Enter ticket title and press Enter
4. Drag tickets between columns to update status
5. Drag tickets within columns to reorder

### Team Members
1. Click "Team Members" button on project board
2. Add placeholder members (they're project-scoped)
3. Assign members to tickets

### Time Tracking
1. Open a ticket
2. Click "Start Timer" to begin tracking
3. Timer persists across page navigation
4. Click "Stop" to end and add notes
5. Or add manual time entries

### Viewing Reports
1. Click "Timesheet" on the project board
2. View time entries by day
3. See weekly totals and project summaries

## API Endpoints

### Projects
- `GET /api/projects` - List all projects
- `POST /api/projects` - Create project
- `GET /api/projects/:id` - Get project details
- `PATCH /api/projects/:id` - Update project
- `DELETE /api/projects/:id` - Archive project
- `GET /api/projects/:id/board` - Get full board state

### Tickets
- `GET /api/projects/:projectId/tickets` - List tickets
- `POST /api/projects/:projectId/tickets` - Create ticket
- `GET /api/tickets/:id` - Get ticket details
- `PATCH /api/tickets/:id` - Update ticket
- `DELETE /api/tickets/:id` - Delete ticket
- `POST /api/tickets/:id/move` - Move ticket (drag/drop)

### Time Entries
- `GET /api/tickets/:ticketId/time-entries` - List time entries
- `POST /api/tickets/:ticketId/time-entries` - Create manual entry
- `POST /api/tickets/:ticketId/time-entries/start` - Start timer
- `POST /api/time-entries/:id/stop` - Stop timer
- `PATCH /api/time-entries/:id` - Update entry
- `DELETE /api/time-entries/:id` - Delete entry

### Reports
- `GET /api/reports/timesheet?startDate=&endDate=&projectId=` - Timesheet view
- `GET /api/reports/project-summary?startDate=&endDate=` - Project summary

## Database Schema

The application uses Prisma with SQLite. Key models:

- **User**: Single user (MVP limitation)
- **Project**: Project with name, description, color
- **Column**: Workflow columns (Backlog, In Progress, Done)
- **ProjectMember**: Placeholder team members (project-scoped)
- **Ticket**: Tasks with title, description, position
- **TimeEntry**: Time tracking entries (manual or timer-based)

## Future Enhancements

While this is a fully functional MVP, here are some features that could be added:

1. **Authentication**: Add NextAuth.js for multi-user support
2. **Ticket Details Modal**: Full modal for viewing/editing tickets
3. **Advanced Timer**: Pause/resume functionality
4. **Reporting Dashboard**: Charts and graphs for time analytics
5. **Column Management**: Add, remove, reorder columns
6. **Project Settings**: Edit project details, team members
7. **Search & Filters**: Search tickets, filter by assignee/status
8. **Attachments**: Add files to tickets
9. **Comments**: Add discussion threads to tickets
10. **Notifications**: Real-time updates
11. **Export**: Export timesheet data to CSV/PDF
12. **Mobile App**: React Native version

## Performance Optimizations

- React Query for efficient data fetching and caching
- Optimistic updates for drag-and-drop
- Lazy loading for modals
- Index on database for fast queries
- Connection pooling ready (for production)

## Deployment

For production deployment:

1. Switch from SQLite to PostgreSQL in `prisma/schema.prisma`
2. Set `DATABASE_URL` environment variable
3. Run migrations: `npx prisma migrate deploy`
4. Deploy to Vercel, Railway, or any Node.js host
5. Set environment variables

## Scripts

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm run start        # Start production server
npm run lint         # Run ESLint
npx prisma studio    # Open Prisma Studio (database GUI)
npm run db:seed      # Seed database
```

## Technologies

- [Next.js](https://nextjs.org/) - React framework
- [TypeScript](https://www.typescriptlang.org/) - Type safety
- [Tailwind CSS](https://tailwindcss.com/) - Styling
- [Prisma](https://www.prisma.io/) - Database ORM
- [React Query](https://tanstack.com/query) - Data fetching
- [Zustand](https://github.com/pmndrs/zustand) - State management
- [@dnd-kit](https://dndkit.com/) - Drag and drop
- [date-fns](https://date-fns.org/) - Date utilities

## License

MIT

---

Built with Claude Code

## CRUD engineering course

Follow the [detailed timer and board learning course](astraupskill/README.md) for validation, state transitions, transaction boundaries, thirteen executable regression cases and matched exercises. See [verification](astraupskill/VERIFICATION.md) for repeatable commands and coverage limits.
