"use client";

import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  IndianRupee,
  Loader2,
  Save,
  Settings,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSettings, updateSettings, type UserSettings } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

export function SettingsPanel() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [baseCurrency, setBaseCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [dateFormat, setDateFormat] = useState("YYYY-MM-DD");
  const [weekStartsOn, setWeekStartsOn] = useState<"monday" | "sunday">(
    "monday",
  );
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      Promise.resolve().then(() => {
        setError("Sign in to edit settings.");
        setLoading(false);
      });
      return;
    }

    getSettings(accessToken)
      .then((response) => {
        if (!response.data) return;
        setSettings(response.data);
        setBaseCurrency(response.data.base_currency);
        setTimezone(response.data.timezone);
        setDateFormat(response.data.date_format);
        setWeekStartsOn(response.data.week_starts_on);
      })
      .catch(() => setError("Unable to load settings."))
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setError("Sign in to edit settings.");
      return;
    }

    setSaving(true);
    setStatus("");
    setError("");
    const response = await updateSettings(accessToken, {
      base_currency: baseCurrency,
      timezone,
      date_format: dateFormat,
      week_starts_on: weekStartsOn,
    }).catch(() => {
      setError("Unable to save settings.");
      return null;
    });

    if (response?.data) {
      setSettings(response.data);
      setStatus("Settings saved.");
    }
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex min-h-60 items-center justify-center text-sm font-medium text-[#9eb1a5]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#d6ff63]" />
        Loading settings...
      </div>
    );
  }

  return (
    <form
      className="min-h-full rounded-lg bg-[#101512] text-[#f7fbf5]"
      onSubmit={handleSubmit}
    >
      <section className="grid gap-4 border-b border-[#304039] px-4 py-5 sm:px-6 xl:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs font-bold uppercase text-[#d6ff63]">Settings</p>
          <h1 className="mt-2 text-2xl font-bold">App preferences</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9eb1a5]">
            Keep currency, calendar, and regional formatting consistent across
            your finance workspace.
          </p>
        </div>
        <Button
          className="bg-[#d6ff63] text-[#101512]"
          disabled={saving || (!settings && Boolean(error))}
          type="submit"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save settings
        </Button>
      </section>

      <section className="grid gap-3 border-b border-[#304039] px-4 py-4 sm:px-6 lg:grid-cols-4">
        <Metric icon={IndianRupee} label="Currency" value={baseCurrency} />
        <Metric icon={Clock3} label="Timezone" value={timezone} />
        <Metric icon={CalendarDays} label="Date format" value={dateFormat} />
        <Metric icon={Settings} label="Week starts" value={weekStartsOn} />
      </section>

      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[0.72fr_1.28fr]">
        <section className="grid content-start gap-4">
          <div className="overflow-hidden rounded-lg border border-[#304039] bg-[#17211c]">
            <div className="relative min-h-52 p-5">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,255,99,0.16),transparent_34%),radial-gradient(circle_at_90%_16%,rgba(255,122,89,0.17),transparent_34%)]" />
              <div className="relative grid min-h-44 content-between gap-8">
                <div>
                  <p className="text-xs font-bold uppercase text-[#d6ff63]">
                    Current profile
                  </p>
                  <h2 className="mt-2 text-2xl font-bold">
                    {baseCurrency} / {timezone}
                  </h2>
                  <p className="mt-1 text-sm text-[#9eb1a5]">
                    Last updated{" "}
                    {settings
                      ? new Date(settings.updated_at).toLocaleString("en-IN")
                      : "not saved"}
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Fact label="Date format" value={dateFormat} />
                  <Fact label="Week starts" value={weekStartsOn} />
                </div>
              </div>
            </div>
          </div>

          {error ? (
            <Alert tone="danger">{error}</Alert>
          ) : status ? (
            <Alert tone="success">{status}</Alert>
          ) : null}
        </section>

        <section className="grid content-start gap-5 rounded-lg border border-[#304039] bg-[#17211c] p-5">
          <div>
            <h2 className="text-lg font-bold">Regional preferences</h2>
            <p className="text-sm text-[#9eb1a5]">
              These settings drive currency display and date behavior.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DarkLabel>
              Base currency
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                maxLength={3}
                onChange={(event) =>
                  setBaseCurrency(event.target.value.toUpperCase())
                }
                value={baseCurrency}
              />
            </DarkLabel>
            <DarkLabel>
              Timezone
              <Input
                className="border-[#304039] bg-[#101512] text-[#f7fbf5]"
                onChange={(event) => setTimezone(event.target.value)}
                value={timezone}
              />
            </DarkLabel>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <DarkSelect
              label="Date format"
              onChange={setDateFormat}
              value={dateFormat}
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="DD MMM YYYY">DD MMM YYYY</option>
            </DarkSelect>
            <DarkSelect
              label="Week starts on"
              onChange={(value) =>
                setWeekStartsOn(value as "monday" | "sunday")
              }
              value={weekStartsOn}
            >
              <option value="monday">Monday</option>
              <option value="sunday">Sunday</option>
            </DarkSelect>
          </div>

          <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#101512] p-4">
            <PreferenceRow icon={IndianRupee} label="Currency">
              Amounts use {baseCurrency || "INR"} formatting across summaries.
            </PreferenceRow>
            <PreferenceRow icon={Clock3} label="Timezone">
              Dates are interpreted in {timezone || "your selected timezone"}.
            </PreferenceRow>
            <PreferenceRow icon={CalendarDays} label="Calendar">
              Weeks start on {weekStartsOn}; date format is {dateFormat}.
            </PreferenceRow>
          </div>

          <Button
            className="w-fit bg-[#d6ff63] text-[#101512]"
            disabled={saving || (!settings && Boolean(error))}
            type="submit"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Save preferences
          </Button>
        </section>
      </div>
    </form>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Settings;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="grid gap-3 rounded-lg border border-[#304039] bg-[#17211c] p-4">
      <Icon className="h-5 w-5 text-[#d6ff63]" />
      <div>
        <p className="text-xs font-semibold uppercase text-[#9eb1a5]">
          {label}
        </p>
        <p className="mt-1 truncate text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-[#9eb1a5]">{label}</p>
      <p className="mt-1 text-lg font-bold capitalize">{value}</p>
    </div>
  );
}

function PreferenceRow({
  children,
  icon: Icon,
  label,
}: {
  children: ReactNode;
  icon: typeof Settings;
  label: string;
}) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#d6ff63]" />
      <div>
        <p className="font-semibold text-[#f7fbf5]">{label}</p>
        <p className="mt-1 text-[#9eb1a5]">{children}</p>
      </div>
    </div>
  );
}

function DarkLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="grid gap-2 text-sm font-semibold text-[#9eb1a5]">
      {children}
    </Label>
  );
}

function DarkSelect({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <DarkLabel>
      {label}
      <select
        className="h-10 rounded-lg border border-[#304039] bg-[#101512] px-3 text-sm font-medium text-[#f7fbf5] outline-none focus:border-[#d6ff63]"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
    </DarkLabel>
  );
}

function Alert({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "danger" | "success";
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-3 text-sm font-semibold",
        tone === "danger"
          ? "border-[#6d3427] bg-[#3a2a26] text-[#ffb19d]"
          : "border-[#465530] bg-[#253229] text-[#d6ff63]",
      )}
    >
      {children}
    </div>
  );
}
