import { GET as getProducts } from "@/app/api/products/route";
import { GET as getCategories } from "@/app/api/categories/route";
import { serverGet } from "@/lib/server/api";
import { readSearchParams, type PageSearchParams } from "@/lib/server/search-params";
import { parseProductUrlState, productsEndpoint } from "@/lib/products/url-state";
import { ProductsView, type CategoriesResponse, type ProductsResponse } from "./ProductsView";

/** Rendered on the server with the first page of products for the filters in the address, and the categories. */
export default async function ProductsPage({ searchParams }: { searchParams: PageSearchParams }) {
  const state = parseProductUrlState(await readSearchParams(searchParams));
  const [served, servedCategories] = await Promise.all([
    serverGet<ProductsResponse>(getProducts, productsEndpoint(state)),
    serverGet<CategoriesResponse>(getCategories, "/categories"),
  ]);
  return <ProductsView served={served} servedCategories={servedCategories} />;
}
