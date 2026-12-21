import { GET } from "@/app/api/products/[id]/route";
import { GET as getCategories } from "@/app/api/categories/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiCategory } from "@/services/category.service";
import { EditProductView, type EditProductViewResponse } from "./EditProductView";

/** Rendered on the server with the record and the category list already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [served, categories] = id && id !== "undefined"
    ? await Promise.all([
        serverGet<EditProductViewResponse>(GET, `/products/${id}`, { params: { id } }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        serverGet<{ data: any[] }>(getCategories, "/categories"),
      ])
    : [null, null];
  // Same shape CategoryService.getCategories gives the form.
  const rows: ApiCategory[] = (Array.isArray(categories?.data.data) ? categories!.data.data : [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((c: any) => ({ ...c, id: String(c.id ?? c._id ?? ""), parentId: c.parentId ? String(c.parentId) : null }));
  return <EditProductView id={id} served={served} categories={categories ? await envelope<ApiCategory[]>(rows) : null} />;
}
