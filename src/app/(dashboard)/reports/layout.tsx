import { ReactNode } from "react";
import { ReportBranchScope } from "@/components/reports/ReportBranchScope";

export default function ReportsLayout({ children }: { children: ReactNode }) {
  return <ReportBranchScope>{children}</ReportBranchScope>;
}
