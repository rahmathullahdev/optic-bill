import { GET } from "@/app/api/products/[id]/route";
import { serverGet } from "@/lib/server/api";
import { ProductDetailView, type ProductDetailViewResponse } from "./ProductDetailView";

/** Rendered on the server with the record already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id && id !== "undefined" ? await serverGet<ProductDetailViewResponse>(GET, `/products/${encodeURIComponent(id)}`, { params: { id } }) : null;
  return <ProductDetailView id={id} served={served} />;
}
