"use client";

import type { Served } from "@/lib/served";

import { PageContainer } from "@/components/layout/PageContainer";
import { ProductForm } from "@/components/products/ProductForm";
import { EmptyState } from "@/components/shared/EmptyState";
import { useFetch } from "@/hooks/useApi";
import { ApiProduct } from "@/services/product.service";
import type { ApiCategory } from "@/services/category.service";
import { OpticsLoader } from "@/components/ui/optics-loader";

export type EditProductViewResponse = { success: boolean, data: ApiProduct };

/** The record arrives with the page (page.tsx); the browser asks again only when that cannot stand (lib/served). */
export function EditProductView({ id, served, categories }: { id: string; served: Served<EditProductViewResponse> | null; categories: Served<ApiCategory[]> | null }) {
  const resolvedParams = { id };
  
  const { data: response, isLoading, error } = useFetch<{ success: boolean, data: ApiProduct }>(`/products/${resolvedParams.id}`, { served });

  if (isLoading) {
    return (
      <PageContainer title="Products" description="Update product details.">
        <div className="flex h-64 items-center justify-center">
          <OpticsLoader size="lg" />
        </div>
      </PageContainer>
    );
  }

  const product = response?.data;

  if (error || !product) {
    return (
      <PageContainer title="Products">
        <EmptyState title="Product Not Found" description="The product you are trying to edit does not exist or could not be loaded." />
      </PageContainer>
    );
  }

  return (
    <PageContainer title="">
      <ProductForm initialData={product} servedCategories={categories} />
    </PageContainer>
  );
}
