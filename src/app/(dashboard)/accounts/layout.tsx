import { ReactNode } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { ReportBranchScope } from "@/components/reports/ReportBranchScope";

export default function AccountsLayout({ children }: { children: ReactNode }) {
  return <ProtectedRoute allowedRoles={["ADMIN"]}><ReportBranchScope>{children}</ReportBranchScope></ProtectedRoute>;
}
