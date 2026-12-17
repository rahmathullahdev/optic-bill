import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import { format } from "date-fns";

export interface ExportRecord {
  id: string;
  type: string;
  dateRange: string;
  from?: string;
  to?: string;
  createdAt: string;
}

interface ExportHistoryProps {
  history: ExportRecord[];
  onDownload: (id: string) => void;
  onDelete: (id: string) => void;
}

export function ExportHistoryTable({ history, onDownload, onDelete }: ExportHistoryProps) {
  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground bg-muted/50 rounded-md border border-dashed border-border">
        <RefreshCw className="h-8 w-8 mb-4 text-muted-foreground/40" />
        <p>No downloads yet.</p>
        <p className="text-sm">Reports you download on this computer are listed here.</p>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card">
      <Table className="responsive-table">
        <TableHeader>
          <TableRow>
            <TableHead>Report Type</TableHead>
            <TableHead>Date Range</TableHead>
            <TableHead>Downloaded On</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {history.map((record) => (
            <TableRow key={record.id}>
              <TableCell className="font-medium" data-label="Report Type">{record.type}</TableCell>
              <TableCell className="text-muted-foreground text-sm" data-label="Date Range">{record.dateRange}</TableCell>
              <TableCell className="text-muted-foreground text-sm" data-label="Downloaded On">
                {format(new Date(record.createdAt), "MMM d, yyyy h:mm a")}
              </TableCell>
              <TableCell className="text-right space-x-2" data-label="Actions">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onDownload(record.id)}
                  title="Download again"
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => onDelete(record.id)}
                  title="Delete Record"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
