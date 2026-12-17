"use client";

import { format } from "date-fns";
import { Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { downloadFile } from "@/lib/api-client";
import type { RecordCount } from "@/lib/records";

/** How many records the shop has. The database looks after its own storage, so there is nothing to run here. */
export default function DatabaseRecordsPage() {
  const { data, isLoading, isFetching, error, refetch } = useFetch<{ data: RecordCount[] }>("/database-maintenance/stats");
  const rows = data?.data || [];

  const handleExport = async () => {
    try {
      await downloadFile("/database-maintenance/export", `record-counts-${format(new Date(), "yyyy-MM-dd")}.json`);
    } catch {
      toast.error("Could not save the list");
    }
  };

  return (
    <PageContainer
      title="Database Records"
      description="How many records the shop has. Storage is looked after automatically."
      action={
        <>
          <Button variant="outline" onClick={refetch} disabled={isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />Refresh</Button>
          <Button variant="outline" onClick={handleExport} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Save list</Button>
        </>
      }
    >
      <div className="max-w-3xl rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Records</TableHead><TableHead className="text-right">How many</TableHead><TableHead className="text-right">Last changed</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.type} data-testid="record-row">
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="text-right">{r.count.toLocaleString("en-IN")}</TableCell>
                <TableCell className="text-right text-muted-foreground">{r.lastChanged ? format(new Date(r.lastChanged), "d MMM yyyy, h:mm a") : "—"}</TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={3} className="h-24 text-center text-muted-foreground">{isLoading ? "Loading..." : error ? "Could not load the counts." : "Nothing to show."}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </PageContainer>
  );
}
