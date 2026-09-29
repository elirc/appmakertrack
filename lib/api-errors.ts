import { NextResponse } from "next/server";
import { InputError } from "@/lib/time-entry-validation";

/** Keep expected input diagnostics while hiding driver/framework details. */
export function safeErrorResponse(error: unknown, fallback: string) {
  const isInput = error instanceof InputError || error instanceof SyntaxError;
  return NextResponse.json(
    { error: { message: isInput ? (error instanceof SyntaxError ? "Invalid JSON" : error.message) : fallback } },
    { status: isInput ? 400 : 500 }
  );
}
