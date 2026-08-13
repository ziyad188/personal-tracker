import { z } from "zod";

import {
  clearTokens,
  getRefreshToken,
  saveTokens,
} from "@/lib/auth/token-store";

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

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const noRefreshPaths = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
]);

let refreshPromise: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) return null;

      try {
        const response = await fetch(`${baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        const payload = apiResponseSchema.parse(await response.json());
        if (!response.ok || !payload.success || !payload.data) return null;

        const tokens = payload.data as {
          access_token: string;
          refresh_token: string;
        };
        saveTokens(tokens.access_token, tokens.refresh_token);
        return tokens.access_token;
      } catch {
        return null;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function performRequest<T>(
  path: string,
  init: RequestInit | undefined,
  accessToken: string | undefined,
): Promise<{ response: Response; payload: ApiResponse<T> }> {
  const headers = {
    "Content-Type": "application/json",
    ...init?.headers,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  const payload = apiResponseSchema.parse(
    await response.json(),
  ) as ApiResponse<T>;
  return { response, payload };
}

export async function apiClient<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResponse<T>> {
  let { response, payload } = await performRequest<T>(path, init, undefined);

  const wasAuthenticated = Boolean(
    (init?.headers as Record<string, string> | undefined)?.Authorization,
  );

  if (
    response.status === 401 &&
    wasAuthenticated &&
    !noRefreshPaths.has(path)
  ) {
    const newAccessToken = await refreshAccessToken();
    if (newAccessToken) {
      ({ response, payload } = await performRequest<T>(
        path,
        init,
        newAccessToken,
      ));
    } else {
      clearTokens();
    }
  }

  if (!response.ok || !payload.success) {
    throw new ApiClientError(
      payload.message ?? "Request failed",
      response.status,
      payload.errors,
    );
  }

  return payload;
}

export function bearerHeaders(accessToken: string | null): HeadersInit {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}
