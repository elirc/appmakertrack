import { createDeleteEntryHandler, createPatchEntryHandler } from "@/lib/time-entry-handlers";

export const PATCH = createPatchEntryHandler();
export const DELETE = createDeleteEntryHandler();
