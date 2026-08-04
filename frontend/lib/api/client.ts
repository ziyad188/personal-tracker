import { z } from "zod";

const apiResponseSchema = z.object({
  success: z.boolean(),
  data: z.unknown().nullable(),
  message: z.string().nullable(),
  errors: z
    .array(
      z.object({
        field: z.string().nullable().optional(),
        code: z.string(),
        message: z.string(),
      }),
    )
    .nullable(),
});

export type ApiResponse<T> = {
  success: boolean;
  data: T | null;
  message: string | null;
  errors: Array<{
    field?: string | null;
    code: string;
    message: string;
  }> | null;
};

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errors: ApiResponse<unknown>["errors"],
  ) {
    super(message);
  }
}

export async function apiClient<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResponse<T>> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  const payload = apiResponseSchema.parse(await response.json());
  const typedPayload = payload as ApiResponse<T>;

  if (!response.ok || !typedPayload.success) {
    throw new ApiClientError(
      typedPayload.message ?? "Request failed",
      response.status,
      typedPayload.errors,
    );
  }

  return typedPayload;
}

export function bearerHeaders(accessToken: string | null): HeadersInit {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}
