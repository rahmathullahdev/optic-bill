import { ReactNode } from "react";

interface PageContainerProps {
  children: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function PageContainer({ children, title, description, action }: PageContainerProps) {
  return (
    <div className="space-y-5 sm:space-y-6 print:space-y-2 w-full page-transition pb-10 print:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-border/70 print:pb-2 print:gap-2">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground break-words">{title}</h1>
          {description && (
            <p className="text-sm text-muted-foreground mt-1">{description}</p>
          )}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:shrink-0 print:hidden">{action}</div>}
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}
