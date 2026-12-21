import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ApiCustomer } from "@/types/customer";
import { Edit, FileText, Phone, Mail, MapPin, Stethoscope, CreditCard } from "lucide-react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { Badge } from "@/components/ui/badge";

interface CustomerProfileHeaderProps {
  customer: ApiCustomer;
  children?: ReactNode;
}

export function CustomerProfileHeader({ customer, children }: CustomerProfileHeaderProps) {
  const initials = customer.fullName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 sm:gap-6 mb-6 p-4 sm:p-6 bg-card rounded-lg border border-border shadow-sm">
      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
        <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full bg-primary/10 flex items-center justify-center text-lg sm:text-xl font-bold text-primary shrink-0">
          {initials}
        </div>
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground break-words">{customer.fullName}</h1>
            <Badge variant={customer.isActive ? "default" : "secondary"} className={customer.isActive ? "bg-green-100 text-green-800 hover:bg-green-100" : ""}>
              {customer.isActive ? "Active" : "Inactive"}
            </Badge>
            {(customer as any).customerCategory && <Badge variant="outline">{(customer as any).customerCategory}</Badge>}
            {customer.gender && <Badge variant="outline" className="font-normal">{customer.gender}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-sm text-muted-foreground">
            {customer.phone && (
              <div className="flex items-center gap-1.5">
                <Phone className="h-4 w-4" />
                <span>{customer.phone}</span>
              </div>
            )}
            {customer.email && (
              <div className="flex items-center gap-1.5">
                <Mail className="h-4 w-4" />
                <span>{customer.email}</span>
              </div>
            )}
            {customer.address && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4" />
                <span>{customer.address}</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 flex-wrap justify-start md:justify-end">
        {children}
        <Button variant="outline" asChild>
          <Link href={`/prescriptions/new?customerId=${customer.id}`}>
            <Stethoscope className="mr-2 h-4 w-4" />
            Add Prescription
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={`/payments/new?customerId=${customer.id}`}>
            <CreditCard className="mr-2 h-4 w-4" />
            Record Payment
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <RecordLink href={`/customers/${customer.id}/edit`}>
            <Edit className="mr-2 h-4 w-4" />
            Edit Profile
          </RecordLink>
        </Button>
        <Button asChild>
          <Link href={`/orders/create?customerId=${customer.id}`}>
            <FileText className="mr-2 h-4 w-4" />
            Create Invoice
          </Link>
        </Button>
      </div>
    </div>
  );
}
