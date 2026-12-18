"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";

const tabs = [
  { name: "All Prescriptions", href: "/prescriptions", exact: true },
  { name: "Appointments", href: "/prescriptions/appointments" },
  { name: "Patients", href: "/prescriptions/patients" },
];

export default function PrescriptionsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const active = (tab: (typeof tabs)[number]) =>
    tab.exact
      ? !tabs.some((t) => !t.exact && (pathname === t.href || pathname.startsWith(t.href + "/")))
      : pathname === tab.href || pathname.startsWith(tab.href + "/");

  return (
    <div className="flex flex-col h-full space-y-6">
      <div className="border-b print:hidden">
        <div className="flex h-16 items-center px-4">
          <nav className="flex space-x-4 lg:space-x-6" aria-label="Prescriptions Navigation">
            {tabs.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                id={`rx-tab-${tab.href.split("/").pop()}`}
                className={cn(
                  "text-sm font-medium transition-colors hover:text-primary",
                  active(tab) ? "text-primary border-b-2 border-primary pb-[1.2rem]" : "text-muted-foreground"
                )}
              >
                {tab.name}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      <div className="flex-1 p-4 md:p-6 lg:p-8 pt-0 print:p-0">{children}</div>
    </div>
  );
}
