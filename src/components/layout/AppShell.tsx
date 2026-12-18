import { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  // On paper the page runs its full length: the screen's fixed height and scrolling are dropped for print.
  return (
    <div className="h-[100dvh] flex w-full bg-background overflow-hidden print:block print:h-auto print:overflow-visible print:bg-transparent">
      <div className="hidden lg:flex flex-col flex-shrink-0 h-full print:hidden">
        <Sidebar />
      </div>
      <div className="flex flex-col flex-1 w-full min-w-0 overflow-hidden print:block print:overflow-visible">
        <div className="print:hidden"><Header /></div>
        <main className="flex-1 p-3 sm:p-4 md:p-6 xl:p-8 print:p-0 print:overflow-visible overflow-y-auto overflow-x-hidden w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
