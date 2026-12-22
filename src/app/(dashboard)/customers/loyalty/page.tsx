"use client";

import { useState, useEffect } from "react";
import { useFetch } from "@/hooks/useApi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Gift, Medal, ArrowRight, User } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { Button } from "@/components/ui/button";
import { StockPagination } from "@/components/inventory/StockPagination";
import { PageContainer } from "@/components/layout/PageContainer";
import { useAuth } from "@/lib/auth-context";
import { canUsePoints, describeEarning, describeUse, loyaltyRules } from "@/lib/offers/loyalty";
import type { ApiSettings } from "@/services/settings.service";
import { formatCurrency } from "@/lib/utils";
import { OpticsLoader } from "@/components/ui/optics-loader";

interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  loyaltyPoints: number;
}

export default function LoyaltyPage() {
  const { data: res, isLoading, error } = useFetch<{ success: boolean; data: Customer[]; meta?: { points: number } }>("/customers/reports/loyalty?limit=100", { instant: true });
  const { data: settingsRes } = useFetch<{ data: ApiSettings }>("/settings", { instant: true });
  const rules = loyaltyRules(settingsRes?.data);
  const { user } = useAuth();
  const customers = res?.data || [];
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(customers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCustomers = customers.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    if (error) {
      toast.error("Failed to load loyalty leaderboard");
    }
  }, [error]);

  if (isLoading) {
    return (
      <div className="flex justify-center p-20">
        <OpticsLoader size="lg" />
      </div>
    );
  }

  const totalPointsInCirculation = res?.meta?.points ?? 0;

  return (
    <PageContainer
      title="Loyalty Program"
      description="Top customers ranked by their loyalty point balance."
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Leaderboard Card */}
        <Card className="md:col-span-2">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="text-lg flex items-center gap-2">
              <Medal className="h-5 w-5 text-indigo-500" />
              Loyalty Leaderboard
            </CardTitle>
            <CardDescription>
              Customers with the highest unredeemed point balances
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {customers.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground flex flex-col items-center justify-center">
                  <Gift className="h-10 w-10 mb-3 opacity-20" />
                  <p>No loyalty points have been awarded yet.</p>
                  <p className="text-sm mt-1">Points are automatically awarded during checkout.</p>
                </div>
              ) : (
                paginatedCustomers.map((customer, idx) => {
                  const rank = (safePage - 1) * pageSize + idx;
                  return (
                  <div key={customer.id} className="p-4 flex items-center justify-between hover:bg-muted/30 transition-colors group">
                    <div className="flex items-center gap-4">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                        rank === 0 ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400' :
                        rank === 1 ? 'bg-slate-200 text-slate-700 dark:bg-slate-600/30 dark:text-slate-300' :
                        rank === 2 ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400' :
                        'bg-primary/10 text-primary'
                      }`}>
                        #{rank + 1}
                      </div>
                      <div>
                        <div className="font-semibold text-foreground group-hover:text-primary transition-colors">
                          <RecordLink href={`/customers/${customer.id}`}>
                            {customer.fullName}
                          </RecordLink>
                        </div>
                        <div className="text-sm text-muted-foreground mt-0.5">
                          {customer.phone}
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-900/20 px-3 py-1.5 rounded-md border border-indigo-100 dark:border-indigo-800/30">
                        <Gift className="h-4 w-4 text-indigo-500" />
                        <span className="font-bold tabular-nums text-indigo-700 dark:text-indigo-400 text-lg leading-none">{customer.loyaltyPoints}</span>
                        <span className="text-xs text-indigo-500 dark:text-indigo-300/70 uppercase tracking-wider font-semibold">pts</span>
                      </div>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
            {customers.length > pageSize && (
              <StockPagination
                currentPage={safePage}
                totalPages={totalPages}
                pageSize={pageSize}
                totalItems={customers.length}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
              />
            )}
          </CardContent>
        </Card>

        {/* Stats Column */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Unredeemed Points</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-indigo-600 dark:text-indigo-400">{totalPointsInCirculation.toLocaleString()}</div>
              <p className="text-xs text-muted-foreground mt-1">
                Value: {formatCurrency(totalPointsInCirculation * rules.pointValue)} off future sales
              </p>
            </CardContent>
          </Card>
          
          <Card className="bg-primary/5 border-primary/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Gift className="h-4 w-4 text-primary" />
                How it works
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-3">
              <p><strong>Earning:</strong> {describeEarning(rules)}. They are added when the bill is made.</p>
              <p><strong>Using:</strong> {canUsePoints(settingsRes?.data) ? `Type the points under Offers & Discounts on New Invoice. ${describeUse(rules)}.` : "Customers cannot use points yet."}</p>
              {user?.role === "ADMIN" && <p><Link href="/customers/offers" className="text-primary hover:underline">Change these rules</Link></p>}
            </CardContent>
          </Card>

          <Button asChild className="w-full" variant="outline">
            <Link href="/customers">
              <User className="mr-2 h-4 w-4" />
              View All Customers
            </Link>
          </Button>
        </div>
      </div>
    </PageContainer>
  );
}
