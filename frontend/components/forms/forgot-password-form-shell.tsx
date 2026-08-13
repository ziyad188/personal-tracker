"use client";

import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Mail,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { forgotPassword } from "@/lib/api/auth";

export function ForgotPasswordFormShell() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [devResetLink, setDevResetLink] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    const response = await forgotPassword(email).catch(() => null);
    setLoading(false);
    setSubmitted(true);
    if (response?.data?.reset_token) {
      setDevResetLink(`/reset-password?token=${response.data.reset_token}`);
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

        {submitted ? (
          <div className="grid gap-6">
            <div className="grid gap-2">
              <h1 className="text-3xl font-semibold tracking-normal text-[#f7fbf5]">
                Check your email
              </h1>
              <p className="max-w-sm text-sm leading-6 text-[#a9baaf]">
                If an account exists for {email}, we&apos;ve sent a link to
                reset the password. It expires in 30 minutes.
              </p>
            </div>
            {devResetLink ? (
              <div className="rounded-lg border border-[#d9ff63]/30 bg-[#17231e] px-3 py-2 text-sm font-semibold text-[#d9ff63]">
                Email isn&apos;t configured on this server, so here&apos;s the
                reset link directly:{" "}
                <Link className="underline" href={devResetLink}>
                  Reset password
                </Link>
              </div>
            ) : null}
            <Link
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#9eb1a5] hover:text-[#d9ff63]"
              href="/login"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </Link>
          </div>
        ) : (
          <form className="grid gap-6" onSubmit={handleSubmit}>
            <div className="grid gap-2">
              <h1 className="text-3xl font-semibold tracking-normal text-[#f7fbf5]">
                Forgot password
              </h1>
              <p className="max-w-sm text-sm leading-6 text-[#a9baaf]">
                Enter your email and we&apos;ll send you a link to reset your
                password.
              </p>
            </div>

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

            <Button
              className="h-12 justify-between bg-[#d9ff63] px-4 text-[#111b16] hover:bg-[#c9ef59]"
              disabled={loading}
              type="submit"
            >
              <span className="inline-flex items-center gap-2">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {loading ? "Sending" : "Send reset link"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>

            <Link
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#9eb1a5] hover:text-[#d9ff63]"
              href="/login"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
