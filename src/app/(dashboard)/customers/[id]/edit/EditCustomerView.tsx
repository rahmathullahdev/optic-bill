"use client";

import type { Served } from "@/lib/served";

import { PageContainer } from "@/components/layout/PageContainer";
import { CustomerHeader } from "@/components/customers/CustomerHeader";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { useFetch } from "@/hooks/useApi";
import { ApiCustomer } from "@/types/customer";
import type { ApiSettings } from "@/services/settings.service";
import { FormSkeleton } from "@/components/shared/Skeletons";

export type EditCustomerViewResponse = { success: boolean; data: ApiCustomer };

/** The record arrives with the page (page.tsx); the browser asks again only when that cannot stand (lib/served). */
export function EditCustomerView({ id, served, settings }: { id: string; served: Served<EditCustomerViewResponse> | null; settings: Served<ApiSettings> | null }) {
  const resolvedParams = { id };
  
  const { data: response, isLoading, error } = useFetch<{ success: boolean; data: ApiCustomer }>(`/customers/${resolvedParams.id}`, { served });
  
  const customer = response?.data;

  if (isLoading) {
    return (
      <PageContainer title="Customers" description="Update customer details.">
        <SectionCard className="max-w-4xl mx-auto"><FormSkeleton fields={10} /></SectionCard>
      </PageContainer>
    );
  }

  if (error || !customer) {
    return (
      <PageContainer title="Customers">
        <EmptyState title="Customer Not Found" description="The customer you are trying to edit does not exist." />
      </PageContainer>
    );
  }

  return (
    <PageContainer title="Customers" description="Update customer details.">
      <CustomerHeader title={`Edit ${customer.fullName}`} />
      <SectionCard className="max-w-4xl mx-auto">
        <CustomerForm initialData={customer} settings={settings} />
      </SectionCard>
    </PageContainer>
  );
}
