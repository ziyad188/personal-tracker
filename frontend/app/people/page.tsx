import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PeoplePanel } from "@/components/people/people-panel";

export default function PeoplePage() {
  return (
    <DashboardShell>
      <PeoplePanel />
    </DashboardShell>
  );
}
