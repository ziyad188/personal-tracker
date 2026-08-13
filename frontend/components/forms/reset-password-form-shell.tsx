"use client";

import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resetPassword } from "@/lib/api/auth";
import { ApiClientError } from "@/lib/api/client";

export function ResetPasswordFormShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError("This reset link is missing its token. Request a new one.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
      setTimeout(() => router.replace("/login"), 2000);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to reset password.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#0f1713] px-5 py-8 text-[#f4f8f2]">
      <div className="grid w-full max-w-md gap-8">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-[#d9ff63] text-[#111b16]">
            <WalletCards className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#f7fbf5]">Personal Tracker</p>
            <p className="text-xs font-medium text-[#9eb1a5]">
              Private finance workspace
            </p>
          </div>
        </div>

        {done ? (
          <div className="grid gap-2">
            <h1 className="text-3xl font-semibold tracking-normal text-[#f7fbf5]">
              Password updated
            </h1>
            <p className="max-w-sm text-sm leading-6 text-[#a9baaf]">
              Taking you to sign in...
            </p>
          </div>
        ) : (
          <form className="grid gap-6" onSubmit={handleSubmit}>
            <div className="grid gap-2">
              <h1 className="text-3xl font-semibold tracking-normal text-[#f7fbf5]">
                Set a new password
              </h1>
              <p className="max-w-sm text-sm leading-6 text-[#a9baaf]">
                Choose a new password for your account.
              </p>
            </div>

            {!token ? (
              <div className="rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af]">
                This link is missing a reset token.{" "}
                <Link className="underline" href="/forgot-password">
                  Request a new one
                </Link>
                .
              </div>
            ) : null}

            {error ? (
              <div className="rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af]">
                {error}
              </div>
            ) : null}

            <label className="grid gap-2 text-sm font-semibold text-[#e8f1e8]">
              New password
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
                <Input
                  autoComplete="new-password"
                  autoFocus
                  className="h-12 border-[#304039] bg-[#17231e] pl-10 pr-11 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-[#9bad9f] hover:bg-[#24362e] hover:text-[#f8fff8]"
                  onClick={() => setShowPassword((current) => !current)}
                  type="button"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </label>

            <Button
              className="h-12 justify-between bg-[#d9ff63] px-4 text-[#111b16] hover:bg-[#c9ef59]"
              disabled={loading || !token}
              type="submit"
            >
              <span className="inline-flex items-center gap-2">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {loading ? "Saving" : "Reset password"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
