"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { getMe, logout, type User } from "@/lib/api/auth";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
} from "@/lib/auth/token-store";

export function AuthStatus() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }

    getMe(accessToken)
      .then((response) => setUser(response.data))
      .catch(() => {
        clearTokens();
        router.replace("/login");
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function handleLogout() {
    const accessToken = getAccessToken();
    const refreshToken = getRefreshToken();
    if (accessToken) {
      await logout(accessToken, refreshToken).catch(() => undefined);
    }
    clearTokens();
    setUser(null);
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-[#304039] bg-[#17231e] px-3 py-2 text-sm font-medium text-[#a9baaf]">
        Checking session...
      </div>
    );
  }

  if (!user) {
    return (
      <Link
        className="inline-flex h-10 items-center rounded-lg bg-[#d9ff63] px-4 text-sm font-bold text-[#111b16]"
        href="/login"
      >
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-[#304039] bg-[#17231e] px-3 py-2">
      <span className="min-w-0 max-w-[45vw] truncate text-sm font-medium text-[#e8f1e8] sm:max-w-[220px]">
        {user.email}
      </span>
      <Button
        className="h-8 bg-[#d9ff63] px-3 text-[#111b16] hover:bg-[#c9ef59]"
        onClick={handleLogout}
        type="button"
      >
        Logout
      </Button>
    </div>
  );
}
