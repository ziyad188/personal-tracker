"use client";

import {
  BarChart3,
  CalendarSync,
  FileText,
  Gauge,
  Landmark,
  LineChart,
  Menu,
  NotebookTabs,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Split,
  Target,
  X,
  UsersRound,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { AuthStatus } from "@/components/auth/auth-status";
import { FeatureGuide } from "@/components/layout/feature-guide";
import { ConfirmProvider } from "@/components/providers/confirm-provider";
import { SettingsProvider } from "@/components/providers/settings-provider";
import { ToastProvider } from "@/components/providers/toast-provider";
import { getAccessToken } from "@/lib/auth/token-store";
import { cn } from "@/lib/utils";

const navItems = [
  { label: "Dashboard", icon: BarChart3, href: "/" },
  { label: "Accounts", icon: Landmark, href: "/accounts" },
  { label: "Ledger", icon: NotebookTabs, href: "/ledger" },
  { label: "Transactions", icon: WalletCards, href: "/transactions" },
  { label: "Credit Cards", icon: WalletCards, href: "/credit-cards" },
  { label: "People", icon: UsersRound, href: "/people" },
  { label: "Shared", icon: Split, href: "/shared-expenses" },
  { label: "Budgets", icon: Gauge, href: "/budgets" },
  { label: "Recurring", icon: CalendarSync, href: "/recurring" },
  { label: "Investments", icon: LineChart, href: "/investments" },
  { label: "Goals", icon: Target, href: "/goals" },
  { label: "Reports", icon: FileText, href: "/reports" },
  { label: "Settings", icon: Settings, href: "/settings" },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      router.replace("/login");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSessionChecked(true);
  }, [router]);

  if (!sessionChecked) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#0f1713] px-4 text-sm font-medium text-[#a9baaf]">
        Checking session...
      </div>
    );
  }

  return (
    <SettingsProvider>
      <ToastProvider>
        <ConfirmProvider>
          <div className="min-h-screen bg-[#0f1713] text-[#f4f8f2]">
            <aside
              className={cn(
                "fixed inset-y-0 left-0 z-30 hidden border-r border-[#26362f] bg-[#111d17] px-3 py-5 transition-[width] duration-200 lg:block",
                collapsed ? "w-20" : "w-64",
              )}
            >
              <div
                className={cn(
                  "mb-8 flex items-center",
                  collapsed ? "justify-center" : "justify-between gap-3",
                )}
              >
                <Link
                  className={cn(
                    "flex min-w-0 items-center gap-3",
                    collapsed && "justify-center",
                  )}
                  href="/"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#d9ff63] text-[#111b16]">
                    <WalletCards className="h-5 w-5" />
                  </span>
                  {!collapsed ? (
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[#f7fbf5]">
                        Personal Tracker
                      </span>
                      <span className="block truncate text-xs font-medium text-[#9eb1a5]">
                        Money workspace
                      </span>
                    </span>
                  ) : null}
                </Link>
                {!collapsed ? (
                  <button
                    aria-label="Collapse navigation"
                    className="grid h-10 w-10 place-items-center rounded-lg text-[#9eb1a5] hover:bg-[#1d2b24] hover:text-[#f7fbf5]"
                    onClick={() => setCollapsed(true)}
                    type="button"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {collapsed ? (
                <button
                  aria-label="Expand navigation"
                  className="mb-4 grid h-10 w-full place-items-center rounded-lg text-[#9eb1a5] hover:bg-[#1d2b24] hover:text-[#f7fbf5]"
                  onClick={() => setCollapsed(false)}
                  type="button"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              ) : null}

              <nav className="grid gap-1">
                {navItems.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      aria-label={collapsed ? item.label : undefined}
                      className={cn(
                        "flex h-10 items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition",
                        collapsed && "justify-center px-0",
                        active
                          ? "bg-[#d9ff63] text-[#111b16]"
                          : "text-[#9eb1a5] hover:bg-[#1d2b24] hover:text-[#f7fbf5]",
                      )}
                      href={item.href}
                      key={item.label}
                      title={collapsed ? item.label : undefined}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span>{item.label}</span> : null}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            {mobileOpen ? (
              <div className="fixed inset-0 z-40 lg:hidden">
                <button
                  aria-label="Close navigation backdrop"
                  className="absolute inset-0 bg-black/55"
                  onClick={() => setMobileOpen(false)}
                  type="button"
                />
                <aside className="relative h-full w-72 border-r border-[#26362f] bg-[#111d17] px-4 py-5">
                  <div className="mb-8 flex items-center justify-between gap-3">
                    <Link
                      className="flex min-w-0 items-center gap-3"
                      href="/"
                      onClick={() => setMobileOpen(false)}
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#d9ff63] text-[#111b16]">
                        <WalletCards className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-[#f7fbf5]">
                          Personal Tracker
                        </span>
                        <span className="block truncate text-xs font-medium text-[#9eb1a5]">
                          Money workspace
                        </span>
                      </span>
                    </Link>
                    <button
                      aria-label="Close navigation"
                      className="grid h-10 w-10 place-items-center rounded-lg text-[#9eb1a5] hover:bg-[#1d2b24] hover:text-[#f7fbf5]"
                      onClick={() => setMobileOpen(false)}
                      type="button"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <nav className="grid gap-1">
                    {navItems.map((item) => {
                      const active = pathname === item.href;
                      return (
                        <Link
                          className={cn(
                            "flex h-10 items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition",
                            active
                              ? "bg-[#d9ff63] text-[#111b16]"
                              : "text-[#9eb1a5] hover:bg-[#1d2b24] hover:text-[#f7fbf5]",
                          )}
                          href={item.href}
                          key={item.label}
                          onClick={() => setMobileOpen(false)}
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </nav>
                </aside>
              </div>
            ) : null}

            <main
              className={cn(
                "transition-[padding] duration-200",
                collapsed ? "lg:pl-20" : "lg:pl-64",
              )}
            >
              <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-5 sm:px-6 lg:px-8">
                <header className="flex min-w-0 flex-wrap items-center justify-between gap-4">
                  <button
                    aria-label="Open navigation"
                    className="grid h-10 w-10 place-items-center rounded-lg bg-[#17231e] text-[#f4f8f2] lg:hidden"
                    onClick={() => setMobileOpen(true)}
                    type="button"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase text-[#d9ff63]">
                      Personal finance
                    </p>
                    <h2 className="mt-1 truncate text-3xl font-semibold tracking-normal text-[#f7fbf5] sm:text-4xl">
                      Money Workspace
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <FeatureGuide pathname={pathname} />
                    <AuthStatus />
                  </div>
                </header>
                <div className="min-w-0">{children}</div>
              </div>
            </main>
          </div>
        </ConfirmProvider>
      </ToastProvider>
    </SettingsProvider>
  );
}
