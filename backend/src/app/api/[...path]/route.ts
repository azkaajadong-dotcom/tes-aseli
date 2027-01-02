import { NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/api/handler";
import { notFound } from "@/lib/errors/app-error";

/**
 * Unknown API endpoint catch-all.
 *
 * Any request under /api/* that does not match a real route handler lands
 * here and receives the same JSON error envelope as every other API error
 * (instead of Next.js's default HTML 404 page):
 *   { "error": { "code": "NOT_FOUND", "message": "Unknown API endpoint" } }
 *
 * Concrete routes always take precedence over this catch-all.
 */
const unknownEndpoint = withErrorHandling(async () => {
  throw notFound("API endpoint");
});

export const GET = unknownEndpoint;
export const POST = unknownEndpoint;
export const PATCH = unknownEndpoint;
export const DELETE = unknownEndpoint;
export const PUT = unknownEndpoint;

/** OPTIONS on an unknown path also answers JSON rather than HTML. */
export const OPTIONS = withErrorHandling(async () => {
  return NextResponse.json(
    { error: { code: "NOT_FOUND", message: "Unknown API endpoint" } },
    { status: 404, headers: { "Cache-Control": "private, no-store" } },
  );
});
