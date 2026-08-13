"use client";

import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login } from "@/lib/api/auth";
import { ApiClientError } from "@/lib/api/client";
import { getAccessToken, saveTokens } from "@/lib/auth/token-store";

export function LoginFormShell() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (getAccessToken()) {
      router.replace("/");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await login(email, password);
      if (!response.data) {
        throw new Error("Login failed");
      }
      saveTokens(
        response.data.tokens.access_token,
        response.data.tokens.refresh_token,
      );
      router.replace("/");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#0f1713] text-[#f4f8f2] lg:grid-cols-[minmax(0,0.9fr)_minmax(520px,1.1fr)]">
      <section className="flex min-h-screen items-center bg-[linear-gradient(135deg,#0f1713_0%,#14231b_58%,#1f3328_100%)] px-5 py-8 sm:px-8 lg:px-12">
        <div className="mx-auto grid w-full max-w-md gap-8">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-lg bg-[#d9ff63] text-[#111b16]">
              <WalletCards className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#f7fbf5]">
                Personal Tracker
              </p>
              <p className="text-xs font-medium text-[#9eb1a5]">
                Private finance workspace
              </p>
            </div>
          </div>

          <form className="grid gap-6" onSubmit={handleSubmit}>
            <div className="grid gap-2">
              <h1 className="text-4xl font-semibold tracking-normal text-[#f7fbf5]">
                Welcome back
              </h1>
              <p className="max-w-sm text-sm leading-6 text-[#a9baaf]">
                Sign in to open your personal finance dashboard.
              </p>
            </div>

            {error ? (
              <div className="rounded-lg border border-[#fb7185]/30 bg-[#3a171f] px-3 py-2 text-sm font-semibold text-[#fda4af]">
                {error}
              </div>
            ) : null}

            <div className="grid gap-4">
              <label className="grid gap-2 text-sm font-semibold text-[#e8f1e8]">
                Email
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
                  <Input
                    autoComplete="email"
                    autoFocus
                    className="h-12 border-[#304039] bg-[#17231e] pl-10 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    required
                    type="email"
                    value={email}
                  />
                </div>
              </label>

              <label className="grid gap-2 text-sm font-semibold text-[#e8f1e8]">
                <span className="flex items-center justify-between gap-3">
                  Password
                  <Link
                    className="text-xs font-semibold text-[#9eb1a5] hover:text-[#d9ff63]"
                    href="/forgot-password"
                  >
                    Forgot password?
                  </Link>
                </span>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#819287]" />
                  <Input
                    autoComplete="current-password"
                    className="h-12 border-[#304039] bg-[#17231e] pl-10 pr-11 text-[#f8fff8] placeholder:text-[#6f7f74] focus-visible:ring-[#d9ff63]"
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter password"
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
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
            </div>

            <Button
              className="h-12 justify-between bg-[#d9ff63] px-4 text-[#111b16] hover:bg-[#c9ef59]"
              disabled={loading}
              type="submit"
            >
              <span className="inline-flex items-center gap-2">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {loading ? "Signing in" : "Open dashboard"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </section>

      <section className="hidden min-h-screen overflow-hidden bg-[#d9ff63] text-[#121b14] lg:block">
        <div className="relative flex min-h-screen items-center px-12 py-10">
          <div className="absolute inset-0 opacity-25 [background-image:linear-gradient(to_right,#121b14_1px,transparent_1px),linear-gradient(to_bottom,#121b14_1px,transparent_1px)] [background-size:72px_72px]" />
          <div className="relative mx-auto grid w-full max-w-xl gap-12">
            <div>
              <p className="text-sm font-bold uppercase text-[#314433]">
                Personal Tracker
              </p>
              <h2 className="mt-3 max-w-lg text-5xl font-semibold tracking-normal">
                Money, made easier to read.
              </h2>
            </div>

            <div className="relative min-h-[380px]">
              <div className="absolute left-0 top-8 grid h-56 w-80 grid-cols-5 items-end gap-5">
                <span className="h-24 rounded-t-lg bg-[#121b14]" />
                <span className="h-36 rounded-t-lg bg-[#fb7185]" />
                <span className="h-48 rounded-t-lg bg-[#121b14]" />
                <span className="h-32 rounded-t-lg bg-[#f8ffe2]" />
                <span className="h-52 rounded-t-lg bg-[#121b14]" />
              </div>
              <div className="absolute bottom-8 left-10 right-8 h-40">
                <svg
                  aria-hidden="true"
                  className="h-full w-full"
                  fill="none"
                  viewBox="0 0 520 160"
                >
                  <path
                    d="M4 122 C68 116 86 74 142 82 C198 90 205 36 264 46 C326 56 336 122 398 96 C450 74 468 42 516 40"
                    stroke="#121b14"
                    strokeLinecap="round"
                    strokeWidth="12"
                  />
                  <path
                    d="M4 126 C68 120 86 78 142 86 C198 94 205 40 264 50 C326 60 336 126 398 100 C450 78 468 46 516 44"
                    stroke="#f8ffe2"
                    strokeLinecap="round"
                    strokeWidth="4"
                  />
                </svg>
              </div>
              <div className="absolute bottom-0 right-0 grid gap-2 text-right">
                <p className="text-sm font-bold uppercase text-[#40563f]">
                  Safe to spend
                </p>
                <p className="text-6xl font-semibold">₹3,240</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
