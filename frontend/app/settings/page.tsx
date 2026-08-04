import { DashboardShell } from "@/components/layout/dashboard-shell";
import { SettingsPanel } from "@/components/settings/settings-panel";

export default function SettingsPage() {
  return (
    <DashboardShell>
      <section className="rounded-lg border border-border bg-card p-5 shadow-panel">
        <div className="mb-5">
          <h1 className="text-xl font-semibold">User Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Profile preferences used across the finance system.
          </p>
        </div>
        <SettingsPanel />
      </section>
    </DashboardShell>
  );
}
