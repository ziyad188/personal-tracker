import { DashboardShell } from "@/components/layout/dashboard-shell";
import { TransactionsPanel } from "@/components/transactions/transactions-panel";

export default function TransactionsPage() {
  return (
    <DashboardShell>
      <TransactionsPanel />
    </DashboardShell>
  );
}
