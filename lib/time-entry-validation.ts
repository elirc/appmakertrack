const allowedManualFields = new Set(["startTime", "endTime", "duration", "notes"]);
const MAX_PERSISTED_SECONDS = 2_147_483_647;

export class InputError extends Error {
  status = 400;
  constructor(message: string) { super(message); this.name = "InputError"; }
}

export function parseInstant(value: unknown, field: string): Date {
  if (typeof value !== "string" || value.trim() === "") throw new InputError(`${field} must be an ISO date string`);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw new InputError(`${field} must be an ISO date string with timezone`);
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const daysInMonth = month === 2
    ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28)
    : [4, 6, 9, 11].includes(month) ? 30 : 31;
  const offsetMinutes = offset === "Z" ? 0 : Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6));
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59 || offsetMinutes > 23 * 60 + 59) {
    throw new InputError(`${field} must be a valid ISO date`);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new InputError(`${field} must be a valid ISO date`);
  return date;
}

export function parseSeconds(value: unknown, field = "duration"): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > MAX_PERSISTED_SECONDS) throw new InputError(`${field} must be a non-negative safe integer fitting Prisma Int`);
  return value;
}

export function parseManualEntry(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("body must be an object");
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find((key) => !allowedManualFields.has(key));
  if (unknown) throw new InputError(`unknown field: ${unknown}`);
  const startTime = parseInstant(input.startTime, "startTime");
  const endTime = parseInstant(input.endTime, "endTime");
  if (endTime < startTime) throw new InputError("endTime must be on or after startTime");
  const duration = input.duration === undefined ? parseSeconds(Math.round((endTime.getTime() - startTime.getTime()) / 1000)) : parseSeconds(input.duration);
  const notes = input.notes === undefined || input.notes === null ? input.notes : typeof input.notes === "string" ? input.notes : (() => { throw new InputError("notes must be a string or null"); })();
  return { startTime, endTime, duration, notes };
}

export function parseStopInput(body: unknown) {
  if (body === undefined || body === null) return { endTime: undefined, notes: undefined };
  if (typeof body !== "object" || Array.isArray(body)) throw new InputError("body must be an object");
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find((key) => !["endTime", "notes"].includes(key));
  if (unknown) throw new InputError(`unknown field: ${unknown}`);
  const endTime = input.endTime === undefined ? undefined : parseInstant(input.endTime, "endTime");
  const notes = input.notes === undefined || input.notes === null ? input.notes : typeof input.notes === "string" ? input.notes : (() => { throw new InputError("notes must be a string or null"); })();
  return { endTime, notes };
}

export function parseMoveInput(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("body must be an object");
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find((key) => !["columnId", "position"].includes(key));
  if (unknown) throw new InputError(`unknown field: ${unknown}`);
  if (typeof input.columnId !== "string" || input.columnId.trim() === "") throw new InputError("columnId is required");
  if (typeof input.position !== "number" || !Number.isSafeInteger(input.position) || input.position < 0) throw new InputError("position must be a non-negative safe integer");
  return { columnId: input.columnId, position: input.position };
}

export function parseEntryPatch(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("body must be an object");
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find((key) => !["duration", "notes"].includes(key));
  if (unknown) throw new InputError(`unknown field: ${unknown}`);
  if (Object.keys(input).length === 0) throw new InputError("patch must include duration or notes");
  const data: { duration?: number; notes?: string | null } = {};
  if (input.duration !== undefined) data.duration = parseSeconds(input.duration);
  if (input.notes !== undefined) {
    if (input.notes !== null && typeof input.notes !== "string") throw new InputError("notes must be a string or null");
    data.notes = input.notes as string | null;
  }
  return data;
}
