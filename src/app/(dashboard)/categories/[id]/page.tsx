import { GET } from "@/app/api/categories/[id]/route";
import { serverGet } from "@/lib/server/api";
import { EditCategoryView, type EditCategoryResponse } from "./EditCategoryView";

/** Rendered on the server with the category already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id ? await serverGet<EditCategoryResponse>(GET, `/categories/${encodeURIComponent(id)}`, { params: { id } }) : null;
  return <EditCategoryView id={id} served={served} />;
}
