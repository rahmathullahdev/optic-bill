"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FolderTree, Loader2 } from "lucide-react";
import { ApiCategory } from "@/services/category.service";

interface BulkCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (categoryId: string) => void;
  selectedCount: number;
  isProcessing: boolean;
  categories: ApiCategory[];
}

export function BulkCategoryModal({
  isOpen,
  onClose,
  onConfirm,
  selectedCount,
  isProcessing,
  categories,
}: BulkCategoryModalProps) {
  const [categoryId, setCategoryId] = useState<string>("");

  const handleConfirm = () => {
    if (categoryId) {
      onConfirm(categoryId);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isProcessing && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderTree className="h-5 w-5 text-purple-600" />
            Bulk Assign Category
          </DialogTitle>
          <DialogDescription>
            Select a new category to assign to all {selectedCount} selected products.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4 space-y-4">
          <div className="space-y-2">
            <Label>New Category</Label>
            <Select
              value={categoryId}
              onValueChange={(val) => setCategoryId(val || "")}
              disabled={isProcessing}
            >
              <SelectTrigger className="w-full h-10">
                <SelectValue placeholder="Select a category..." />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isProcessing}>
            Cancel
          </Button>
          <Button 
            onClick={handleConfirm} 
            disabled={isProcessing || !categoryId}
          >
            {isProcessing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Assign Category
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

