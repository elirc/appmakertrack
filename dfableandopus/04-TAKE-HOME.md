# 04 - take-home: split a completed time entry

Time budget: 3 to 4 hours. Work inside this repository. Do not run `npm run db:seed` or `npx prisma db push` against `prisma/dev.db`; the seed is a destructive demo reset.

## The brief

Timesheet users routinely realise that one long entry covers two different pieces of work. Add an endpoint that splits a completed `TimeEntry` into two rows at a caller-supplied instant.

```
POST /api/time-entries/:entryId/split
Body: { "splitAt": "2025-01-01T10:30:00Z", "notes": "second half" | null }   // notes optional
```

The `notes` field, when present, applies to the **new** (second) entry only. The original entry keeps its own notes.

Route file: `app/api/time-entries/[entryId]/split/route.ts`, two lines, re-exporting a `createSplitEntryHandler(database = prisma)` factory added to `lib/time-entry-handlers.ts`. Validation goes in `lib/time-entry-validation.ts` as `parseSplitInput`. The split itself goes in `lib/time-entry-service.ts` as `splitEntry`.

## Acceptance criteria

1. **200** on success. Body is `{ data: { original, created } }`, both full `TimeEntry` rows read back after the write.
2. The original row keeps its `startTime`, gets `endTime = splitAt` and a recomputed `duration`. The new row has `startTime = splitAt`, the original `endTime`, its own computed `duration`, the same `ticketId`, and `isManual: true`.
3. The two durations must sum to the original `duration`. Rounding is to whole seconds, as `lib/time-entry-service.ts:10` does it; if the two halves cannot both be whole seconds, decide which one absorbs the remainder and say so in the README.
4. **404** `{ error: { message: "Time entry not found" } }` when the row does not exist.
5. **409** when the entry is still running (`endTime === null`). Use a machine-readable `code`, in the style of `TIMER_ALREADY_STOPPED` at `lib/time-entry-handlers.ts:46`.
6. **409** when the entry is already split by a concurrent request. The write must be conditional: the original row is only updated if its `endTime` still equals the value you read. Follow the compare-and-set at `lib/time-entry-service.ts:11` rather than a read-then-`update`.
7. **400** when `splitAt` is missing, is not a timezone-bearing ISO instant, or is outside the open interval `(startTime, endTime)`. Reuse `parseInstant` (`lib/time-entry-validation.ts:9`); do not write a second date parser. An exact boundary value is a 400, because a zero-length half is not a split.
8. **400** on any unknown field, matching the discipline of `parseStopInput` at `lib/time-entry-validation.ts:54-55`.
9. Both writes happen inside one `prisma.$transaction`, using the `tx` client for every call, as `startTimer` does at `lib/time-entry-service.ts:20-24`.
10. Unexpected failures go through `safeErrorResponse(error, "Failed to split time entry")` so the 500 body stays generic (`lib/api-errors.ts:5`).

## What to submit

- Your diff, or the repository with your commits.
- New tests appended to `tests/time-entry-validation.test.ts`. Run them with `npm test` (which is `tsx --test tests/time-entry-validation.test.ts tests/board-service.integration.test.ts`, `package.json:9`). The suite must report at least `# pass 17` plus your additions and `# fail 0`; the 4 integration cases stay skipped unless `APPMAKERTRACK_INTEGRATION=1`.
- `npx tsc --noEmit` and `npm run lint` must both exit 0. Do not add an eslint disable outside the partial-double pattern already used in the test file.
- A README of at most 300 words: the rounding decision from criterion 3, what your conditional write is keyed on, and what you did not test and why.

No schema change is required. If you believe one is, argue for it in the README instead of running a migration.

## How to test it

Use the existing patterns, not a live server.

- Pure validation: assert directly on `parseSplitInput`, the way `tests/time-entry-validation.test.ts:41` does for `parseMoveInput`.
- Service behavior: a partial fake with `timeEntry.findUnique`, `timeEntry.updateMany`, `timeEntry.create` and a `$transaction` that calls back with the fake. Copy the shape at `tests/time-entry-validation.test.ts:91`. Your fake must return **clones** from `findUnique`, not live references; the comment at `tests/time-entry-validation.test.ts:274-275` explains why.
- Route behavior: `createSplitEntryHandler(fake)({ json: async () => ({...}) } as any, { params: Promise.resolve({ entryId: "e1" }) })`, then assert `response.status` and `await response.json()`. Model it on `tests/time-entry-validation.test.ts:194`.
- Losing the race: a fake whose `updateMany` returns `{ count: 0 }`, asserting 409 and that `create` was never called. This is the single most important test in the submission.

## Grading rubric

| Criterion | Strong | Weak |
| --- | --- | --- |
| Conditional write | `updateMany` keyed on the observed `endTime`, `count !== 1` becomes 409, and a test drives `{ count: 0 }` to prove the loser never creates a row | `findUnique` then `update` by id, with a comment claiming the read makes it safe |
| Transaction boundary | Both the update and the create go through the `tx` client inside one `$transaction`; a half-split cannot commit | Two awaits on the outer `database`, or `tx` opened but the create issued on the singleton |
| Validation reuse | `parseSplitInput` delegates to `parseInstant`, rejects unknown fields, rejects boundary equality, and the interval check lives in the service where `startTime` and `endTime` are known | A fresh `new Date(body.splitAt)` with a `isNaN` check, or `if (!body.splitAt)` which rejects nothing useful and accepts garbage |
| Status discipline | 400, 404, 409 and 200 each reachable and each asserted; the 409s carry distinct `code` values | Everything malformed answered with 400, or a running entry answered with 404 |
| Error safety | `safeErrorResponse` used, `console.error` kept, a test deep-equals the generic 500 body the way `tests/time-entry-validation.test.ts:130` does | `error.message` returned to the client, the pattern still present at `app/api/projects/[projectId]/tickets/route.ts:24` |
| Tests | Validation, service and route levels; at least one test that fails if the conditional predicate is removed | One happy-path test, or tests that assert the return value of the service without asserting the Prisma arguments |
| Honesty in the README | Names the rounding choice, names what the fakes cannot prove about SQLite | Claims concurrency is "handled" with no test that exercises the losing branch |

## Reviewer's notes

First thing opened is the test file, filtered for the losing branch. If there is no test where `updateMany` returns `{ count: 0 }`, the submission is treated as untested regardless of how the handler reads, because that is the branch the whole assignment exists to exercise.

Second is the `$transaction` callback. The reviewer greps for `database.` or `prisma.` inside the callback body; a call that skips `tx` reads correctly and commits outside the transaction, which is the failure mode named in the glossary at `astraupskill/02-CONCEPTS.md`.

Third is `data` argument assertions. A test that only checks `result.kind` or `response.status` passes against code that writes the wrong numbers. The existing suite asserts the exact `updateMany` arguments (`tests/time-entry-validation.test.ts:63`); the reviewer expects the same for the created row, specifically that its `startTime` is `splitAt` and its `duration` is derived rather than copied.

Fourth is the boundary cases in the validator: `splitAt` equal to `startTime`, equal to `endTime`, before `startTime`, a zone-less string such as `"2025-01-01 10:30:00"`, and an unknown extra field. Four of those are 400 for four different reasons.

Migration safety is checked by absence: `prisma/schema.prisma` unchanged, `prisma/dev.db` untouched, no new dependency in `package.json`. A submission that adds a `splitFromId` column without being asked has to justify it against the seed and both report routes.
