"use client";

import { useState, useEffect, useCallback } from "react";
import { fetchClient } from "@/lib/api-client";
import { ApiCustomer } from "@/types/customer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Gift,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
  MessageCircle,
  Search,
  VolumeX,
  Users,
  Copy,
  Check,
  Cake,
  Heart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { Offer } from "@/types/offer";
import { OfferService } from "@/services/offer.service";
import Link from "next/link";
import { Download } from "lucide-react";
import { exportToXLSX } from "@/lib/export";
import { whatsappLink } from "@/lib/whatsapp";
import { useFetch } from "@/hooks/useApi";
import { messageRule, renderMessage } from "@/lib/messages/events";
import { customerAge } from "@/components/customers/WalkInCustomerFields";
import type { ApiSettings } from "@/services/settings.service";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Ticket } from "lucide-react";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

function getInitials(name: string) {
  return name.split(" ").map((n) => n[0]).join("").substring(0, 2).toUpperCase();
}

function getAvatarColor(name: string) {
  const colors = [
    "bg-violet-500","bg-blue-500","bg-emerald-500","bg-amber-500",
    "bg-rose-500","bg-indigo-500","bg-teal-500","bg-orange-500",
  ];
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff;
  return colors[Math.abs(hash) % colors.length];
}

function daysUntil(dateStr: string, year: number): number {
  const d = new Date(dateStr);
  const target = new Date(year, d.getMonth(), d.getDate());
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  let diff = Math.ceil((target.getTime() - today.getTime()) / 86400000);
  // Just gone stays negative ("3 days ago"); older than a month means the next one.
  if (diff < -31) diff = Math.round((new Date(today.getFullYear() + 1, d.getMonth(), d.getDate()).getTime() - today.getTime()) / 86400000);
  return diff;
}

// ─── Customer Card ────────────────────────────────────────────────────────────

function CustomerCard({
  customer,
  dateField,
  label,
  year,
  coupon,
  shop,
}: {
  customer: ApiCustomer;
  dateField: "dateOfBirth" | "anniversaryDate";
  label: string;
  year: number;
  /** Automatic birthday coupon created for this customer this year, if any. */
  coupon?: Offer | null;
  shop?: ApiSettings | null;
}) {
  const [copied, setCopied] = useState(false);
  const dateValue = customer[dateField] as string | null;
  const days = dateValue ? daysUntil(dateValue, year) : null;
  const isToday = days === 0;
  const isSoon = days !== null && days <= 7 && days > 0;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(customer.phone);
    setCopied(true);
    toast.success("Phone number copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsApp = () => {
    // When the automatic birthday coupon exists, send its message (with the code).
    const msg = (
      coupon?.message
        ? coupon.message
        : renderMessage(messageRule(shop, dateField === "dateOfBirth" ? "BIRTHDAY" : "ANNIVERSARY").text, { name: customer.fullName, store: shop?.businessName || "Our store", phone: shop?.phone })
    );
    const link = whatsappLink(customer.phone, msg);
    if (link) window.open(link, "_blank", "noopener");
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-3 p-4 rounded-xl border transition-all duration-200 sm:flex-row sm:items-center sm:justify-between",
        isToday
          ? "border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700"
          : isSoon
          ? "border-primary/30 bg-primary/5"
          : "border-border bg-card hover:bg-muted/50"
      )}
    >
      <div className="flex items-center gap-4 min-w-0">
        {/* Avatar */}
        <div
          className={cn(
            "h-12 w-12 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0",
            getAvatarColor(customer.fullName)
          )}
        >
          {getInitials(customer.fullName)}
        </div>

        {/* Info */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">{customer.fullName}</span>
            {isToday && (
              <Badge className="bg-amber-500 text-white text-xs px-1.5 py-0">
                🎉 Today!
              </Badge>
            )}
            {isSoon && !isToday && (
              <Badge variant="secondary" className="text-xs px-1.5 py-0">
                In {days}d
              </Badge>
            )}
            {customer.isDnd && (
              <Badge variant="destructive" className="text-xs px-1.5 py-0 flex items-center gap-1">
                <VolumeX className="h-2.5 w-2.5" /> DND
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Phone className="h-3 w-3 shrink-0" /> {customer.phone}
            </span>
            {customerAge(customer) && <span>Age {customerAge(customer)}</span>}
            {customer.email && (
              <span className="flex items-center gap-1 min-w-0 break-all">
                <Mail className="h-3 w-3 shrink-0" /> {customer.email}
              </span>
            )}
            {coupon && (
              <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium" data-testid="birthday-coupon">
                <Ticket className="h-3 w-3 shrink-0" /> Coupon {coupon.code}
                {coupon.endDate ? ` till ${new Date(coupon.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
                {coupon.usedCount ? " · used" : coupon.delivery?.whatsapp === "sent" ? " · sent on WhatsApp" : " · send below"}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
        <div className="text-right hidden sm:block mr-2">
          <div className="text-sm font-semibold text-foreground">
            {dateValue ? new Date(dateValue).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}
          </div>
          <div className="text-xs text-muted-foreground">
            {days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : days === null ? "" : days < 0 ? `${-days} days ago` : `In ${days} days`}
          </div>
        </div>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          onClick={handleCopy}
          title="Copy phone"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
        </Button>

        {!customer.isDnd && (
          <Button
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 px-3"
            onClick={handleWhatsApp}
            title="Send WhatsApp"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">WhatsApp</span>
          </Button>
        )}
      </div>
    </div>
  );
}

// ─── Date ranges ──────────────────────────────────────────────────────────────

const RANGES = { month: "By month", today: "Today", yesterday: "Yesterday", tomorrow: "Tomorrow", week: "Next 7 days", custom: "Custom dates" } as const;
type Range = keyof typeof RANGES;

const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The query for a range: one month, or a first and last day. */
function rangeQuery(range: Range, month: number, from: string, to: string): string {
  const days: Partial<Record<Range, [string, string]>> = {
    today: [localDay(), localDay()], yesterday: [localDay(-1), localDay(-1)], tomorrow: [localDay(1), localDay(1)],
    week: [localDay(), localDay(6)], custom: from <= to ? [from, to] : [to, from],
  };
  const pair = days[range];
  return pair ? `from=${pair[0]}&to=${pair[1]}` : `month=${month}`;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MarketingDashboard() {
  const { data: settings } = useFetch<{ data: ApiSettings }>("/settings");
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [birthdays, setBirthdays] = useState<ApiCustomer[]>([]);
  const [anniversaries, setAnniversaries] = useState<ApiCustomer[]>([]);
  const [birthdayCoupons, setBirthdayCoupons] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [hideDnd, setHideDnd] = useState(false);
  const [ageFrom, setAgeFrom] = useState("");
  const [ageTo, setAgeTo] = useState("");
  const [range, setRange] = useState<Range>("month");
  const [from, setFrom] = useState(() => localDay());
  const [to, setTo] = useState(() => localDay(30));
  const query = rangeQuery(range, month, from, to);
  const period = range === "month" ? `in ${MONTH_NAMES[month - 1]}` : range === "week" ? "in the next 7 days" : range === "custom" ? "in these dates" : RANGES[range].toLowerCase();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [bdayRes, annivRes, offers] = await Promise.all([
        fetchClient<{ success: boolean; data: ApiCustomer[] }>(`/customers/birthdays?${query}`),
        fetchClient<{ success: boolean; data: ApiCustomer[] }>(`/customers/anniversaries?${query}`),
        OfferService.getOffers().catch(() => [] as Offer[]),
      ]);
      setBirthdays(bdayRes.data || []);
      setAnniversaries(annivRes.data || []);
      setBirthdayCoupons(offers.filter(o => o.source === 'BIRTHDAY'));
    } catch {
      toast.error("Failed to load marketing data");
    } finally {
      setLoading(false);
    }
  }, [query]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchData(); }, [fetchData]);

  const changeMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1)  { m = 12; y--; }
    setMonth(m);
    setYear(y);
  };

  const filter = (list: ApiCustomer[]) =>
    list
      .filter((c) => !hideDnd || !c.isDnd)
      .filter((c) => {
        if (!ageFrom && !ageTo) return true;
        const age = customerAge(c);
        return age !== "" && (!ageFrom || Number(age) >= Number(ageFrom)) && (!ageTo || Number(age) <= Number(ageTo));
      })
      .filter((c) =>
        search === "" ||
        c.fullName.toLowerCase().includes(search.toLowerCase()) ||
        c.phone.includes(search)
      );

  const filteredBdays  = filter(birthdays);
  const filteredAnnivs = filter(anniversaries);

  const exportExcel = () => {
    const row = (c: ApiCustomer, occasion: string, date?: string | null) => ({
      occasion, date: date ? new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "", name: c.fullName, age: customerAge(c), mobile: c.phone, mobile2: c.phone2, email: c.email, city: c.city, dnd: c.isDnd ? "Yes" : "",
    });
    exportToXLSX(
      [...filteredBdays.map((c) => row(c, "Birthday", c.dateOfBirth)), ...filteredAnnivs.map((c) => row(c, "Anniversary", c.anniversaryDate))],
      [
        { header: "Occasion", key: "occasion" }, { header: "Date", key: "date" }, { header: "Name", key: "name" }, { header: "Age", key: "age" }, { header: "Mobile", key: "mobile" }, { header: "Mobile 2", key: "mobile2" },
        { header: "Email", key: "email" }, { header: "City", key: "city" }, { header: "DND", key: "dnd" },
      ],
      "birthdays-anniversaries",
    );
  };

  // Stats
  const todayBdays  = birthdays.filter((c) => c.dateOfBirth  && daysUntil(c.dateOfBirth, year) === 0);
  const todayAnnivs = anniversaries.filter((c) => c.anniversaryDate && daysUntil(c.anniversaryDate, year) === 0);
  const dndCount    = [...birthdays, ...anniversaries].filter((c) => c.isDnd).length;
  const couponFor = (c: ApiCustomer) =>
    (c.birthdayCouponId && birthdayCoupons.find(o => o.id === c.birthdayCouponId)) ||
    birthdayCoupons.find(o => o.customerId === c.id && o.startDate && new Date(o.startDate).getFullYear() === year) || null;

  return (
    <PageContainer
      title="Marketing Hub"
      description="Reach out to customers on their special days and boost retention."
      action={
        <div className="flex flex-wrap items-center gap-2">
        <Select value={range} onValueChange={(v) => setRange((v as Range) || "month")}>
          <SelectTrigger id="marketing-range" className="w-[150px]"><SelectValue>{RANGES[range]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(RANGES).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
        </Select>
        {range === "custom" && (
          <>
            <Input type="date" aria-label="From" className="w-[150px]" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            <Input type="date" aria-label="To" className="w-[150px]" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </>
        )}
        {range === "month" && <div className="flex items-center gap-2 bg-muted rounded-lg px-3 py-1.5">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => changeMonth(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-semibold w-28 text-center">
            {MONTH_NAMES[month - 1]} {year}
          </span>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => changeMonth(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          {(month !== today.getMonth() + 1 || year !== today.getFullYear()) && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-6 ml-1"
              onClick={() => { setMonth(today.getMonth() + 1); setYear(today.getFullYear()); }}
            >
              Today
            </Button>
          )}
        </div>}
        </div>
      }
    >
      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-violet-500/20 bg-gradient-to-br from-violet-500/10 to-violet-500/5 py-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-violet-500/15 rounded-xl">
                <Cake className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <div className="text-2xl font-bold">{birthdays.length}</div>
                <div className="text-xs text-muted-foreground">Birthdays {period}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-rose-500/20 bg-gradient-to-br from-rose-500/10 to-rose-500/5 py-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-500/15 rounded-xl">
                <Heart className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <div className="text-2xl font-bold">{anniversaries.length}</div>
                <div className="text-xs text-muted-foreground">Anniversaries {period}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-500/20 bg-gradient-to-br from-amber-500/10 to-amber-500/5 py-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-amber-500/15 rounded-xl">
                <Gift className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <div className="text-2xl font-bold">{todayBdays.length + todayAnnivs.length}</div>
                <div className="text-xs text-muted-foreground">Celebrating today</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-gradient-to-br from-slate-500/10 to-slate-500/5 py-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-slate-500/15 rounded-xl">
                <VolumeX className="h-5 w-5 text-slate-600 dark:text-slate-400" />
              </div>
              <div>
                <div className="text-2xl font-bold">{dndCount}</div>
                <div className="text-xs text-muted-foreground">Do-not-disturb</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="text-sm text-muted-foreground flex items-center gap-2">
        <Gift className="h-4 w-4 text-amber-600" />
        {birthdayCoupons.length > 0
          ? `${birthdayCoupons.length} automatic birthday coupon${birthdayCoupons.length > 1 ? "s" : ""} created so far.`
          : "Birthday coupons can go out automatically every morning."}
        <Link href="/customers/offers" className="text-primary hover:underline">Birthday offer settings</Link>
      </div>

      {/* Filters & Celebrations List */}
      <Card className="py-0">
        <CardContent className="p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search by name or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Input type="number" min={0} max={120} aria-label="Age from" placeholder="Age from" className="w-[112px]" value={ageFrom} onChange={(e) => setAgeFrom(e.target.value)} />
              <span className="text-sm text-muted-foreground">to</span>
              <Input type="number" min={0} max={120} aria-label="Age to" placeholder="Age to" className="w-[112px]" value={ageTo} onChange={(e) => setAgeTo(e.target.value)} />
            </div>
            <Button
              variant={hideDnd ? "default" : "outline"}
              onClick={() => setHideDnd((v) => !v)}
              className="gap-2 shrink-0"
            >
              <VolumeX className="h-4 w-4" />
              {hideDnd ? "Showing non-DND only" : "Include DND"}
            </Button>
            <Button variant="outline" id="marketing-export" className="gap-2 shrink-0" onClick={exportExcel} disabled={!filteredBdays.length && !filteredAnnivs.length}>
              <Download className="h-4 w-4" /> Excel
            </Button>
          </div>

          <Tabs defaultValue="birthdays" className="space-y-4">
            <TabsList className="bg-muted/60">
              <TabsTrigger value="birthdays" className="gap-2 px-3">
                <Cake className="w-4 h-4" />
                Birthdays
                {birthdays.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                    {filteredBdays.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="anniversaries" className="gap-2 px-3">
                <Heart className="w-4 h-4" />
                Anniversaries
                {anniversaries.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                    {filteredAnnivs.length}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            {loading ? (
              <div className="flex items-center justify-center h-48">
                <OpticsLoader size="md" />
              </div>
            ) : (
              <>
                <TabsContent value="birthdays" className="space-y-3 mt-0">
                  {filteredBdays.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 rounded-lg border border-dashed border-border bg-muted/20 text-muted-foreground">
                      <Cake className="h-10 w-10 mb-3 opacity-30" />
                      <p className="font-medium text-foreground">No birthdays {period}</p>
                      <p className="text-sm mt-1">Make sure customers have their date of birth recorded.</p>
                    </div>
                  ) : (
                    filteredBdays
                      .sort((a, b) => {
                        const da = a.dateOfBirth ? daysUntil(a.dateOfBirth, year) : 999;
                        const db = b.dateOfBirth ? daysUntil(b.dateOfBirth, year) : 999;
                        return da - db;
                      })
                      .map((c) => (
                        <CustomerCard shop={settings?.data}
                          key={c.id}
                          customer={c}
                          dateField="dateOfBirth"
                          label="Birthday"
                          year={year}
                          coupon={couponFor(c)}
                        />
                      ))
                  )}
                </TabsContent>

                <TabsContent value="anniversaries" className="space-y-3 mt-0">
                  {filteredAnnivs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 rounded-lg border border-dashed border-border bg-muted/20 text-muted-foreground">
                      <Heart className="h-10 w-10 mb-3 opacity-30" />
                      <p className="font-medium text-foreground">No anniversaries {period}</p>
                      <p className="text-sm mt-1">Make sure customers have their anniversary date recorded.</p>
                    </div>
                  ) : (
                    filteredAnnivs
                      .sort((a, b) => {
                        const da = a.anniversaryDate ? daysUntil(a.anniversaryDate, year) : 999;
                        const db = b.anniversaryDate ? daysUntil(b.anniversaryDate, year) : 999;
                        return da - db;
                      })
                      .map((c) => (
                        <CustomerCard shop={settings?.data}
                          key={c.id}
                          customer={c}
                          dateField="anniversaryDate"
                          label="Anniversary"
                          year={year}
                        />
                      ))
                  )}
                </TabsContent>
              </>
            )}
          </Tabs>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
