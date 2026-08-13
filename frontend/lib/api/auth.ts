import { apiClient, bearerHeaders } from "@/lib/api/client";

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: "OWNER" | "VIEWER" | "ACCOUNTANT";
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type TokenPair = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
};

export type LoginResponse = {
  user: User;
  tokens: TokenPair;
};

export type UserSettings = {
  id: string;
  base_currency: string;
  timezone: string;
  date_format: string;
  week_starts_on: "monday" | "sunday";
  created_at: string;
  updated_at: string;
};

export function login(email: string, password: string) {
  return apiClient<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function forgotPassword(email: string) {
  return apiClient<{ reset_token: string | null }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(token: string, newPassword: string) {
  return apiClient<{ status: string }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

export function getMe(accessToken: string) {
  return apiClient<User>("/auth/me", {
    headers: bearerHeaders(accessToken),
  });
}

export function logout(accessToken: string, refreshToken: string | null) {
  return apiClient<{ status: string }>("/auth/logout", {
    method: "POST",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function getSettings(accessToken: string) {
  return apiClient<UserSettings>("/settings", {
    headers: bearerHeaders(accessToken),
  });
}

export function updateSettings(
  accessToken: string,
  payload: Partial<
    Pick<
      UserSettings,
      "base_currency" | "timezone" | "date_format" | "week_starts_on"
    >
  >,
) {
  return apiClient<UserSettings>("/settings", {
    method: "PATCH",
    headers: bearerHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}
