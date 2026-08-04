import { AccountsPanel } from "@/components/accounts/accounts-panel";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default function AccountsPage() {
  return (
    <DashboardShell>
      <AccountsPanel />
    </DashboardShell>
  );
}
