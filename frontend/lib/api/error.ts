import { ApiClientError } from "@/lib/api/client";

/**
 * Extracts a human-readable message from an API failure, preferring the
 * backend's specific validation/error message over a generic fallback.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    const firstFieldError = error.errors?.[0]?.message;
    return error.message || firstFieldError || fallback;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
