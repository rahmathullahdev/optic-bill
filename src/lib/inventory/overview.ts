/** What GET /api/inventory/overview returns: the inventory dashboard's figures. */

export interface CategoryStockGroup {
  /** As stored on the products: "1" and "category.1" arrive as separate groups; the page joins them. */
  categoryId: string;
  productCount: number;
  totalStock: number;
  /** Stock times cost price, in paise. */
  value: number;
}

export interface InventoryOverview {
  totals: { products: number; units: number; value: number; lowStock: number; outOfStock: number };
  byCategory: CategoryStockGroup[];
  /** The ten products changed last. */
  recent: any[];
}
