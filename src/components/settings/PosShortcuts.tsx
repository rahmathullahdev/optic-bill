"use client";

import { useState, useEffect } from "react";
import { SettingsSection } from "./SettingsSection";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { Shortcut, ShortcutService } from "@/services/shortcut.service";
import { ProductService, ApiProduct } from "@/services/product.service";
import { toast } from "sonner";
import { Trash2, Loader2, Keyboard } from "lucide-react";

export function PosShortcuts() {
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);

  const [newKey, setNewKey] = useState("");
  const [newProduct, setNewProduct] = useState<ApiProduct | null>(null);

  // Products are searched on the server as the owner types, not all loaded up front.
  const loadData = async () => {
    try {
      setIsLoading(true);
      setShortcuts(await ShortcutService.getAllShortcuts());
    } catch (error) {
      toast.error("Failed to load shortcuts");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, []);

  const handleAdd = async () => {
    if (!newKey.trim() || !newProduct) {
      toast.error("Please provide both a shortcut key and select a product.");
      return;
    }

    try {
      setIsAdding(true);
      await ShortcutService.createShortcut(newKey, String(newProduct.id));
      setNewKey("");
      setNewProduct(null);
      toast.success("Shortcut added successfully");
      // The saved list carries the product name and SKU.
      setShortcuts(await ShortcutService.getAllShortcuts());
    } catch (error: any) {
      toast.error(error?.data?.message || error?.message || "Failed to add shortcut");
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await ShortcutService.deleteShortcut(id);
      setShortcuts(shortcuts.filter(s => s.id !== id));
      toast.success("Shortcut removed");
    } catch (error) {
      toast.error("Failed to remove shortcut");
    }
  };

  if (isLoading) {
    return (
      <SettingsSection title="POS Shortcuts" description="Manage quick-add keys for the checkout screen.">
        <div className="flex justify-center p-8"><Loader2 className="animate-spin text-primary" /></div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection title="POS Shortcuts" description="Map short keyboard keys to specific products to instantly add them during checkout.">
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end bg-muted/50 p-4 rounded-lg border">
          <div className="space-y-2">
            <Label>Shortcut Key (e.g. &apos;1&apos;, &apos;A&apos;)</Label>
            <Input 
              placeholder="Enter key..." 
              value={newKey} 
              onChange={(e) => setNewKey(e.target.value)} 
            />
          </div>
          <div className="space-y-2">
            <Label>Map to Product</Label>
            <SearchPicker<ApiProduct>
              id="shortcut-product"
              value={newProduct ? String(newProduct.id) : undefined}
              selectedLabel={newProduct ? `${newProduct.name}${newProduct.sku ? ` (${newProduct.sku})` : ""}` : undefined}
              placeholder="Select a product..."
              searchPlaceholder="Type a name, SKU or barcode"
              load={(search) => ProductService.getProducts({ search, limit: 40 })}
              getKey={(p) => String(p.id)}
              onSelect={setNewProduct}
              renderItem={(p) => <span>{p.name} {p.sku ? <span className="text-xs text-muted-foreground">({p.sku})</span> : null}</span>}
            />
          </div>
          <Button onClick={handleAdd} disabled={isAdding}>
            {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add Shortcut"}
          </Button>
        </div>

        <div className="rounded-md border overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm text-left">
            <thead className="bg-muted text-muted-foreground border-b">
              <tr>
                <th className="px-4 py-3 font-medium">Shortcut Key</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shortcuts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                    No shortcuts configured yet.
                  </td>
                </tr>
              ) : (
                shortcuts.map((shortcut) => (
                  <tr key={shortcut.id} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-primary/10 text-primary font-mono font-bold text-xs border border-primary/20">
                        <Keyboard className="h-3 w-3" />
                        {shortcut.shortcutKey}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {shortcut.productName}
                      {shortcut.productSku && <span className="text-muted-foreground ml-2 text-xs font-normal">({shortcut.productSku})</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" className="text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => handleDelete(shortcut.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </SettingsSection>
  );
}

