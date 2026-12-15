"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Printer, Calendar as CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { fetchClient } from '@/lib/api-client';
import { PageContainer } from '@/components/layout/PageContainer';

export default function DailyStatementPage() {
  const [date, setDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const fetchStatement = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchClient<{ success: boolean; data: any }>(`/reports/daily-statement?date=${date}`);
      if (res.success) {
        setData(res.data);
      }
    } catch (error) {
      console.error("Failed to load daily statement", error);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchStatement();
  }, [fetchStatement]);

  const handlePrint = () => {
    window.print();
  };

  if (!data) return <PageContainer title="Daily Statement" description="End-of-day sales, refunds, and tender collections."><div className="p-8 text-muted-foreground">Loading statement...</div></PageContainer>;

  return (
    <PageContainer
      title="Daily Statement"
      description="End-of-day sales, refunds, and tender collections."
      action={
        <div className="flex items-center gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-muted-foreground" />
            <Input 
              type="date" 
              value={date} 
              onChange={(e) => setDate(e.target.value)}
              className="w-40"
            />
          </div>
          <Button onClick={handlePrint}>
            <Printer className="w-4 h-4 mr-2" />
            Print Statement
          </Button>
        </div>
      }
    >
      {/* Printable Area */}
      <div className="print-area max-w-4xl space-y-6">
        <div className="text-center mb-8 border-b border-border pb-4">
          <h2 className="text-2xl font-bold uppercase tracking-wider text-foreground">Billing Optics</h2>
          <p className="text-muted-foreground mt-1">Daily Financial Statement</p>
          <p className="text-sm font-medium mt-2">Date: {format(new Date(`${date}T00:00:00`), 'PPP')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <Card className="print:shadow-none print:border-gray-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">Sales Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Invoices Generated</span>
                  <span className="font-semibold">{data.sales?.totalInvoices || 0}</span>
                </div>
                <div className="flex justify-between text-lg">
                  <span className="text-muted-foreground">Gross Sales</span>
                  <span className="font-bold text-green-600 dark:text-green-400">
                    ₹{(data.sales?.totalSales || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="print:shadow-none print:border-gray-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">Returns & Refunds</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Returns Processed</span>
                  <span className="font-semibold">{data.returns?.totalReturns || 0}</span>
                </div>
                <div className="flex justify-between text-lg">
                  <span className="text-muted-foreground">Total Refunds</span>
                  <span className="font-bold text-red-600 dark:text-red-400">
                    -₹{(data.returns?.totalRefunds || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="print:shadow-none print:border-gray-300">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Collection by Payment Method</CardTitle>
          </CardHeader>
          <CardContent>
            {data.payments?.length > 0 ? (
              <div className="space-y-2">
                {data.payments.map((p: any) => (
                  <div key={p.method} className="flex justify-between items-center p-2.5 bg-muted/50 rounded print:bg-transparent print:border-b">
                    <span className="font-medium">{p.method}</span>
                    <span className="font-bold">₹{(p.amount || 0).toLocaleString()}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center p-2 mt-4 border-t-2 border-foreground pt-2">
                  <span className="font-bold uppercase">Net Collection</span>
                  <span className="font-bold text-xl">
                    ₹{data.payments.reduce((sum: number, p: any) => sum + (p.amount || 0), 0).toLocaleString()}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground italic">No payments collected on this date.</p>
            )}
          </CardContent>
        </Card>
        
        <div className="pt-16 hidden print:flex justify-between px-8">
          <div className="text-center">
            <div className="w-48 border-b border-black mb-2"></div>
            <p className="text-sm font-medium">Cashier Signature</p>
          </div>
          <div className="text-center">
            <div className="w-48 border-b border-black mb-2"></div>
            <p className="text-sm font-medium">Manager Signature</p>
          </div>
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          body * {
            visibility: hidden;
          }
          .print-area, .print-area * {
            visibility: visible;
          }
          .print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}} />
    </PageContainer>
  );
}
