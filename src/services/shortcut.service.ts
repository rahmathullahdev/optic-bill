import { fetchClient, ApiResponse } from "@/lib/api-client";

export interface Shortcut {
  id: string;
  shortcutKey: string;
  productId: string;
  productName: string;
  productSku: string | null;
}

export class ShortcutService {
  static async getAllShortcuts(): Promise<Shortcut[]> {
    const response = await fetchClient<ApiResponse<Shortcut[]>>("/shortcuts");
    return response.data || [];
  }

  static async createShortcut(shortcutKey: string, productId: string): Promise<Shortcut> {
    const response = await fetchClient<{ success: boolean; data: Shortcut }>("/shortcuts", {
      method: "POST",
      data: { shortcutKey, productId },
    });
    return response.data;
  }

  static async deleteShortcut(id: string): Promise<void> {
    await fetchClient(`/shortcuts/${id}`, {
      method: "DELETE",
    });
  }
}
