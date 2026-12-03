import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import Link from "next/link";

interface CustomerHeaderProps {
  title: string;
  description?: string;
  action?: {
    label: string;
    href: string;
  };
  children?: ReactNode;
}

export function CustomerHeader({ action, children }: CustomerHeaderProps) {
  if (!action && !children) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-3 mb-6 print:hidden">
      {children}
      {action && (
        <Button asChild>
          <Link href={action.href}>
            <Plus className="mr-2 h-4 w-4" />
            {action.label}
          </Link>
        </Button>
      )}
    </div>
  );
}
