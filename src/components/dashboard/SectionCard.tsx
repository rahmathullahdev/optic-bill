import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionCardProps {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}

export function SectionCard({ title, description, children, className, action }: SectionCardProps) {
  return (
    <div
      className={cn(
        "bg-card rounded-xl border border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] overflow-hidden",
        className
      )}
    >
      {(title || action) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-4 sm:px-6 py-4 border-b border-border/70 bg-muted/25">
          <div className="min-w-0">
            {title && <h3 className="font-semibold text-base tracking-tight text-foreground">{title}</h3>}
            {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className="p-4 sm:p-6">{children}</div>
    </div>
  );
}
