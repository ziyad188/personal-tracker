import { DashboardShell } from "@/components/layout/dashboard-shell";
import { LedgerPanel } from "@/components/ledger/ledger-panel";

export default function LedgerPage() {
  return (
    <DashboardShell>
      <LedgerPanel />
    </DashboardShell>
  );
}
