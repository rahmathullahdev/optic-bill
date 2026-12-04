"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2, Save, Users, PackageSearch } from 'lucide-react';
import { fetchClient } from '@/lib/api-client';
import { formatCurrency } from '@/lib/utils';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { PageContainer } from '@/components/layout/PageContainer';

interface BulkRow {
  id: string;
  productId: string;
  productSearch: string;
  employeeName: string;
  quantity: number;
  unitPrice: number;
}

export default function BulkInvoicePage() {
  const [customerId, setCustomerId] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [activeProductRowId, setActiveProductRowId] = useState<string | null>(null);

  const [rows, setRows] = useState<BulkRow[]>([
    { id: '1', productId: '', productSearch: '', employeeName: '', quantity: 1, unitPrice: 0 }
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (customerSearch.length <= 2) return;
    let active = true;
    fetchClient<{ data: any[] }>(`/customers?search=${encodeURIComponent(customerSearch)}`)
      .then(res => { if (active) setCustomers(res.data || []); })
      .catch(() => { if (active) setCustomers([]); });
    return () => { active = false; };
  }, [customerSearch]);

  const searchProducts = async (query: string, rowId: string) => {
    setActiveProductRowId(rowId);
    if (query.length > 1) {
      try {
        const res = await fetchClient<{ data: any[] }>(`/products?search=${encodeURIComponent(query)}`);
        setProducts(res.data || []);
      } catch {
        setProducts([]);
      }
    } else {
      setProducts([]);
    }
  };

  const addRow = () => {
    setRows([...rows, { id: Date.now().toString(), productId: '', productSearch: '', employeeName: '', quantity: 1, unitPrice: 0 }]);
  };

  const removeRow = (id: string) => {
    if (rows.length === 1) return;
    setRows(rows.filter(r => r.id !== id));
  };

  const updateRow = (index: number, field: keyof BulkRow, value: any) => {
    const newRows = [...rows];
    newRows[index] = { ...newRows[index], [field]: value };

    if (field === 'productId' && value) {
      const product = products.find(p => String(p.id) === String(value));
      if (product) {
        newRows[index].unitPrice = Number(product.sellingPrice || 0);
        newRows[index].productSearch = product.name;
      }
    }

    setRows(newRows);
  };

  const calculateTotal = () => {
    return rows.reduce((sum, row) => sum + (row.unitPrice * row.quantity), 0);
  };

  const handleSubmit = async () => {
    if (!customerId) {
      toast.error("Please select a Corporate Customer");
      return;
    }

    const validRows = rows.filter(r => r.productId && r.quantity > 0);
    if (validRows.length === 0) {
      toast.error("Please fill in all product fields");
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        customerId,
        items: validRows.map(r => ({
          productId: r.productId,
          quantity: r.quantity,
          employeeName: r.employeeName || undefined
        })),
        payments: []
      };

      const res = await fetchClient<{ invoiceId: string; data?: { invoiceId: string } }>('/bulk-invoices', {
        method: 'POST',
        data: payload,
      });

      toast.success("Invoices processed successfully");
      router.push(`/invoices/${res.invoiceId || res.data?.invoiceId}`);
    } catch (error: any) {
      toast.error(error instanceof Error ? error.message : "Failed to process invoices");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageContainer
      title="Create Bulk Invoice"
      description="Rapidly generate a single invoice for multiple corporate employees."
    >
      <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2"><Users className="w-5 h-5"/> Corporate Customer</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-w-md">
            <Input
              placeholder="Search customer by name or phone..."
              value={customerSearch}
              onChange={(e) => {
                const val = e.target.value;
                setCustomerSearch(val);
                if (val.length <= 2) setCustomers([]);
              }}
              className="mb-2"
            />
            {customers.length > 0 && !customerId && (
              <div className="border border-border rounded-md shadow-sm max-h-40 overflow-y-auto bg-popover">
                {customers.map(c => (
                  <div
                    key={c.id}
                    className="p-2 hover:bg-muted cursor-pointer text-sm"
                    onClick={() => { setCustomerId(String(c.id)); setCustomerSearch(c.fullName); setCustomers([]); }}
                  >
                    <span className="font-medium">{c.fullName}</span> - {c.phone}
                  </div>
                ))}
              </div>
            )}
            {customerId && (
              <div className="mt-2 text-sm text-green-600 dark:text-green-400 font-medium flex items-center gap-2">
                ✓ Selected Customer: {customerSearch || customerId}
                <Button variant="link" size="sm" onClick={() => { setCustomerId(''); setCustomerSearch(''); }} className="text-destructive h-auto p-0">Clear</Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row justify-between items-center">
          <CardTitle className="text-lg flex items-center gap-2"><PackageSearch className="w-5 h-5"/> Bulk Items Entry</CardTitle>
          <Button variant="outline" size="sm" onClick={addRow}><Plus className="w-4 h-4 mr-2"/> Add Row</Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="p-3 font-medium w-12">#</th>
                  <th className="p-3 font-medium w-1/3">Product Search</th>
                  <th className="p-3 font-medium w-1/4">Employee Name (Opt)</th>
                  <th className="p-3 font-medium w-24">Qty</th>
                  <th className="p-3 font-medium w-32">Unit Price</th>
                  <th className="p-3 font-medium w-32">Total</th>
                  <th className="p-3 font-medium w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row, index) => (
                  <tr key={row.id}>
                    <td className="p-3 text-muted-foreground">{index + 1}</td>
                    <td className="p-3">
                      <div className="relative">
                        <Input
                          placeholder="Search product..."
                          value={row.productSearch}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRows((prev) =>
                              prev.map((r, i) => (i === index ? { ...r, productSearch: val, productId: '' } : r))
                            );
                            searchProducts(val, row.id);
                          }}
                        />
                        {activeProductRowId === row.id && products.length > 0 && row.productSearch.length > 1 && !row.productId && (
                          <div className="absolute z-10 w-full mt-1 bg-popover text-popover-foreground border border-border rounded-md shadow-lg max-h-40 overflow-y-auto">
                            {products.map(p => (
                              <div
                                key={p.id}
                                className="p-2 hover:bg-muted cursor-pointer text-sm border-b border-border last:border-0"
                                onClick={() => {
                                  updateRow(index, 'productId', String(p.id));
                                  setProducts([]);
                                  setActiveProductRowId(null);
                                }}
                              >
                                {p.name} - {formatCurrency(p.sellingPrice || 0)} (Stock: {p.stockQuantity ?? p.stock ?? 0})
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <Input
                        placeholder="e.g. John Doe"
                        value={row.employeeName}
                        onChange={(e) => updateRow(index, 'employeeName', e.target.value)}
                      />
                    </td>
                    <td className="p-3">
                      <Input
                        type="number"
                        min="1"
                        value={row.quantity}
                        onChange={(e) => updateRow(index, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))}
                      />
                    </td>
                    <td className="p-3">
                      {formatCurrency(row.unitPrice)}
                    </td>
                    <td className="p-3 font-medium">
                      {formatCurrency(row.unitPrice * row.quantity)}
                    </td>
                    <td className="p-3">
                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => removeRow(row.id)} disabled={rows.length === 1}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center bg-muted/30 border-t border-border pt-6">
          <div className="text-lg">
            <span className="text-muted-foreground mr-2">Estimated Grand Total:</span>
            <span className="font-bold text-xl">{formatCurrency(calculateTotal())}</span>
          </div>
          <Button onClick={handleSubmit} disabled={isSubmitting || !customerId} className="w-full sm:w-auto sm:min-w-[200px]">
            {isSubmitting ? "Processing..." : <><Save className="w-4 h-4 mr-2" /> Generate Bulk Invoice</>}
          </Button>
        </CardFooter>
      </Card>
      </div>
    </PageContainer>
  );
}
