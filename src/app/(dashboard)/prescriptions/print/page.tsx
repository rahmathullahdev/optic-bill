"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useReactToPrint } from "react-to-print";
import { Printer } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PrintableRx, RX_PRINT_TYPES, type RxPrintType } from "@/components/prescriptions/PrintableRx";
import { printLayoutOf, rxPaperOf, RX_PAPERS, type RxPaperCode } from "@/lib/settings/print-layout";
import { PrescriptionService } from "@/services/prescription.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import type { Prescription } from "@/types/prescription";

/** No page margin, so the browser has no room for its own header and footer lines
 *  (date, title, page address); the shop's margins are inside each printed page. */
const printPageStyle = (size: string) => `@page { size: ${size}; margin: 0; } html, body { background: #fff !important; }`;
const MM_PER_PX = 25.4 / 96;

/** /prescriptions/print?ids=a,b&type=rx|report|card: one or many prescriptions, ready to print or save as PDF. */
function PrintView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = params.get("ids") || "";
  const type = (RX_PRINT_TYPES.find((t) => t.value === params.get("type"))?.value || "rx") as RxPrintType;
  const ref = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Prescription[] | null>(null);
  const [shop, setShop] = useState<ApiSettings | null>(null);
  // Paper for this print; starts at the shop's prescription paper (Settings > Print layout).
  const [paperCode, setPaperCode] = useState<RxPaperCode | null>(null);
  const layout = printLayoutOf(shop).prescription;
  const paper = rxPaperOf(layout, paperCode ?? layout.paper);
  const paperLabel = (code: RxPaperCode) => code === "CUSTOM" ? `Custom (${rxPaperOf(layout, "CUSTOM").w} × ${rxPaperOf(layout, "CUSTOM").h || "roll"} mm)` : RX_PAPERS[code].label;
  // Roll paper has no fixed length: the page is as long as what is printed on it.
  const [contentMm, setContentMm] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setContentMm(Math.ceil(el.scrollHeight * MM_PER_PX));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [rows]);
  const pageSize = type === "card" ? "A4" : `${paper.w}mm ${paper.h || Math.max(contentMm + 2, 40)}mm`;

  useEffect(() => {
    let alive = true;
    Promise.all([
      Promise.all(ids.split(",").filter(Boolean).map((id) => PrescriptionService.getPrescriptionById(id).catch(() => null))),
      SettingsService.getSettings().catch(() => null),
    ]).then(([list, settings]) => {
      if (!alive) return;
      setRows(list.filter((x): x is Prescription => !!x));
      setShop(settings);
    });
    return () => { alive = false; };
  }, [ids]);

  const print = useReactToPrint({
    contentRef: ref,
    documentTitle: rows?.length === 1 ? `${type}_${rows[0].prescriptionNumber || rows[0].id}` : `prescriptions_${type}`,
    pageStyle: printPageStyle(pageSize),
  });

  return (
    <PageContainer
      hideHeaderInPrint
      title="Print prescription"
      description={rows ? `${rows.length} prescription${rows.length === 1 ? "" : "s"}. Choose "Save as PDF" in the print window to get a file.` : "Loading..."}
      action={<Button id="rx-print" onClick={() => print()} disabled={!rows?.length}><Printer className="mr-2 h-4 w-4" /> Print or save PDF</Button>}
    >
      {/* Ctrl+P on this page prints the prescription alone, the same as the Print button. */}
      <style>{`@media print { ${printPageStyle(pageSize)} }`}</style>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {RX_PRINT_TYPES.map((t) => (
          <Button key={t.value} size="sm" variant={t.value === type ? "default" : "outline"} onClick={() => router.replace(`/prescriptions/print?ids=${encodeURIComponent(ids)}&type=${t.value}`)}>{t.label}</Button>
        ))}
        {type !== "card" && (
          <div className="flex items-center gap-2 sm:ml-auto">
            <span className="text-sm text-muted-foreground">Paper</span>
            <Select value={paper.code} onValueChange={(v) => v && setPaperCode(v as RxPaperCode)}>
              <SelectTrigger id="rx-paper" className="w-56"><SelectValue>{paperLabel(paper.code)}</SelectValue></SelectTrigger>
              <SelectContent>{(Object.keys(RX_PAPERS) as RxPaperCode[]).map((c) => <SelectItem key={c} value={c}>{paperLabel(c)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
      </div>
      {rows && rows.length === 0 ? (
        <div className="rounded-lg border p-8 text-center text-muted-foreground">Prescription not found.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-muted/40 p-4 print:overflow-visible print:rounded-none print:border-0 print:bg-transparent print:p-0"><div ref={ref}><PrintableRx prescriptions={rows || []} shop={shop} type={type} paper={paper} /></div></div>
      )}
    </PageContainer>
  );
}

export default function PrescriptionPrintPage() {
  return <Suspense fallback={<PageContainer title="Print prescription"><div className="p-8">Loading...</div></PageContainer>}><PrintView /></Suspense>;
}
