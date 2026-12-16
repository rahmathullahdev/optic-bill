import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, PlusCircle } from "lucide-react";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { toast } from "sonner";
import { ApiError } from "@/lib/api-client";

interface CustomerQuickAddModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (customer: ApiCustomer) => void;
}

export function CustomerQuickAddModal({ open, onOpenChange, onSuccess }: CustomerQuickAddModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const EMPTY = { fullName: "", phone: "", email: "", gender: "", age: "" };
  const [formData, setFormData] = useState(EMPTY);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName.trim() || !formData.phone.trim()) {
      toast.error("Name and Phone are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: Record<string, any> = {
        name: formData.fullName.trim(),
        phone: formData.phone.trim(),
      };
      
      if (formData.email && formData.email.trim() !== "") {
        payload.email = formData.email.trim();
      }
      if (formData.gender) payload.gender = formData.gender;
      const age = parseInt(formData.age, 10);
      if (Number.isFinite(age) && age >= 0) {
        payload.ageYears = age;
        payload.ageRecordedAt = new Date().toISOString();
      }
      
      const newCustomer = await CustomerService.createCustomer(payload);
      
      toast.success("Customer added successfully!");
      setFormData(EMPTY);
      onSuccess(newCustomer);
      onOpenChange(false);
    } catch (error: any) {
      // The server refuses a second customer with the same mobile number and
      // returns the existing one: select it instead of failing.
      if (error instanceof ApiError && error.status === 409 && error.data?.data) {
        const existing = error.data.data;
        const normalized: ApiCustomer = { ...existing, id: String(existing.id ?? existing._id ?? "") };
        toast.info(`${normalized.fullName} already exists with this number — selected.`);
        setFormData(EMPTY);
        onSuccess(normalized);
        onOpenChange(false);
        return;
      }
      let errorMessage = "Failed to create customer. Phone number might already exist.";
      
      if (error.data?.details && Array.isArray(error.data.details)) {
        errorMessage = error.data.details.map((d: any) => `${d.path.replace('body.', '')}: ${d.message}`).join(', ');
      } else if (error.data?.message) {
        errorMessage = error.data.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog 
      open={open} 
      onOpenChange={(val) => {
        if (isSubmitting) return;
        onOpenChange(val);
      }}
    >
      <DialogContent className="sm:max-w-[425px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PlusCircle className="h-5 w-5 text-primary" />
              Quick Add Customer
            </DialogTitle>
            <DialogDescription>
              Create a new customer profile for checkout.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full Name <span className="text-red-500">*</span></Label>
              <Input 
                id="fullName" 
                placeholder="e.g. John Doe"
                value={formData.fullName}
                onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
                required
                disabled={isSubmitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone Number <span className="text-red-500">*</span></Label>
              <Input 
                id="phone" 
                placeholder="e.g. 555-0198"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                required
                disabled={isSubmitting}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Gender</Label>
                <RadioGroup value={formData.gender} onValueChange={(v: any) => setFormData((prev) => ({ ...prev, gender: v || "" }))} className="flex gap-3 mt-2" disabled={isSubmitting}>
                  {["Male", "Female", "Other"].map((g) => (
                    <div key={g} className="flex items-center space-x-1.5">
                      <RadioGroupItem value={g} id={`quick-customer-gender-${g}`} />
                      <Label htmlFor={`quick-customer-gender-${g}`} className="text-xs">{g}</Label>
                    </div>
                  ))}
                </RadioGroup>
              </div>
              <div className="space-y-2">
                <Label htmlFor="quick-customer-age">Age</Label>
                <Input id="quick-customer-age" type="number" min={0} max={120} placeholder="Years" value={formData.age} onChange={(e) => setFormData((prev) => ({ ...prev, age: e.target.value }))} disabled={isSubmitting} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email <span className="text-muted-foreground text-xs font-normal">(Optional)</span></Label>
              <Input 
                id="email" 
                type="email"
                placeholder="john@example.com"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                disabled={isSubmitting}
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Customer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
