import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Clock, AlertCircle, Loader2 } from "lucide-react";

export type ExportStatus = "pending" | "processing" | "completed" | "failed";

export function ExportStatusBadge({ status }: { status: ExportStatus }) {
  switch (status) {
    case "pending":
      return (
        <Badge variant="outline" className="text-muted-foreground bg-muted/50 border-border">
          <Clock className="mr-1 h-3 w-3" /> Pending
        </Badge>
      );
    case "processing":
      return (
        <Badge variant="secondary" className="text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/15">
          <Loader2 className="mr-1 h-3 w-3 animate-spin" /> Processing
        </Badge>
      );
    case "completed":
      return (
        <Badge variant="outline" className="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20">
          <CheckCircle2 className="mr-1 h-3 w-3" /> Completed
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className="bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20 hover:bg-red-500/15">
          <AlertCircle className="mr-1 h-3 w-3" /> Failed
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}
