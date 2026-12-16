"use client";

import { CustomerUrlState } from "@/hooks/useCustomerUrlState";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEffect, useState } from "react";
import { ApiMasterItem, MasterService } from "@/services/master.service";

interface CustomerFiltersProps {
  state: CustomerUrlState;
  updateState: (updates: Partial<CustomerUrlState>) => void;
}

export function CustomerFilters({ state, updateState }: CustomerFiltersProps) {
  const [categories, setCategories] = useState<ApiMasterItem[]>([]);
  useEffect(() => { MasterService.list("customerCategory", true).then(setCategories).catch(() => setCategories([])); }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-md border border-border bg-card/50 mt-4 animate-in fade-in slide-in-from-top-2">
      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Status</Label>
        <Select value={state.status} onValueChange={(val) => updateState({ status: val || "all" })}>
          <SelectTrigger className="w-full h-9">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active Only</SelectItem>
            <SelectItem value="inactive">Inactive Only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Category</Label>
        <Select value={state.category || "all"} onValueChange={(val) => updateState({ category: !val || val === "all" ? "" : val })}>
          <SelectTrigger id="customer-category-filter" className="w-full h-9"><SelectValue>{state.category || "All Categories"}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map((c) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Date Joined</Label>
        <Select value={state.date} onValueChange={(val) => updateState({ date: val || "all" })}>
          <SelectTrigger className="w-full h-9">
            <SelectValue placeholder="All Time" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Time</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="thisWeek">This Week</SelectItem>
            <SelectItem value="thisMonth">This Month</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Has Custom Fields</Label>
        <Select value={state.hasFields} onValueChange={(val) => updateState({ hasFields: val || "all" })}>
          <SelectTrigger className="w-full h-9">
            <SelectValue placeholder="All Customers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Customers</SelectItem>
            <SelectItem value="yes">Yes</SelectItem>
            <SelectItem value="no">No</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
