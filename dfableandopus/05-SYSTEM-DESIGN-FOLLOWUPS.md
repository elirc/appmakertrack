# 05 - "now scale it" follow-ups

Seven questions an interviewer asks after you have described appmakertrack. Each answer starts from what the code does today.

## Today's shape

```
 browser
   |  React Query mutation (hooks/useTimeEntries.ts)
   |  zustand persisted timer (stores/timer-store.ts) -> localStorage "timer-storage"
   v
 Next.js 15 route handler   app/api/.../route.ts   (2 lines: re-export a factory)
   |
   v
 handler factory            lib/time-entry-handlers.ts   parse -> call service -> map union to status
   |                    \
   |                     +-- lib/time-entry-validation.ts   pure, throws InputError (400)
   v
 service                    lib/time-entry-service.ts   stop = CAS on endTime:null
                            lib/board-service.ts        move = $transaction, 2N position writes
   |
   v
 lib/db.ts  ->  single PrismaClient  ->  SQLite file:./dev.db   (one writer)
```

Everything below is a change to the bottom two boxes.

## 1. Two people, one tenant. Is the running-timer rule right?

Today `lib/time-entry-service.ts:21` is `tx.timeEntry.findFirst({ where: { endTime: null } })` with no other predicate, so any running entry anywhere in the database blocks every new start, across all users and all projects. That is not multi-tenant behavior; it is a single-user assumption made structural.

The reason it cannot simply be fixed is `prisma/schema.prisma:96-111`: `TimeEntry` relates to `Ticket` and nothing else. There is no `userId` to filter on. The fix is a migration adding `userId String` plus `@@index([userId, endTime])`, a backfill from `Project.ownerId` through the ticket, a real session resolver replacing `prisma.user.findFirst()` at `app/api/reports/project-summary/route.ts:4-8`, and then the predicate becomes `{ userId, endTime: null }`.

Trade-off worth naming: even per-user, "one running timer" is a policy, not a law. Some products allow concurrent timers and reconcile at report time. Enforcing it in the write path buys a clean invariant and costs a 409 that the UI has to explain, which is why the conflict response carries `runningTicketId` (`lib/time-entry-handlers.ts:30`) so the UI can offer to stop the other one.

## 2. Concurrent writers on the same row?

The stop path is already correct under concurrency for the one transition it guards: `updateMany({ where: { id, endTime: null } })` at `lib/time-entry-service.ts:11` lets the database decide the winner, and the loser gets 409. That holds on any engine, not just SQLite, because it is a single conditional statement.

The weak spot is elsewhere. `createPatchEntryHandler` reads at `lib/time-entry-handlers.ts:60` and writes unconditionally at line 65, so two PATCHes to the same entry are last-writer-wins. Nobody has complained because notes edits are rare, but the honest answer is that PATCH has the exact bug stop used to have. The cheap fix is the same shape: add `updatedAt` to the `where` of an `updateMany` and return 409 on a count of zero, or add a `version Int` column and increment it. I would choose `updatedAt` because the column already exists (`prisma/schema.prisma:104`) and no migration is needed.

## 3. SQLite has one writer. What happens at real concurrency?

`prisma/schema.prisma:5-8` pins `provider = "sqlite"` with a literal `url = "file:./dev.db"`. Under load, concurrent `moveTicket` transactions serialize or fail with a busy timeout, and a move issues roughly 2(N+M) updates inside the transaction, so a single drag on a 200-ticket column holds the write lock for hundreds of statements.

Two moves, in order. First, switch the datasource to Postgres. That is a provider change plus a real migration history, and the code above `lib/db.ts` does not change, because nothing in the services uses a SQLite-specific feature. Note the trap the test harness already documents: the schema URL is a literal, so `DATABASE_URL` alone does not redirect it (`tests/board-service.integration.test.ts:36-40` writes a schema copy for exactly this reason). That literal should become `env("DATABASE_URL")` as part of the move.

Second, shrink the write set. Contiguous integer positions are a choice made at `lib/board-service.ts:45-47`; fractional positions or a linked list would make a move O(1) writes. The trade-off is that fractional keys drift and need periodic renormalization, and a linked list makes "read a column in order" a recursive query instead of an `ORDER BY`. I would keep integers until a column routinely exceeds a few hundred tickets, and I would say so rather than pre-optimizing.

## 4. The timesheet report over 1M time entries?

`app/api/reports/timesheet/route.ts:19-46` is an unbounded `findMany` with an `include` of ticket and project, filtered only by `startTime` between two dates and optionally `ticket.projectId`. There is no `take`, no cursor, and the daily totals are computed in JavaScript after loading every row. At a million rows that is an out-of-memory response, not a slow one.

Three fixes in priority order. Keyset pagination on `(startTime, id)` using `cursor` and `take`, because `skip` degrades linearly. Push the aggregation into the database, since the summary route already demonstrates the pattern with `prisma.timeEntry.aggregate` (`app/api/reports/project-summary/route.ts:39`). And index for the filter: `@@index([startTime])` exists at `prisma/schema.prisma:110`, but the project-scoped query filters through the ticket relation, so a denormalized `projectId` on `TimeEntry`, or a composite index on the join, is what actually makes it cheap. Denormalizing means a second column to keep in sync on ticket moves, which is a real cost to state out loud.

## 5. Where do background jobs belong?

Nowhere yet, and that is defensible for a board this size. The one candidate is the "forgotten timer": an entry running for twelve hours because someone closed the laptop. Today nothing notices, and the persisted zustand store at `stores/timer-store.ts:38-42` will cheerfully render an elapsed count of six figures, since `getElapsed` is `Math.floor((Date.now() - startedAt) / 1000)` against a `localStorage` value with no upper bound.

A job that finds `timeEntry.findMany({ where: { endTime: null, startTime: { lt: cutoff } } })` and auto-stops or flags them fits the existing model with no schema change. Two constraints. It must use the same compare-and-set as the route, so a job and a user stopping simultaneously produce one winner. And it must not run in a Next.js route handler on a serverless platform; it wants a real scheduler with an idempotent handler, because at-least-once delivery means the same cutoff sweep can run twice.

## 6. How would you add auth without rewriting the API?

There is a `User` model with a `password` field and `bcryptjs` in `package.json:21`, so the intent exists, but nothing calls it. The 500-word version: add session middleware, resolve a user id per request, and thread it into the handler factories, which is the one thing the current shape makes easy because every handler is already `createXHandler(database = prisma)` and takes its dependencies as arguments.

The part worth being careful about is that authentication is not authorization here. Even with a logged-in user, `moveTicket` checks project scope (`lib/board-service.ts:15`) but nothing checks that the caller may touch that project. `ProjectMember` (`prisma/schema.prisma:57`) has no user relation, only a name and color, so membership is decorative today. Real authorization needs `ProjectMember.userId` and a check on every route, not only the two the repair touched. I would say plainly that the current project-scope check is a data-integrity guard that happens to look like an ownership check.

## 7. What would you instrument first?

The code logs to `console.error` at every catch (for instance `lib/time-entry-handlers.ts:49`) and returns a generic 500 body, which is the right split but produces no metrics. Three signals, cheapest first.

A counter on the conflict branches: `result.count !== 1` at `lib/time-entry-service.ts:12` firing often means either double-submit in the UI or a genuine multi-device problem, and today it is indistinguishable from silence. A histogram of update counts per `moveTicket` call, since that is the 2N cost and it is the first thing that will surprise someone on a large board. And a gauge of open running entries older than N hours, which is the forgotten-timer signal from question 5 and is a single query.

Structured logging with a request id would replace `console.error`, and the 400 versus 500 split already in `safeErrorResponse` (`lib/api-errors.ts:9`) gives a clean way to separate "the caller is wrong" from "we are wrong" in a dashboard without parsing messages.
