"use client";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { SystemUpdates } from "@/components/settings/SystemUpdates";
import { SalesPrintSettings } from "@/components/settings/SalesPrintSettings";
import { PrintLayoutSettings } from "@/components/settings/PrintLayoutSettings";
import { ApiKeysSettings } from "@/components/settings/ApiKeysSettings";
import { printLayoutOf } from "@/lib/settings/print-layout";
import { MessagesSettings } from "@/components/settings/MessagesSettings";
import { PosShortcuts } from "@/components/settings/PosShortcuts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { SettingsService, ApiSettings } from "@/services/settings.service";
import { toast } from "sonner";
import { Activity, Database, ChevronRight, ClipboardList } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { fetchClient } from "@/lib/api-client";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { TAX_MODES, normalizeTaxMode } from "@/lib/billing";

export default function SettingsPage() {
  const router = useRouter();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState("business");
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [license, setLicense] = useState<{
    isValid: boolean;
    type?: string;
    daysRemaining?: number;
    message?: string;
    hardwareId?: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const loadSettings = async () => {
    await Promise.resolve(); // yield before any setState (React Compiler requirement)
    try {
      setIsLoading(true);
      const [settingsData, licenseData] = await Promise.all([
        SettingsService.getSettings(),
        fetchClient("/license/status").catch(() => null)
      ]);
      setSettings(settingsData);
      setLicense(licenseData as typeof license);
    } catch (error) {
      toast.error("Failed to load settings.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    Promise.resolve().then(() => {
      void loadSettings();
    });
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    try {
      setIsSaving(true);
      await SettingsService.updateSettings({
        businessName: settings.businessName,
        phone: settings.phone,
        email: settings.email,
        address: settings.address,
        gstNumber: settings.gstNumber,
        taxMode: settings.taxMode ?? "EXCLUSIVE",
        currency: settings.currency,
        timezone: settings.timezone,
        printerSize: settings.printerSize,
        multiBranchEnabled: settings.multiBranchEnabled,
        lowStockAlerts: settings.lowStockAlerts !== false,
        discountRules: settings.discountRules ?? null,
        numberPrefixes: settings.numberPrefixes ?? {},
        defaultDeliveryDays: settings.defaultDeliveryDays ?? null,
        roundToRupeeDefault: !!settings.roundToRupeeDefault,
        orderStage: !!settings.orderStage,
        customerRequiredFields: settings.customerRequiredFields ?? [],
        invoiceTerms: settings.invoiceTerms?.trim() || null,
        prescriptionNote: settings.prescriptionNote?.trim() || null,
        ...(settings.barcodeLabel ? { barcodeLabel: settings.barcodeLabel } : {}),
        ...(settings.printLayout ? { printLayout: printLayoutOf(settings) } : {}),
        logo: settings.logo ?? null,
        ...(settings.messages ? { messages: settings.messages } : {}),
      });
      toast.success("Settings updated successfully.");
    } catch (error: any) {
      toast.error(error?.data?.message || "Failed to update settings.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <PageContainer title="System Settings" description="Configure your ERP/POS system preferences.">
        <div className="flex justify-center items-center p-20">
          <OpticsLoader size="lg" />
        </div>
      </PageContainer>
    );
  }

  if (!settings) return null;

  return (
    <PageContainer title="System Settings" description="Configure your ERP/POS system preferences.">
      <ProductHeader title="Settings" />

      <div className="flex flex-col md:flex-row gap-6 md:gap-8 mt-6">
        {/* Left Sidebar Navigation */}
        <aside className="w-full md:w-64 shrink-0">
          <nav className="flex md:flex-col space-x-2 md:space-x-0 md:space-y-1 overflow-x-auto pb-4 md:pb-0 [scrollbar-width:none] [&>button]:shrink-0">
            <button 
              onClick={() => setActiveTab("business")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "business" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              Business Profile
            </button>
            <button 
              onClick={() => setActiveTab("billing")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "billing" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              Billing & GST
            </button>
            <button 
              onClick={() => setActiveTab("sales-print")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "sales-print" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              Sales, Forms & Printing
            </button>
            <button 
              onClick={() => setActiveTab("print-layouts")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "print-layouts" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              Print Layouts
            </button>
            <button 
              onClick={() => setActiveTab("messages")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "messages" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              Messages
            </button>
            <button 
              onClick={() => setActiveTab("preferences")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "preferences" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              System Preferences
            </button>
            <button 
              onClick={() => setActiveTab("system-tools")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "system-tools" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              System Tools
            </button>
            <button 
              onClick={() => setActiveTab("api-access")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "api-access" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              API Access
            </button>
            <button 
              onClick={() => setActiveTab("license")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "license" ? "bg-muted text-blue-600 dark:bg-muted/50 dark:text-blue-400" : "text-blue-600/70 dark:text-blue-400/70 hover:bg-muted hover:text-blue-600 dark:hover:text-blue-400"}`}
            >
              License & Activation
            </button>
            <button 
              onClick={() => setActiveTab("pos-shortcuts")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "pos-shortcuts" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              POS Shortcuts
            </button>

            {settings.multiBranchEnabled && (
              <button 
                onClick={() => router.push("/settings/locations")}
                className="px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap text-teal-600/70 dark:text-teal-400/70 hover:bg-muted hover:text-teal-600 dark:hover:text-teal-400 flex items-center justify-between"
              >
                <span>Branches & Locations</span>
                <ChevronRight className="h-4 w-4 opacity-50" />
              </button>
            )}
            <button 
              onClick={() => router.push("/settings/masters")}
              className="px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap text-orange-600/70 dark:text-orange-400/70 hover:bg-muted hover:text-orange-600 dark:hover:text-orange-400"
            >
              Masters (Categories, Brands, Tax)
            </button>
            <button 
              onClick={() => router.push("/settings/product-attributes")}
              className="px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap text-orange-600/70 dark:text-orange-400/70 hover:bg-muted hover:text-orange-600 dark:hover:text-orange-400"
            >
              Product Attributes
            </button>
            <button 
              onClick={() => setActiveTab("system-updates")}
              className={`px-4 py-2 rounded-md font-medium text-sm text-left transition-colors whitespace-nowrap ${activeTab === "system-updates" ? "bg-muted text-green-600 dark:bg-muted/50 dark:text-green-400" : "text-green-600/70 dark:text-green-400/70 hover:bg-muted hover:text-green-600 dark:hover:text-green-400"}`}
            >
              System Updates
            </button>
          </nav>
        </aside>

        {/* Main Content Area */}
        <div className="min-w-0 flex-1 pb-24">
          
          {activeTab === "business" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SettingsSection 
                title="Store Information" 
                description="Update your store details and contact information."
                onSave={handleSave}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="businessName">Business Name</Label>
                    <Input 
                      id="businessName" 
                      value={settings.businessName} 
                      onChange={(e) => setSettings(prev => prev ? {...prev, businessName: e.target.value} : null)} 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number</Label>
                    <Input 
                      id="phone" 
                      value={settings.phone || ""} 
                      onChange={(e) => setSettings(prev => prev ? {...prev, phone: e.target.value} : null)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input 
                      id="email" 
                      value={settings.email || ""} 
                      onChange={(e) => setSettings(prev => prev ? {...prev, email: e.target.value} : null)}
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="address">Store Address</Label>
                    <Textarea 
                      id="address" 
                      value={settings.address || ""} 
                      onChange={(e) => setSettings(prev => prev ? {...prev, address: e.target.value} : null)}
                    />
                  </div>
                </div>
              </SettingsSection>
            </div>
          )}

          {activeTab === "billing" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SettingsSection 
                title="Tax & Currency Configuration" 
                description="Configure default tax rates and currency formats for billing."
                onSave={handleSave}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="gstNumber">GSTIN / Tax ID</Label>
                    <Input 
                      id="gstNumber" 
                      value={settings.gstNumber || ""} 
                      onChange={(e) => setSettings(prev => prev ? {...prev, gstNumber: e.target.value} : null)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="taxMode">Default tax rule on New Invoice</Label>
                    <Select
                      value={settings.taxMode || "EXCLUSIVE"}
                      onValueChange={(v) => setSettings(prev => prev ? { ...prev, taxMode: normalizeTaxMode(v) } : null)}
                    >
                      <SelectTrigger id="taxMode" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TAX_MODES.map((m) => (
                          <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {TAX_MODES.find((m) => m.value === (settings.taxMode || "EXCLUSIVE"))?.hint} Staff can change it per bill.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="currency">Default Currency</Label>
                    <Select 
                      value={settings.currency} 
                      onValueChange={(val) => setSettings(prev => prev ? {...prev, currency: val || "INR"} : null)}
                    >
                      <SelectTrigger id="currency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INR">Indian Rupee (₹)</SelectItem>
                        <SelectItem value="USD">US Dollar ($)</SelectItem>
                        <SelectItem value="EUR">Euro (€)</SelectItem>
                        <SelectItem value="GBP">British Pound (£)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <Select 
                      value={settings.timezone} 
                      onValueChange={(val) => setSettings(prev => prev ? {...prev, timezone: val || "Asia/Kolkata"} : null)}
                    >
                      <SelectTrigger id="timezone">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Asia/Kolkata">Asia/Kolkata (IST)</SelectItem>
                        <SelectItem value="America/New_York">America/New_York (EST)</SelectItem>
                        <SelectItem value="Europe/London">Europe/London (GMT)</SelectItem>
                        <SelectItem value="Australia/Sydney">Australia/Sydney (AEST)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="printerSize">Thermal Printer Size</Label>
                    <Select 
                      value={settings.printerSize || "80mm"} 
                      onValueChange={(val) => setSettings(prev => prev ? {...prev, printerSize: val || "80mm"} : null)}
                    >
                      <SelectTrigger id="printerSize">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="80mm">80mm (Standard Receipt)</SelectItem>
                        <SelectItem value="58mm">58mm (Small Receipt)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </SettingsSection>

              <SettingsSection
                title="Discount Rules"
                description="Limits on the discounts staff can give on New Invoice. Offers, coupons and combos are managed under Customers → Offers & Coupons."
                onSave={handleSave}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="maxLinePercent">Maximum item discount (%)</Label>
                    <Input
                      id="maxLinePercent"
                      type="number"
                      min={0}
                      max={100}
                      placeholder="No limit"
                      value={settings.discountRules?.maxLinePercent ?? ""}
                      onChange={(e) => setSettings({ ...settings, discountRules: { ...(settings.discountRules || {}), maxLinePercent: e.target.value === "" ? null : Math.min(100, Math.max(0, Number(e.target.value))) } })}
                    />
                    <p className="text-xs text-muted-foreground">Highest discount allowed on a single line, as a share of that line.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="maxCartPercent">Maximum cart discount (%)</Label>
                    <Input
                      id="maxCartPercent"
                      type="number"
                      min={0}
                      max={100}
                      placeholder="No limit"
                      value={settings.discountRules?.maxCartPercent ?? ""}
                      onChange={(e) => setSettings({ ...settings, discountRules: { ...(settings.discountRules || {}), maxCartPercent: e.target.value === "" ? null : Math.min(100, Math.max(0, Number(e.target.value))) } })}
                    />
                    <p className="text-xs text-muted-foreground">Highest whole-bill discount staff may type, as a share of the bill after item discounts.</p>
                  </div>
                </div>
              </SettingsSection>
            </div>
          )}

          {activeTab === "sales-print" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SalesPrintSettings settings={settings} onChange={(patch) => setSettings((prev) => (prev ? { ...prev, ...patch } : null))} onSave={handleSave} />
            </div>
          )}

          {activeTab === "print-layouts" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <PrintLayoutSettings settings={settings} onChange={(patch) => setSettings((prev) => (prev ? { ...prev, ...patch } : null))} onSave={handleSave} />
            </div>
          )}

          {activeTab === "messages" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <MessagesSettings settings={settings} onChange={(patch) => setSettings((prev) => (prev ? { ...prev, ...patch } : null))} onSave={handleSave} />
            </div>
          )}

          {activeTab === "api-access" && <ApiKeysSettings />}

          {activeTab === "preferences" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SettingsSection 
                title="UI & System Preferences" 
                description="Manage how the application behaves for you."
                onSave={handleSave}
              >
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-base">Multi-Store / Branch Mode</Label>
                      <p className="text-sm text-muted-foreground">Activate features to manage inventory and sales across multiple branches.</p>
                    </div>
                    <Switch 
                      checked={settings.multiBranchEnabled}
                      onCheckedChange={(val) => setSettings(prev => prev ? {...prev, multiBranchEnabled: val} : null)}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-base">Low Stock Alerts</Label>
                      <p className="text-sm text-muted-foreground">List products at or below their minimum stock on the dashboard.</p>
                    </div>
                    <Switch
                      id="low-stock-alerts"
                      checked={settings.lowStockAlerts !== false}
                      onCheckedChange={(val) => setSettings(prev => prev ? {...prev, lowStockAlerts: val} : null)}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-base">Dark Mode</Label>
                      <p className="text-sm text-muted-foreground">
                        Switch from the default white (light) theme to dark theme across the dashboard.
                      </p>
                    </div>
                    <Switch 
                      checked={(resolvedTheme ?? theme) === "dark"} 
                      onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")} 
                    />
                  </div>
                </div>
              </SettingsSection>
            </div>
          )}

          {activeTab === "license" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SettingsSection 
                title="License Management" 
                description="Manage your software activation, hardware ID, and subscription."
              >
                <div className="space-y-6">
                  <div className="rounded-lg border bg-card text-card-foreground shadow-sm p-4 sm:p-6">
                    <h3 className="font-semibold leading-none tracking-tight mb-2">License Information</h3>
                    <p className="text-sm text-muted-foreground mb-4">View your current license status and validity.</p>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Status:</span>
                        <span className={`ml-2 font-medium ${license?.isValid ? 'text-green-600' : 'text-red-500'}`}>
                          {license?.isValid ? 'Active' : 'Expired/Invalid'}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Type:</span>
                        <span className="ml-2 font-medium">{license?.type || 'Loading...'}</span>
                      </div>
                      {license?.daysRemaining !== undefined && (
                        <div className="col-span-2">
                          <span className="text-muted-foreground">Days Remaining:</span>
                          <span className="ml-2 font-medium">{license.daysRemaining} days</span>
                        </div>
                      )}
                      {license?.message && (
                        <div className="col-span-2">
                          <span className="text-muted-foreground">Message:</span>
                          <span className="ml-2 font-medium">{license.message}</span>
                        </div>
                      )}
                    </div>
                    
                    <div className="mt-4 pt-4 border-t flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center">
                      <p className="text-xs text-muted-foreground font-mono break-all">HWID: {license?.hardwareId || 'N/A'}</p>
                      <Button variant="outline" onClick={() => window.location.href = '/activation'} className="w-full sm:w-auto">
                        Manage Activation
                      </Button>
                    </div>
                  </div>
                </div>
              </SettingsSection>
            </div>
          )}

          {activeTab === "system-tools" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SettingsSection 
                title="Advanced System Tools" 
                description="Access diagnostic, maintenance, and administrative utilities for your ERP system."
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  
                  {/* System Health Card */}
                  <div 
                    className="rounded-lg border bg-card text-card-foreground shadow-sm hover:border-primary/50 hover:shadow-md transition-all cursor-pointer overflow-hidden group flex flex-col"
                    onClick={() => router.push('/system-health')}
                  >
                    <div className="p-4 sm:p-6 flex-1">
                      <div className="bg-primary/10 w-12 h-12 rounded-lg flex items-center justify-center mb-4 text-primary group-hover:scale-110 transition-transform">
                        <Activity className="h-6 w-6" />
                      </div>
                      <h3 className="font-semibold text-lg leading-none tracking-tight mb-2">System Health</h3>
                      <p className="text-sm text-muted-foreground">Monitor real-time application diagnostics, disk space footprint, and general system uptime.</p>
                    </div>
                    <div className="bg-muted/50 px-4 sm:px-6 py-3 border-t flex justify-between items-center gap-2 group-hover:bg-primary/5 transition-colors">
                      <span className="text-sm font-medium text-primary">Open Dashboard</span>
                      <ChevronRight className="h-4 w-4 text-primary" />
                    </div>
                  </div>

                  {/* Database Maintenance Card */}
                  <div 
                    className="rounded-lg border bg-card text-card-foreground shadow-sm hover:border-primary/50 hover:shadow-md transition-all cursor-pointer overflow-hidden group flex flex-col"
                    onClick={() => router.push('/database-maintenance')}
                  >
                    <div className="p-4 sm:p-6 flex-1">
                      <div className="bg-primary/10 w-12 h-12 rounded-lg flex items-center justify-center mb-4 text-primary group-hover:scale-110 transition-transform">
                        <Database className="h-6 w-6" />
                      </div>
                      <h3 className="font-semibold text-lg leading-none tracking-tight mb-2">Database Maintenance</h3>
                      <p className="text-sm text-muted-foreground">Analyze table sizes, view dead rows, and run powerful database optimizations (VACUUM ANALYZE).</p>
                    </div>
                    <div className="bg-muted/50 px-4 sm:px-6 py-3 border-t flex justify-between items-center gap-2 group-hover:bg-primary/5 transition-colors">
                      <span className="text-sm font-medium text-primary">Open Maintenance Tools</span>
                      <ChevronRight className="h-4 w-4 text-primary" />
                    </div>
                  </div>

                  {/* Audit Logs Card */}
                  <div 
                    className="rounded-lg border bg-card text-card-foreground shadow-sm hover:border-primary/50 hover:shadow-md transition-all cursor-pointer overflow-hidden group flex flex-col"
                    onClick={() => router.push('/audit-logs')}
                  >
                    <div className="p-4 sm:p-6 flex-1">
                      <div className="bg-primary/10 w-12 h-12 rounded-lg flex items-center justify-center mb-4 text-primary group-hover:scale-110 transition-transform">
                        <ClipboardList className="h-6 w-6" />
                      </div>
                      <h3 className="font-semibold text-lg leading-none tracking-tight mb-2">Audit Logs</h3>
                      <p className="text-sm text-muted-foreground">View a centralized, immutable history of all critical actions and data changes in the ERP.</p>
                    </div>
                    <div className="bg-muted/50 px-4 sm:px-6 py-3 border-t flex justify-between items-center gap-2 group-hover:bg-primary/5 transition-colors">
                      <span className="text-sm font-medium text-primary">View Audit Logs</span>
                      <ChevronRight className="h-4 w-4 text-primary" />
                    </div>
                  </div>

                </div>
              </SettingsSection>
            </div>
          )}

          {activeTab === "system-updates" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <SystemUpdates />
            </div>
          )}

          {activeTab === "pos-shortcuts" && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <PosShortcuts />
            </div>
          )}


        </div>
      </div>
    </PageContainer>
  );
}
