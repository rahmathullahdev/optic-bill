"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGstRates } from "@/hooks/useGstRates";

interface BulkGstModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (gstPercent: number) => void;
  selectedCount: number;
  isProcessing: boolean;
}

/** One GST rate for every selected product, from the shop's own Tax list. */
export function BulkGstModal({ isOpen, onClose, onConfirm, selectedCount, isProcessing }: BulkGstModalProps) {
  const { rates } = useGstRates(isOpen);
  const [rate, setRate] = useState("");
  const close = () => { setRate(""); onClose(); };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isProcessing && close()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Percent className="h-5 w-5 text-primary" />Change GST</DialogTitle>
          <DialogDescription>Sets the GST rate of the {selectedCount} selected product{selectedCount === 1 ? "" : "s"}. New bills use it; bills already made keep the rate they were billed with.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-4">
          <Label htmlFor="bulk-gst">New GST rate</Label>
          <Select value={rate} onValueChange={(v) => setRate(v || "")} disabled={isProcessing}>
            <SelectTrigger id="bulk-gst" className="h-10 w-full"><SelectValue placeholder="Select a rate..." /></SelectTrigger>
            <SelectContent>{rates.map((r) => <SelectItem key={r.value} value={String(r.value)}>{r.label}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Rates come from <Link href="/settings/masters?type=tax" className="text-primary hover:underline">Masters → Tax</Link>.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={isProcessing}>Cancel</Button>
          <Button id="bulk-gst-save" onClick={() => onConfirm(Number(rate))} disabled={isProcessing || rate === ""}>
            {isProcessing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Change GST
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
