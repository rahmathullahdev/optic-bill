"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { CategoryForm } from "@/components/categories/CategoryForm";
import { CategoryService, ApiCategory } from "@/services/category.service";
import { OpticsLoader } from "@/components/ui/optics-loader";

export type EditCategoryResponse = { success: boolean; data: ApiCategory };

/** The category arrives with the page (page.tsx); the browser loads it only when that cannot stand (lib/served). */
export function EditCategoryView({ id, served }: { id: string; served: Served<EditCategoryResponse> | null }) {
  const { data: first, fresh } = useServed(served);
  const resolvedParams = { id };
  const categoryId = resolvedParams.id;
  const [category, setCategory] = useState<ApiCategory | null>(first?.data ?? null);
  const [isLoading, setIsLoading] = useState(!first);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCategory = async () => {
      try {
        const data = await CategoryService.getCategory(categoryId);
        setCategory(data);
      } catch (err: any) {
        setError(err.message || "Failed to load category.");
      } finally {
        setIsLoading(false);
      }
    };
    if (categoryId && !fresh) {
      fetchCategory();
    }
  }, [categoryId, first]);

  if (isLoading) {
    return (
      <PageContainer title="Edit Category" description="Loading category...">
        <div className="flex items-center justify-center py-24">
          <OpticsLoader size="lg" />
        </div>
      </PageContainer>
    );
  }

  if (error || !category) {
    return (
      <PageContainer title="Edit Category" description="Error">
        <div className="p-4 rounded-md bg-destructive/10 text-destructive border border-destructive/20">
          {error || "Category not found."}
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer title="Categories" description="Update category details.">
      <ProductHeader title="Edit Category" />
      <SectionCard className="max-w-4xl mx-auto">
        <CategoryForm initialData={category} />
      </SectionCard>
    </PageContainer>
  );
}
