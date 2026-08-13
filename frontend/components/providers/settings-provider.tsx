"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { getSettings, type UserSettings } from "@/lib/api/auth";
import { formatDateWithPattern, formatMoneyValue } from "@/lib/format";
import { getAccessToken } from "@/lib/auth/token-store";

type SettingsContextValue = {
  settings: UserSettings | null;
  formatDate: (value: string | null | undefined) => string;
  formatMoney: (value: string | number, currency?: string) => string;
  refreshSettings: () => Promise<void>;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings | null>(null);

  const refreshSettings = useCallback(async () => {
    const accessToken = getAccessToken();
    if (!accessToken) return;
    const response = await getSettings(accessToken).catch(() => null);
    if (response?.data) setSettings(response.data);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshSettings();
  }, [refreshSettings]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      formatDate: (value) =>
        formatDateWithPattern(value, settings?.date_format ?? "YYYY-MM-DD"),
      formatMoney: (value, currency) =>
        formatMoneyValue(value, currency ?? settings?.base_currency ?? "INR"),
      refreshSettings,
    }),
    [settings, refreshSettings],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return context;
}
