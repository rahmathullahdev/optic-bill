"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Papa from "papaparse";
import Barcode from "react-barcode";
import { useReactToPrint } from "react-to-print";
import { Download, Printer, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportToCSV } from "@/lib/export";
import { CustomerService } from "@/services/customer.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import type { ApiCustomer } from "@/types/customer";

interface Person { id: string; name: string; phone: string; address: string; city: string; code?: string; category?: string; since?: string }

/** Common A4 label sheets. Heights leave the printer's 10 mm margin free. */
const SHEETS = {
  "2x7": { label: "14 per page (2 x 7)", width: "93mm", height: "38mm" },
  "3x8": { label: "24 per page (3 x 8)", width: "61mm", height: "33.5mm" },
  "2x4": { label: "8 per page (2 x 4)", width: "93mm", height: "67mm" },
} as const;
type Sheet = keyof typeof SHEETS;

const CSV_COLUMNS = [{ header: "Name", key: "name" }, { header: "Mobile", key: "phone" }, { header: "Address", key: "address" }, { header: "City", key: "city" }];

const fromCustomer = (c: ApiCustomer): Person => ({
  id: c.id, name: c.fullName, phone: c.phone, address: c.address || "", city: c.city || "",
  code: c.customerCode || undefined, category: c.customerCategory || undefined, since: c.createdAt,
});

function MemberCard({ person, shop }: { person: Person; shop: ApiSettings | null }) {
  return (
    <section data-testid="member-card" className="flex h-[54mm] w-[86mm] flex-col justify-between overflow-hidden rounded-lg border border-black bg-white p-3 text-black" style={{ breakInside: "avoid" }}>
      <header>
        <p className="truncate text-sm font-bold uppercase">{shop?.businessName || "Optical store"}</p>
        <p className="truncate text-[9px]">{[shop?.phone, shop?.address].filter(Boolean).join(" | ")}</p>
      </header>
      <div>
        <p className="truncate text-base font-semibold">{person.name}</p>
        <p className="text-[11px]">{person.phone}</p>
        <p className="text-[10px]">{[person.category, person.since ? `Member since ${new Date(person.since).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}` : ""].filter(Boolean).join(" | ")}</p>
      </div>
      <Barcode value={person.code || person.phone} height={26} width={1.2} fontSize={10} margin={0} />
    </section>
  );
}

/** /customers/print?type=label|card&ids=a,b: address labels and membership cards. */
function PrintView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = params.get("ids") || "";
  const type = params.get("type") === "card" ? "card" : "label";
  const [people, setPeople] = useState<Person[] | null>(null);
  const [shop, setShop] = useState<ApiSettings | null>(null);
  const [sheet, setSheet] = useState<Sheet>("2x7");
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      Promise.all(ids.split(",").filter(Boolean).map((id) => CustomerService.getCustomerById(id).catch(() => null))),
      SettingsService.getSettings().catch(() => null),
    ]).then(([list, settings]) => {
      if (!alive) return;
      setPeople(list.filter((c): c is ApiCustomer => !!c).map(fromCustomer));
      setShop(settings);
    });
    return () => { alive = false; };
  }, [ids]);

  const print = useReactToPrint({ contentRef: ref, documentTitle: type === "card" ? "membership-cards" : "address-labels", pageStyle: "@page { size: A4; margin: 10mm; }" });

  const readCsv = (file: File | undefined) => {
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase(),
      complete: ({ data }) => {
        const rows = data.filter((r) => r.name?.trim()).map((r, i) => ({ id: `csv-${i}`, name: r.name.trim(), phone: r.mobile?.trim() || r.phone?.trim() || "", address: r.address?.trim() || "", city: r.city?.trim() || "" }));
        if (!rows.length) return toast.error("No rows found. The file needs a Name column.");
        setPeople(rows);
        toast.success(`${rows.length} label${rows.length === 1 ? "" : "s"} loaded`);
      },
      error: () => toast.error("Could not read that file"),
    });
  };

  const size = SHEETS[sheet];
  const noAddress = type === "label" ? (people || []).filter((p) => !p.address).length : 0;

  return (
    <PageContainer
      title={type === "card" ? "Membership cards" : "Address labels"}
      description={people ? `${people.length} to print.${noAddress ? ` ${noAddress} without an address.` : ""}` : "Loading..."}
      action={<Button id="customer-print" onClick={() => print()} disabled={!people?.length}><Printer className="mr-2 h-4 w-4" /> Print or save PDF</Button>}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["label", "card"] as const).map((t) => (
          <Button key={t} size="sm" variant={t === type ? "default" : "outline"} onClick={() => router.replace(`/customers/print?type=${t}&ids=${encodeURIComponent(ids)}`)}>{t === "card" ? "Membership cards" : "Address labels"}</Button>
        ))}
        {type === "label" && (
          <>
            <Select value={sheet} onValueChange={(v) => setSheet((v as Sheet) || "2x7")}>
              <SelectTrigger className="w-[200px]"><SelectValue>{size.label}</SelectValue></SelectTrigger>
              <SelectContent>{Object.entries(SHEETS).map(([k, s]) => <SelectItem key={k} value={k}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
            <input ref={fileRef} id="label-csv" type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { readCsv(e.target.files?.[0]); e.target.value = ""; }} />
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Use a CSV file</Button>
            <Button size="sm" variant="ghost" onClick={() => exportToCSV([{ name: "Asha Kumar", phone: "9876543210", address: "12 Main Road", city: "Chennai" }], CSV_COLUMNS, "label-format")}><Download className="mr-2 h-4 w-4" />CSV format</Button>
          </>
        )}
      </div>
      {people && !people.length ? (
        <div className="rounded-lg border p-8 text-center text-muted-foreground">
          <p>Tick customers in the list, then choose {type === "card" ? "Membership Cards" : "Address Labels"} from Bulk Actions.</p>
          <Button variant="link" onClick={() => router.push("/customers")}>Go to customers</Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-muted/40 p-4">
          <div ref={ref} className={type === "card" ? "flex flex-wrap gap-[4mm] bg-white" : "flex w-[190mm] flex-wrap gap-x-[3mm] bg-white text-black"}>
            {(people || []).map((p) => type === "card" ? <MemberCard key={p.id} person={p} shop={shop} /> : (
              <address key={p.id} data-testid="address-label" className="flex flex-col justify-center overflow-hidden px-3 text-[12px] not-italic leading-snug outline-1 outline-dashed outline-neutral-300 print:outline-none" style={{ width: size.width, height: size.height, breakInside: "avoid" }}>
                <span className="font-bold">{p.name}</span>
                {p.address && <span className="whitespace-pre-line">{p.address}</span>}
                {p.city && <span>{p.city}</span>}
                {p.phone && <span>Mob: {p.phone}</span>}
              </address>
            ))}
          </div>
        </div>
      )}
    </PageContainer>
  );
}

export default function CustomerPrintPage() {
  return <Suspense fallback={<PageContainer title="Print"><div className="p-8">Loading...</div></PageContainer>}><PrintView /></Suspense>;
}
