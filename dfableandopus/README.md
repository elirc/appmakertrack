# dfableandopus: interview material for appmakertrack

This folder turns the appmakertrack codebase (a Next.js 15 App Router kanban board with a per-ticket time tracker, Prisma 5 over SQLite) into job-interview material. The sibling `astraupskill/` folder teaches how the app works; this folder teaches how to be questioned about it.

## The pitch

appmakertrack stores work as `Project` -> `Column` -> `Ticket` -> `TimeEntry` (`prisma/schema.prisma:21-111`). A running timer is a `TimeEntry` row with `endTime === null`. The repair in this codebase hardened three mutation paths: manual time-entry creation, which used to reject a legitimate `duration: 0` because the original guard was `if (!body.startTime || !body.endTime || !body.duration)` (`astraupskill/snapshots/app__api__tickets__[ticketId]__time-entries__route.ts.txt:37`); the stop route, which read a row and then unconditionally updated it, so two concurrent stops both "succeeded" and the later one overwrote the first completion; and the ticket move route, which never checked that the target column belonged to the ticket's project. The replacements are a strict validation module (`lib/time-entry-validation.ts`), a compare-and-set stop (`lib/time-entry-service.ts:11`), and a transactional, project-scoped move that rewrites contiguous positions (`lib/board-service.ts`). Every route is now a two-line re-export of an injectable handler factory in `lib/time-entry-handlers.ts`, which is what makes the 17 in-process response tests possible.

## Two-week plan

- Days 1-3: [01-INTERVIEW-QUESTIONS.md](01-INTERVIEW-QUESTIONS.md), screening group only. Be able to draw the schema and the stop request path from memory.
- Days 4-6: deep-dive group, plus [03-CODE-READING-DRILL.md](03-CODE-READING-DRILL.md) out loud, timed.
- Days 7-8: [02-STORIES-AND-RESUME.md](02-STORIES-AND-RESUME.md). Rehearse the 60-second summary until it needs no notes.
- Days 9-11: [04-TAKE-HOME.md](04-TAKE-HOME.md), under its real 3-4 hour clock.
- Days 12-13: [05-SYSTEM-DESIGN-FOLLOWUPS.md](05-SYSTEM-DESIGN-FOLLOWUPS.md).
- Daily throughout: [06-FLASHCARDS.md](06-FLASHCARDS.md).

## Target roles

Node/TypeScript backend and full-stack CRUD roles: Next.js route handlers, Prisma or any ORM, SQL transactions, REST status semantics. The transaction, compare-and-set and validation answers transfer directly to Express, NestJS or ASP.NET Core; only the handler signature changes.
