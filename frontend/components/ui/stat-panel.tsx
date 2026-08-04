import type { LucideIcon } from "lucide-react";

export function StatPanel({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <article className="min-h-32 rounded-lg border border-border bg-card p-5 shadow-panel">
      <Icon className="h-5 w-5 text-accent" />
      <p className="mt-5 text-sm font-bold text-muted-foreground">{label}</p>
      <strong className="mt-1 block text-2xl font-semibold text-card-foreground">
        {value}
      </strong>
    </article>
  );
}
