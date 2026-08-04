import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

export function Badge({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground",
        className,
      )}
      {...props}
    />
  );
}
