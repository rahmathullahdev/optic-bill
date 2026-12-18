import { ReactNode } from "react";

interface PageContainerProps {
  children: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  /** Leave the title out of a printout (print pages whose content has its own heading). */
  hideHeaderInPrint?: boolean;
}

export function PageContainer({ children, title, description, action, hideHeaderInPrint }: PageContainerProps) {
  return (
    <div className="space-y-5 sm:space-y-6 print:space-y-2 w-full page-transition pb-10 print:pb-0">
      {/* The title keeps its width and the actions wrap, so a long action bar never squeezes the title into one letter per line. */}
      <div className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-border/70 print:pb-2 print:gap-2${hideHeaderInPrint ? " print:hidden" : ""}`}>
        <div className="min-w-0 sm:shrink-0 sm:max-w-[50%]">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground break-words">{title}</h1>
          {description && (
            <p className="text-sm text-muted-foreground mt-1">{description}</p>
          )}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:justify-end min-w-0 print:hidden">{action}</div>}
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}
