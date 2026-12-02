"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UploadCloud, Users, Package, Truck, FlaskConical } from "lucide-react";

const importTargets = [
  { title: "Products", description: "Import product catalogue, stock and pricing.", href: "/products/import", icon: Package },
  { title: "Customers", description: "Import customer contacts and balances.", href: "/customers/import", icon: Users },
  { title: "Vendors", description: "Import supplier records.", href: "/vendors/import", icon: Truck },
  { title: "Lab Jobs", description: "Import prescription lab job records.", href: "/lab-jobs/import", icon: FlaskConical },
];

export function ImportWizard() {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-center gap-3">
          <UploadCloud className="h-6 w-6 text-primary" />
          <div>
            <h2 className="font-semibold">Choose what to import</h2>
            <p className="text-sm text-muted-foreground">Each importer validates your file, maps columns and reports failures.</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {importTargets.map((target) => (
          <Card key={target.href}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><target.icon className="h-5 w-5" />{target.title}</CardTitle>
              <CardDescription>{target.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link href={target.href}>Open importer</Link></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
