"use client";

import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { ProductInfoCard } from "@/components/products/ProductInfoCard";
import { CategoryTable } from "@/components/categories/CategoryTable";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useFetch } from "@/hooks/useApi";
import { CategoryService, ApiCategory } from "@/services/category.service";
import { toast } from "sonner";

export default function CategoriesPage() {
  const { data: response, isLoading, refetch } = useFetch<{ success: boolean, data: ApiCategory[] }>("/categories");
  const categories = response?.data || [];

  const handleDelete = async (id: string) => {
    try {
      await CategoryService.deleteCategory(id);
      toast.success("Category deleted");
      refetch();
    } catch (error) {
      console.error("Failed to delete category", error);
      toast.error("Failed to delete category. It may be in use.");
    }
  };

  return (
    <PageContainer title="Categories" description="Manage product categories.">
      <ProductHeader title="Categories">
        <Button asChild>
          <Link href="/categories/new">
            <Plus className="mr-2 h-4 w-4" />
            Add Category
          </Link>
        </Button>
      </ProductHeader>

      <ProductInfoCard title="All Categories">
        <CategoryTable 
          data={categories} 
          isLoading={isLoading} 
          onDelete={handleDelete}
        />
      </ProductInfoCard>
    </PageContainer>
  );
}
