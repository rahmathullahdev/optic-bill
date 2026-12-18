"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useReactToPrint } from "react-to-print";
import { Printer } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { PrintableRx, RX_PRINT_TYPES, type RxPrintType } from "@/components/prescriptions/PrintableRx";
import { PrescriptionService } from "@/services/prescription.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import type { Prescription } from "@/types/prescription";

/** No page margin, so the browser has no room for its own header and footer lines
 *  (date, title, page address); each printed sheet keeps a 10 mm border inside. */
const PRINT_PAGE_STYLE = "@page { size: A4; margin: 0; } html, body { background: #fff !important; }";

/** /prescriptions/print?ids=a,b&type=rx|report|card: one or many prescriptions, ready to print or save as PDF. */
function PrintView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = params.get("ids") || "";
  const type = (RX_PRINT_TYPES.find((t) => t.value === params.get("type"))?.value || "rx") as RxPrintType;
  const ref = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Prescription[] | null>(null);
  const [shop, setShop] = useState<ApiSettings | null>(null);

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
    pageStyle: PRINT_PAGE_STYLE,
  });

  return (
    <PageContainer
      hideHeaderInPrint
      title="Print prescription"
      description={rows ? `${rows.length} prescription${rows.length === 1 ? "" : "s"}. Choose "Save as PDF" in the print window to get a file.` : "Loading..."}
      action={<Button id="rx-print" onClick={() => print()} disabled={!rows?.length}><Printer className="mr-2 h-4 w-4" /> Print or save PDF</Button>}
    >
      {/* Ctrl+P on this page prints the prescription alone, the same as the Print button. */}
      <style>{`@media print { ${PRINT_PAGE_STYLE} }`}</style>
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {RX_PRINT_TYPES.map((t) => (
          <Button key={t.value} size="sm" variant={t.value === type ? "default" : "outline"} onClick={() => router.replace(`/prescriptions/print?ids=${encodeURIComponent(ids)}&type=${t.value}`)}>{t.label}</Button>
        ))}
      </div>
      {rows && rows.length === 0 ? (
        <div className="rounded-lg border p-8 text-center text-muted-foreground">Prescription not found.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-muted/40 p-4 print:overflow-visible print:rounded-none print:border-0 print:bg-transparent print:p-0"><div ref={ref}><PrintableRx prescriptions={rows || []} shop={shop} type={type} /></div></div>
      )}
    </PageContainer>
  );
}

export default function PrescriptionPrintPage() {
  return <Suspense fallback={<PageContainer title="Print prescription"><div className="p-8">Loading...</div></PageContainer>}><PrintView /></Suspense>;
}
