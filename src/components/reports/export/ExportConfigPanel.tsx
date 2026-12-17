import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DateRange } from "react-day-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, Download } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

interface ExportConfigPanelProps {
  dateRange: DateRange | undefined;
  setDateRange: (range: DateRange | undefined) => void;
  /** Stock is as it is now, so it has no dates. */
  undated?: boolean;
  onDownloadNow: () => void;
  isLoading: boolean;
}

export function ExportConfigPanel({
  dateRange,
  setDateRange,
  undated,
  onDownloadNow,
  isLoading
}: ExportConfigPanelProps) {
  return (
    <div className="space-y-6 bg-card p-6 rounded-lg border border-border shadow-sm">
      <div className="space-y-4">
        <div>
          <Label className="text-base font-semibold mb-3 block">Reporting Period</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={"outline"}
                disabled={undated}
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !dateRange && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange?.from ? (
                  dateRange.to ? (
                    <>
                      {format(dateRange.from, "LLL dd, y")} -{" "}
                      {format(dateRange.to, "LLL dd, y")}
                    </>
                  ) : (
                    format(dateRange.from, "LLL dd, y")
                  )
                ) : (
                  <span>Select date range</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="range"
                defaultMonth={dateRange?.from}
                selected={dateRange}
                onSelect={setDateRange}
                numberOfMonths={2}
              />
            </PopoverContent>
          </Popover>
          <p className="text-xs text-muted-foreground mt-2">
            {undated ? "This report is the stock as it is now." : "Leave blank to export all-time records."}
          </p>
        </div>
      </div>

      <div className="pt-6 border-t border-border flex flex-col gap-3">
        <Button 
          className="w-full flex items-center justify-center gap-2" 
          onClick={onDownloadNow}
          disabled={isLoading}
        >
          <Download className="h-4 w-4" />
          Download Now
        </Button>
        <p className="text-xs text-center text-muted-foreground mt-1">
          A CSV file, which opens in Excel or Google Sheets. To print a report or save it as a PDF, open it on the Reports page.
        </p>
      </div>
    </div>
  );
}
